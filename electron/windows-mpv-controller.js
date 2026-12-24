import { spawn } from 'child_process';
import {screen, BrowserWindow, ipcMain, app, dialog} from 'electron';
import fs from 'fs';
import path, { join } from 'path';
import net from 'net';
import { promisify } from 'util';
import { fileURLToPath } from "url";
import config from "./config.js";
import {getLogicalWH, isFullScreen, safeSetBounds} from "./common.js";
import {isBluray, listIsoFiles} from "./iso-reader.js";

const wait = promisify(setTimeout);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getMpvPath() {
    return process.env.NODE_ENV === 'development' ? path.join(__dirname, 'mpv', 'mpv.exe') :
        path.join(process.resourcesPath, 'mpv', 'mpv.exe');
}

const single_mode = 'single';
const multiple_mode = 'multiple';
export default class WindowsMPVController {
    static multiple_mode = multiple_mode;
    static single_mode = single_mode;
    constructor(options = {}) {
        // 配置选项
        this.mode = options.mode || 'single'; // 'single' 或 'multiple'
        this.defaultTimeout = options.defaultTimeout || 5000;
        this.sendIntervalMs = options.sendIntervalMs || 10;

        // 窗口管理
        this.parentWindow = null;
        this.videoWindow = null; // 单窗口模式使用
        this.videoWindows = new Map(); // 多窗口模式使用

        // 进程管理
        this.mpvProcesses = new Map();
        this.playbackStatus = new Map();
        this.statusIntervals = new Map();

        // IPC 管理
        this.ipcSockets = new Map(); // 每个窗口独立的 IPC socket
        this.pendingPromises = new Map(); // 按窗口分开的待处理承诺 (Map<request_id, {resolve, timeout}>)
        this.requestIdCounter = 1;
        this.isConnecting = new Map(); // 按窗口分开的连接状态
    }

    async _loadHtmlUrl(videoId, videoWindow, videoPath) {
        const hasVideo = videoPath ? 'yes' : 'no';
        if(process.env.NODE_ENV === 'development'){
            return await videoWindow.loadURL(`http://localhost:5173/index.html?index_type=mpv_player&has_video=${hasVideo}`);
        }else{
            const filePath = path.join(process.resourcesPath, 'app', 'index.html');
            // const fileUrl = `file://${filePath}`;
            // // 可以传递参数
            // const urlWithParams = `${fileUrl}?index_type=mpv_player&videoId=${videoId}`;
            return await videoWindow.loadFile(filePath,{query:{
                index_type:'mpv_player',
                    has_video: hasVideo,
                videoId}});
        }

    }

    /**
     * 创建视频播放窗口
     */
    async createVideoWindow(parentWindow, videoPath, dirname, bounds = null, options = {}) {
        this.parentWindow = parentWindow;

        return await this._createSingleWindow(parentWindow, videoPath, dirname, bounds, {
            ...options
        });

    }

    /**
     * 单窗口模式：创建或重用单个窗口
     */
    async _createSingleWindow(parentWindow, videoPath, dirname, bounds, options) {
        let videoWindow = this.videoWindow;
        let videoId = this.mode === 'single' ? 'single_window' : `video_${Date.now()}`; // 单窗口模式使用固定 ID

        if ((this.mode === single_mode && !videoWindow) || this.mode === multiple_mode) {
            // 创建新窗口
            videoWindow = this._createWindow(parentWindow, dirname, options)
            videoWindow.videoId = videoId;
            this.mode === 'single' ? (this.videoWindow = videoWindow) : (this.videoWindow = null);

            // 存储窗口信息
            this.videoWindows.set(videoId, {
                window: videoWindow,
                hwnd: null,
                ipcSocketPath: null,
                currentFile: null
            });

            // 加载空白页面
            await videoWindow.loadURL('data:text/html,<html><body style="margin:0;background:#ccc;"></body></html>');

            // 添加 IPC 事件监听
            this._addIPCEvent(videoId);

            // 打开开发者工具（可选）
            if (options.debug) {
                videoWindow.webContents.openDevTools();
            }

            // 等待窗口准备就绪
            await new Promise((resolve) => {
                videoWindow.once('ready-to-show', resolve);
            });

            // 加载播放器页面
            await this._loadHtmlUrl(videoId, videoWindow, videoPath);

            // 设置窗口关闭事件
            this._setupWindowCloseHandler(videoId, videoWindow);
        }else if(videoWindow && videoId === 'single_window'){
            const status = this.getPlaybackStatus(videoId);
            if(status.hasMPV){
                this.switchVideo(videoId, videoPath);
                return [videoId, videoWindow];
            }
        }

        // 如果传入了视频路径，则启动播放
        if (videoPath) {
            await this._startPlayback(videoId, videoWindow, videoPath, bounds);
        } else {
            // 只显示窗口，不播放视频
            videoWindow.show();
            if (bounds) {
                videoWindow.setBounds(bounds, false);
            }
        }

        return [videoId, videoWindow];
    }

    _createWindow(parentWindow, dirname, options){
        this.parentWindow = parentWindow;

        const [width,height] = getLogicalWH(1280,800);
        return new BrowserWindow({
            width: width,
            height: height,
            parent: parentWindow,
            transparent: true,
            frame: false,
            show: false,
            resizable: true,
            skipTaskbar: true,
            fullscreenable: true,
            modal: false,
            simpleFullscreen: false,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                preload: path.join(dirname, 'preload.js'),
                sandbox: false,
                webSecurity: false,
                plugins: true
            }
        });
    }

    /**
     * 启动视频播放
     */
    async _startPlayback(videoId, videoWindow, videoPath, bounds) {
        try {
            const windowHandle = videoWindow.getNativeWindowHandle();
            const hwnd = windowHandle.readUInt32LE(0);
            // 生成唯一的 IPC socket 路径
            const ipcSocketPath = this._generateIPCSocketPath();

            // 嵌入 MPV
            const success = await this._embedMPV(videoId, hwnd, videoPath, ipcSocketPath);

            // console.log(success)
            if (success) {
                // 更新窗口信息
                const windowData = this.mode === 'single'
                    ? { window: videoWindow, hwnd, ipcSocketPath, currentFile: videoPath }
                    : this.videoWindows.get(videoId);

                if (windowData) {
                    windowData.hwnd = hwnd;
                    windowData.ipcSocketPath = ipcSocketPath;
                    windowData.currentFile = videoPath;
                    // console.log("widata", windowData);
                }

                if (this.mode === 'single') {
                    // 单窗口模式直接存储到 videoWindow 相关属性
                    this.videoWindow = videoWindow;
                }

                this.videoWindows.set(videoId, windowData);

                // 初始化播放状态
                this.playbackStatus.set(videoId, {
                    currentTime: 0,
                    duration: 0,
                    paused: true,
                    filename: videoPath,
                    hasMPV: true
                });

                // 启动状态轮询
                this._startStatusPolling(videoId);

                // await wait(1000);
                const params = await this.getResolution(videoId);
                // console.log("获取到参数",params,hwnd);
                videoWindow.show();


                let _bounds = videoWindow.getBounds();
                const [width, height] = getLogicalWH(params.width, params.height);
                let _newBounds = {
                    x:_bounds.x,
                    y:_bounds.y,
                    width:width,
                    height:height
                };
                // _bounds.width = width;
                // _bounds.height = height
                // 设置窗口位置
                // if (bounds) {
                // console.log("set bounds",_newBounds);
                videoWindow.center();
                _bounds = videoWindow.getBounds();
                _newBounds.x = _bounds.x;
                _newBounds.y = _bounds.y;
                const _isFullScreen = isFullScreen(videoWindow);
                if(_isFullScreen){
                    videoWindow.lastBounds = _newBounds;
                }else{
                    videoWindow.setBounds(_newBounds, false);
                    videoWindow.center();
                }


                // 等待 MPV 启动完成
                await wait(500);
                return true;
            } else {
                throw new Error('Failed to embed MPV');
            }
        } catch (error) {
            console.error('启动播放失败:', error);
            throw error;
        }
    }

    /**
     * 设置窗口关闭事件处理
     */
    _setupWindowCloseHandler(videoId, videoWindow) {
        videoWindow.on('leave-full-screen', () => {
            console.log('退出 全屏',videoWindow.lastBounds)
            if (videoWindow.lastBounds) {
                setTimeout(() => {
                    safeSetBounds(videoWindow,videoWindow.lastBounds);
                    videoWindow.center();
                    // videoWindow.setBounds(videoWindow.lastBounds);
                    videoWindow.lastBounds = null;
                },5);
            }
        });

        videoWindow.on('closed', () => {
            this._cleanupVideoWindow(videoId);

            if (this.mode === 'single') {
                this.parentWindow = null;
                this.videoWindow = null;
            }

            this._removeIPCEvent(videoId);
            videoWindow.removeAllListeners('leave-full-screen');
        });
    }

    /**
     * 添加 IPC 事件监听
     */
    _addIPCEvent() {
        // function getVideoId(event) {
        //     const win = BrowserWindow.fromWebContents(event.sender);
        //     return config.getVideoId(win);
        // }
        // ipcMain.on(`set-volume`, (event, value) => {
        //     config.setVolume(value);
        //     const videoId = config.getVideoId(event);
        //     this.sendCommand(videoId, { command: ['set_property', 'volume', value] });
        // });
        //
        // ipcMain.on(`set-mute`, (event, value) => {
        //     config.setMute(value);
        //     const videoId = config.getVideoId(event);
        //     this.sendCommand(videoId, { command: ['set_property', 'mute', value] });
        // });
        //
        // ipcMain.on(`set-speed`, (event, value) => {
        //     config.setPlaySpeed(value);
        //     const videoId = config.getVideoId(event);
        //     this.sendCommand(videoId, { command: ['set_property', 'speed', value] });
        // });
    }

    /**
     * 移除 IPC 事件监听
     */
    _removeIPCEvent(videoId) {
        // ipcMain.removeAllListeners(`set-volume`);
        // ipcMain.removeAllListeners(`set-mute`);
        // ipcMain.removeAllListeners(`set-speed`);
    }

    /**
     * 启动状态轮询
     */
    _startStatusPolling(videoId) {
        this._stopStatusPolling(videoId);

        const interval = setInterval(async () => {
            try {
                const windowData = this._getWindowData(videoId);
                if (!windowData || !windowData.window || windowData.window.isDestroyed()) {
                    clearInterval(interval);
                    return;
                }

                await this._updatePlaybackStatus(videoId);
            } catch (error) {
                console.error('状态轮询错误:', error);
            }
        }, 100);

        this.statusIntervals.set(videoId, interval);
    }

    /**
     * 停止状态轮询
     */
    _stopStatusPolling(videoId) {
        const interval = this.statusIntervals.get(videoId);
        if (interval) {
            clearInterval(interval);
            this.statusIntervals.delete(videoId);
        }
    }

    /**
     * 更新播放状态
     */
    async _updatePlaybackStatus(videoId) {
        try {
            const videoData = this._getWindowData(videoId);
            if (!videoData) return;

            // console.log(videoData)

            const [timeResult, durationResult, pauseResult] = await Promise.all([
                this.sendCommand(videoId, { command: ['get_property', 'playback-time'] }),
                this.sendCommand(videoId, { command: ['get_property', 'duration'] }),
                this.sendCommand(videoId, { command: ['get_property', 'pause'] })
            ]);

            if (timeResult.success && timeResult.data !== undefined) {
                const status = this.playbackStatus.get(videoId) || {};
                status.currentTime = timeResult.data;
                status.duration = durationResult.success ? (durationResult.data || 0) : 0;
                status.paused = pauseResult.success ? pauseResult.data : false;
                status.hasMPV = true;
                // console.log(videoData)
                status.filename = videoData.currentFile ? videoData.currentFile : '';//未知文件? this._getFileName(videoData.currentFile)

                this.playbackStatus.set(videoId, status);
            }
        } catch (error) {
            console.error('更新播放状态失败:', error);
        }
    }

    /**
     * 获取窗口数据
     */
    _getWindowData(videoId) {
        // if (this.mode === 'single') {
        //     return this.videoWindow && !this.videoWindow.isDestroyed() ? {
        //         window: this.videoWindow,
        //         hwnd: this.videoWindow.getNativeWindowHandle().readUInt32LE(0),
        //         ipcSocketPath: this.videoWindows.get('single_window')?.ipcSocketPath,
        //         currentFile: this.videoWindows.get('single_window')?.currentFile
        //     } : null;
        // } else {
        return this.videoWindows.get(videoId);
        // }
    }

    getVideoWindowData(videoId) {
        return this.videoWindows.get(videoId);
    }

    /**
     * 生成唯一的 IPC socket 路径
     */
    _generateIPCSocketPath() {
        if (process.platform === 'win32') {
            //return `\\\\.\\pipe\\${socketName}`;
            return `\\\\.\\pipe\\mpvpipe_${Date.now()}`;
        } else {
            const socketName = `mpv-ipc-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
            return join(process.env.TMPDIR || '/tmp', socketName);
        }
    }

    /**
     * 嵌入 MPV 进程到指定窗口
     */
    async _embedMPV(videoId, hwnd, videoPath, ipcSocketPath) {

        return new Promise(async (resolve) => {
            try {

                const volume = config.getVolume();

                const mute = config.getMute();

                let _volume = Math.round((volume / 100) * 150);

                const _mute = mute ? 'yes' : 'no';
                const speed = config.getPlaySpeed();

                const mpvArgs = [
                    '--idle=yes',
                    `--wid=${hwnd}`,
                    `--input-ipc-server=${ipcSocketPath}`,
                    '--no-border',
                    '--keep-open=yes',
                    '--audio-pitch-correction=yes',
                    `--mute=${_mute}`,
                    `--speed=${speed}`,
                    '--hwdec=auto',
                    `--volume=${_volume}`,
                    '--no-osc',
                    '--no-osd-bar',
                    '--loop=no'
                    // videoPath,
                    // '--bluray-device=' + videoPath,
                    // 'bd://'
                ];

                if(videoPath.toLowerCase().endsWith('.iso')){
                    const isBlue = await isBluray(videoPath);
                    if(isBlue){
                        mpvArgs.push(`--bluray-device=${videoPath}`);
                        mpvArgs.push('bd://');
                    }else{
                        mpvArgs.push('--end=99.5%');
                        mpvArgs.push(`--dvd-device=${videoPath}`);
                        mpvArgs.push('dvd://');
                    }
                }else{
                    mpvArgs.push(videoPath);
                }

                // console.log(mpvArgs)


                const mpvPath = getMpvPath();
                const mpvProcess = spawn(mpvPath, mpvArgs, {
                    stdio: ['ignore', 'pipe', 'pipe']
                });

                mpvProcess.on('error', (error) => {
                    console.error('MPV 进程启动失败:', error);
                    resolve(false);
                });

                mpvProcess.stdout.on('data', (data) => {

                });

                mpvProcess.stderr.on('data', (data) => {
                    console.error('MPV Error:', data.toString().trim());
                });

                mpvProcess.on('close', (code) => {
                    console.log(`MPV 进程退出，代码: ${code}`);
                    this._cleanupMPVProcess(videoId, hwnd);
                });

                this.mpvProcesses.set(hwnd, {
                    process: mpvProcess,
                    pid: mpvProcess.pid,
                    ipcSocketPath: ipcSocketPath,
                    videoId: videoId
                });

                // console.log('mpvProcesses',hwnd)

                // 等待进程启动
                setTimeout(() => {
                    resolve(true);
                }, 500);

            } catch (error) {
                console.error('启动 MPV 失败:', error);
                resolve(false);
            }
        });
    }

    /**
     * 发送命令到 MPV
     */
    async sendCommand(videoId, command) {
        try {
            const videoData = this._getWindowData(videoId);
            if (!videoData) {
                throw new Error('视频窗口不存在');
            }

            const mpvData = this.mpvProcesses.get(videoData.hwnd);
            // console.log(videoData.hwnd,videoData)
            if (!mpvData) {
                throw new Error('MPV 进程不存在');
            }

            // 通过 IPC socket 发送命令
            return await this._sendIPCCommand(videoId, mpvData.ipcSocketPath, command);
        } catch (error) {
            //todo 放开注释
            // console.error('发送命令失败:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * 通过 IPC socket 发送命令
     */
    async _sendIPCCommand(videoId, socketPath, command) {
        return new Promise((resolve, reject) => {
            try {
                // 为每个窗口创建独立的 IPC socket
                if (!this.ipcSockets.has(videoId)) {
                    this._createIPCSocket(videoId, socketPath);
                }

                const socketData = this.ipcSockets.get(videoId);
                if (!socketData || !socketData.socket) {
                    throw new Error('IPC socket 未创建');
                }

                // 初始化待处理承诺 Map
                if (!this.pendingPromises.has(videoId)) {
                    this.pendingPromises.set(videoId, new Map());
                }

                const requestId = this.requestIdCounter++;
                const pendingMap = this.pendingPromises.get(videoId);

                const timeout = setTimeout(() => {
                    if (pendingMap.has(requestId)) {
                        pendingMap.delete(requestId);
                        resolve({ success: false, error: 'IPC 命令超时' });
                    }
                }, this.defaultTimeout);

                pendingMap.set(requestId, {
                    resolve: (res) => {
                        clearTimeout(timeout);
                        resolve(res);
                    },
                    reject
                });

                // 发送命令（携带 request_id 以精确匹配响应）
                const message = JSON.stringify({ ...command, request_id: requestId }) + '\n';
                socketData.socket.write(message);

            } catch (error) {
                console.error('IPC 命令发送失败:', error);
                resolve({ success: false, error: error.message });
            }
        });
    }

    /**
     * 创建 IPC socket
     */
    _createIPCSocket(videoId, socketPath) {
        try {
            const socket = net.connect(socketPath);

            socket.setEncoding('utf8');
            let responseData = '';

            socket.on('data', (data) => {
                responseData += data.toString();
                let lines = responseData.split('\n');

                while (lines.length > 1) {
                    const line = lines.shift().trim();
                    if (line) {
                        try {
                            const resp = JSON.parse(line);
                            if (resp.request_id !== undefined) {
                                const pendingMap = this.pendingPromises.get(videoId);
                                const promise = pendingMap?.get(resp.request_id);
                                if (promise) {
                                    pendingMap.delete(resp.request_id);
                                    promise.resolve({
                                        success: !resp.error || resp.error === 'success',
                                        data: resp.data,
                                        error: resp.error && resp.error !== 'success' ? resp.error : undefined
                                    });
                                }
                            }
                        } catch {
                            // 忽略非 JSON 或格式异常行
                        }
                    }
                }
                responseData = lines.join('\n');
            });

            socket.on('error', (err) => {
                console.error('IPC socket 错误:', err);
                const pendingMap = this.pendingPromises.get(videoId);
                if (pendingMap) {
                    for (const p of pendingMap.values()) {
                        p.resolve({ success: false, error: err.message });
                    }
                    pendingMap.clear();
                }
                this._destroySocket(videoId);
            });

            socket.on('end', () => {
                console.log('on end socket')
                this._destroySocket(videoId);
            });

            this.ipcSockets.set(videoId, { socket, socketPath });

        } catch (error) {
            console.error('创建 IPC socket 失败:', error);
        }
    }

    /**
     * 销毁 IPC socket
     */
    _destroySocket(videoId) {
        try {
            const socketData = this.ipcSockets.get(videoId);
            if (socketData && socketData.socket && !socketData.socket.destroyed) {
                socketData.socket.destroy();
                console.log('socket 已销毁');
            }
        } catch (e) {
            console.error('销毁 socket 失败:', e);
        }

        this.ipcSockets.delete(videoId);

        const pendingMap = this.pendingPromises.get(videoId);
        if (pendingMap) {
            for (const p of pendingMap.values()) {
                try {
                    p.resolve({ success: false, error: 'IPC 客户端已销毁' });
                } catch {}
            }
            pendingMap.clear();
        }
        this.pendingPromises.delete(videoId);
    }

    async getVideoDuration(videoId){
        const result = await this.sendCommand(videoId, { command: ['get_property', 'duration'] });
        if(result.success){
            return result.data;
        }
        return 0;
    }

    /**
     * 从路径中提取文件名
     */
    _getFileName(filePath) {
        // console.log('filenam', path.basename(filePath))
        // return filePath.split(/[\\/]/).pop() || filePath;
        return path.basename(filePath)||filePath;
    }

    /**
     * 切换视频文件
     */
    async switchVideo(videoId, newVideoPath) {
        try {
            const videoData = this._getWindowData(videoId);
            if (!videoData) {
                throw new Error('视频窗口不存在');
            }

            const mpvData = this.mpvProcesses.get(videoData.hwnd);
            const playStatus = this.getPlaybackStatus(videoId);

            let success = false;
            if (!playStatus.hasMPV || !mpvData) {
                if(mpvData){
                    this._cleanupMPVProcess(videoId, videoData.hwnd);
                    this._destroySocket(videoId);
                }
                success = await this._startPlayback(videoId, videoData.window, newVideoPath, null);
            }else{
                const _isFullScreen = isFullScreen(videoData.window);
                let commandArgs = [];
                if(newVideoPath.toLowerCase().endsWith('.iso')) {
                    const isBlue = await isBluray(newVideoPath);

                    if (isBlue) {
                        await this.sendCommand(videoId, {
                            command: ['set', 'end', '100%']
                        });
                        await this.sendCommand(videoId, {
                            command: ['set', "bluray-device", newVideoPath]
                        });
                        commandArgs = ['loadfile',  "bd://", "replace"];
                    }else{
                        await this.sendCommand(videoId, {
                            command: ['set', 'end', '99.5%']
                        });
                        await this.sendCommand(videoId, {
                            command: ['set', "dvd-device", newVideoPath]
                        });
                        commandArgs = ['loadfile',  "dvd://", "replace"];

                    }
                }else{
                    await this.sendCommand(videoId, {
                        command: ['set', 'end', '100%']
                    });
                    commandArgs = ['loadfile', newVideoPath, 'replace'];
                }
                const result = await this.sendCommand(videoId, {
                    command: commandArgs
                });
                success = result.success;
                if(success) {

                    const playStatus = this.getPlaybackStatus(videoId);
                    if (playStatus.paused) {
                        const r = await this.play(videoId);
                        success = r.success;
                    }
                    await wait(500);
                    if(_isFullScreen){
                        videoData.window.lastBounds = await this.getResetWindowBounds(videoId);//setFullScreen(true);
                    }else{
                        await this.resetWindowBounds(videoId);
                    }


                }
            }

            if (success) {
                videoData.currentFile = newVideoPath;

                const status = this.playbackStatus.get(videoId);
                if (status) {
                    status.filename = newVideoPath;
                    status.currentTime = 0;
                }

                return { success: true };
            } else {
                return { success: false, error: '切换视频失败' };
            }
        } catch (error) {
            console.error('切换视频失败:', error);
            return { success: false, error: error.message };
        }
    }

    async stopVideo(videoId) {
        await this.closeVideo(videoId, false);
    }

    async stopVideoByVideoPath(videoId, videoPath){
        const videoData = this._getWindowData(videoId);
        if (!videoData) {
            return true;
        }
        // console.log(videoData.currentFile,videoPath)
        if(videoData.currentFile){
            if(videoData.currentFile === videoPath || videoPath === 'clear'){
                const result = await this.sendCommand(videoId, {
                    command: ['loadfile', 'null://']
                });

                videoData.currentFile = '';

                await this.closeVideo(videoId, false);

                return result.success
            }
        }
        return true;
    }

    /**
     * 关闭视频窗口
     */
    async closeVideo(videoId, isDestroyWindow = true) {
        try {
            const videoData = this._getWindowData(videoId);
            if(isDestroyWindow) this._removeIPCEvent(videoId);
            console.log('isDestroyWindow',isDestroyWindow)
            if (this.mode === 'single') {
                if(isDestroyWindow) this.parentWindow = null;
            }

            if (videoData) {
                this._stopStatusPolling(videoId);
                this._cleanupMPVProcess(videoId, videoData.hwnd);

                if (isDestroyWindow && videoData.window && !videoData.window.isDestroyed()) {
                    videoData.window.destroy();
                }

                this._cleanupVideoData(videoId,isDestroyWindow);
                return true;
            }
            return false;
        } catch (error) {
            console.error('关闭视频窗口失败:', error);
            return false;
        }
    }

    /**
     * 清理视频数据
     */
    _cleanupVideoData(videoId, isDestroyWindow = true) {
        if(isDestroyWindow){
            if (this.mode === 'single') {
                this.videoWindow = null;
                this.videoWindows.delete('single_window');
            } else {
                this.videoWindows.delete(videoId);
            }
        }

        this.playbackStatus.delete(videoId);
        this.statusIntervals.delete(videoId);
        this._destroySocket(videoId);
        // console.log("清理视频数据")
    }

    /**
     * 清理视频窗口
     */
    _cleanupVideoWindow(videoId) {
        this._stopStatusPolling(videoId);

        const videoData = this._getWindowData(videoId);
        if (videoData) {
            this._cleanupMPVProcess(videoId, videoData.hwnd);
        }

        this._cleanupVideoData(videoId);
    }

    /**
     * 清理 MPV 进程
     */
    _cleanupMPVProcess(videoId, hwnd) {
        const mpvData = this.mpvProcesses.get(hwnd);
        if (mpvData && mpvData.process) {
            try {
                this._sendIPCCommand(videoId, mpvData.ipcSocketPath, { command: ['quit'] }).catch((e) => {
                    console.log('退出失败',e);
                });

                setTimeout(() => {
                    if (!mpvData.process.killed) {
                        mpvData.process.kill();
                    }
                    console.log('清理 MPV 进程');
                }, 1000);
            } catch (error) {
                console.error('终止 MPV 进程失败:', error);
                mpvData.process.kill();
            }
            this.mpvProcesses.delete(hwnd);
        }
    }

    /**
     * 销毁所有视频窗口和进程
     */
    destroyAll() {
        // 停止所有状态轮询
        this.statusIntervals.forEach((interval, videoId) => {
            this._stopStatusPolling(videoId);
        });

        // 关闭所有视频窗口
        if (this.mode === 'single') {
            if (this.videoWindow && !this.videoWindow.isDestroyed()) {
                this.videoWindow.destroy();
            }
        } else {
            this.videoWindows.forEach((data, id) => {
                if (data.window && !data.window.isDestroyed()) {
                    data.window.destroy();
                }
            });
        }

        // 清理所有 MPV 进程
        this.mpvProcesses.forEach((data, hwnd) => {
            this._cleanupMPVProcess(data.videoId, hwnd);
        });

        // 清理所有 IPC sockets
        this.ipcSockets.forEach((socketData, videoId) => {
            this._destroySocket(videoId);
        });

        this.videoWindows.clear();
        this.mpvProcesses.clear();
        this.playbackStatus.clear();
        this.statusIntervals.clear();
        this.ipcSockets.clear();
        this.pendingPromises.clear();
    }

    // 播放控制方法保持不变
    async togglePlayPause(videoId) {
        return await this.sendCommand(videoId, { command: ['cycle', 'pause'] });
    }

    async pause(videoId) {
        return await this.sendCommand(videoId, { command: ['set_property', 'pause', true] });
    }

    async play(videoId) {
        return await this.sendCommand(videoId, { command: ['set_property', 'pause', false] });
    }

    async seek(videoId, time) {
        return await this.sendCommand(videoId, { command: ['seek', time, 'absolute'] });
    }

    async setMute(videoId, isMute) {
        return await this.sendCommand(videoId, { command: ['set_property', 'mute', isMute] });
    }

    async fastForward(videoId, seconds = 10) {
        return await this.sendCommand(videoId, { command: ['seek', seconds, 'relative+exact'] });
    }

    async rewind(videoId, seconds = 10) {
        return await this.sendCommand(videoId, { command: ['seek', -seconds, 'relative+exact'] });
    }

    async setSpeed(videoId, speed) {
        // console.log('setSpeed', videoId, speed);
        return await this.sendCommand(videoId, { command: ['set_property', 'speed', speed] });
    }

    async setVolume(videoId, volume) {
        const scaledVolume = Math.round((Number(volume) / 100) * 150);
        return await this.sendCommand(videoId, { command: ['set_property', 'volume', scaledVolume] });
    }

    async getResolution(videoId) {
        const wr = await this.sendCommand(videoId,{"command": ["get_property", "width"]}) ;
        const hr = await this.sendCommand(videoId,{"command": ["get_property", "height"]});
        return {width:wr.data, height:hr.data};
        // return await this.sendCommand(videoId, { command: ['set_property', 'video-params'] });
    }

    async replay(videoId) {
        await this.seek(videoId, 0);
        return await this.play(videoId);
    }

    async setWindowBounds(videoId, bounds) {
        try {
            const videoData = this._getWindowData(videoId);
            if (!videoData || !videoData.window) {
                return false;
            }
            videoData.window.setBounds(bounds, false);
            return true;
        } catch (error) {
            console.error('设置窗口位置失败:', error);
            return false;
        }
    }

    async getResetWindowBounds(videoId) {
        try {
            const videoData = this._getWindowData(videoId);
            if (!videoData || !videoData.window) {
                return null;
            }
            const bounds = videoData.window.getBounds();
            const params = await this.getResolution(videoId);
            if(params.width && params.height) {
                const [width, height] = getLogicalWH(params.width, params.height);
                return {
                    x: bounds.x,
                    y: bounds.y,
                    width: width,
                    height: height,
                }

                // videoData.window.setBounds(bounds, false);
            }
            console.error('设置窗口位置失败:', params);
            return null;
        } catch (error) {
            console.error('设置窗口位置失败:', error);
            return null;
        }
    }

    async resetWindowBounds(videoId) {
        const bounds = await this.getResetWindowBounds(videoId);
        if(bounds){
            const videoData = this._getWindowData(videoId);
            safeSetBounds(videoData.window,bounds);
        }
    }

    async setWindowVisible(videoId, visible) {
        try {
            const videoData = this._getWindowData(videoId);
            if (!videoData || !videoData.window) {
                return false;
            }
            if (visible) {
                videoData.window.show();
            } else {
                videoData.window.hide();
            }
            return true;
        } catch (error) {
            console.error('设置窗口可见性失败:', error);
            return false;
        }
    }

    /**
     * 获取播放状态
     */
    getPlaybackStatus(videoId) {
        // console.log('getPlaybackStatus', videoId);
        return this.playbackStatus.get(videoId) || {
            currentTime: 0,
            duration: 0,
            paused: true,
            hasMPV: false,
            filename: ''//未知文件
        };
    }

    /**
     * 获取所有视频窗口状态
     */
    getVideoWindowsStatus() {
        const status = {};

        if (this.mode === 'single' && this.videoWindow) {
            status['single_window'] = {
                hwnd: this.videoWindow.getNativeWindowHandle().readUInt32LE(0),
                bounds: this.videoWindow.getBounds(),
                isDestroyed: this.videoWindow.isDestroyed()
            };
        } else {
            this.videoWindows.forEach((data, id) => {
                status[id] = {
                    hwnd: data.hwnd,
                    bounds: data.window.getBounds(),
                    isDestroyed: data.window.isDestroyed()
                };
            });
        }

        return status;
    }

    /**
     * 设置模式（运行时切换）
     */
    setMode(mode) {
        if (mode !== this.mode) {
            // 切换模式前先清理当前状态
            this.destroyAll();
            this.mode = mode;
        }
    }
}