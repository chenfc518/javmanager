import {app, ipcMain, session, BrowserWindow, BrowserView, globalShortcut, dialog, screen, Menu} from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'url';
import config, {showPath} from "./electron/config.js";
import fs,{promises as fsp} from 'fs';
import {spawn} from 'child_process';
import https from 'https';
import zlib from 'zlib';
import WindowsMPVController from "./electron/windows-mpv-controller.js";
import mpv from "mpv";
import {getLogicalWH, getVideoDuration, headerFooterHeight, isFullScreen, loadLargeJson} from "./electron/common.js";
import {getVideoInfo} from "./common/Tools.js";
import net from 'node:net';
import WebSocket from 'ws';

// ================= 全局异常保护（防止未捕获的异步错误导致应用静默闪退） =================
process.on('uncaughtException', (err) => {
    console.error('【主进程全局未捕获异常】:', err);
});
process.on('unhandledRejection', (reason) => {
    console.error('【主进程全局未处理拒绝】:', reason);
});

// ================= 免安装便携版：强制重定向 userData 到 .exe 同级目录 =================
if (app.isPackaged) {
    app.setPath('userData', path.join(path.dirname(process.execPath), 'userData'));
} else {
    app.setPath('userData', path.join(path.resolve(), 'userData'));
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const userDataDir = app.getPath('userData');
const userConfigDir = path.join(userDataDir, 'config');
if (!fs.existsSync(userConfigDir)) fs.mkdirSync(userConfigDir, { recursive: true });

// 只读内置配置目录（与 server/utils/common.js 对齐）
// 开发环境 -> <项目>/server/config
// 打包后   -> <exe>/resources/server/config
const builtInConfigDir = app.isPackaged
    ? path.join(process.resourcesPath, 'server', 'config')
    : path.join(path.resolve(), 'server', 'config');

// 可读写数据 -> 统一放 userData 下（与 server/utils/common.js 对齐）
export const recordTxtPath = path.join(userConfigDir, 'record.txt');
export const actorMapFilePath = path.join(userConfigDir, 'actor.json');
const actorJsonFile = actorMapFilePath;

const gfriendsDir = path.join(userDataDir, 'gfriends');
const gfriendsJSONFilePath = path.join(gfriendsDir, 'Filetree.json');
const gfriendsFolder = gfriendsDir;
const tempFile = path.join(gfriendsDir, 'Filetree.json.gz');
const etagFile = path.join(gfriendsDir, 'Filetree.json.etag');

// 只读字典 -> 直接读 builtInConfigDir
const genResJsonFile = path.join(builtInConfigDir, 'ltx_data', 'genres.json');
const genresTypeJsonFile = path.join(builtInConfigDir, 'ltx_data', 'genres.type.json');
const ltxPage1File = path.join(builtInConfigDir, 'ltx_data', 'page001.json');

const githubPath = 'https://raw.githubusercontent.com/gfriends/gfriends/refs/heads/master/Filetree.json';

let win, view;
const winWidth = 1200;
const winHeight = 900;

let mainWindow;
let mpvController;

// 为所有渲染进程窗口启用原生中文右键菜单（支持输入框剪切/复制/粘贴/全选等）
app.on('web-contents-created', (_event, contents) => {
    contents.on('context-menu', (_e, params) => {
        const template = [];
        if (params.isEditable) {
            template.push(
                { label: '撤销', role: 'undo', enabled: params.editFlags.canUndo },
                { label: '重做', role: 'redo', enabled: params.editFlags.canRedo },
                { type: 'separator' },
                { label: '剪切', role: 'cut', enabled: params.editFlags.canCut },
                { label: '复制', role: 'copy', enabled: params.editFlags.canCopy },
                { label: '粘贴', role: 'paste', enabled: params.editFlags.canPaste },
                { label: '删除', role: 'delete', enabled: params.editFlags.canDelete },
                { type: 'separator' },
                { label: '全选', role: 'selectAll', enabled: params.editFlags.canSelectAll }
            );
        } else if (params.selectionText && params.selectionText.trim()) {
            template.push({ label: '复制', role: 'copy' });
        }

        if (template.length > 0) {
            const menu = Menu.buildFromTemplate(template);
            const win = BrowserWindow.fromWebContents(contents);
            menu.popup(win ? { window: win } : undefined);
        }
    });
});

/**
 * 免安装便携版初始化：若 userData 目录为空，将打包内置的初始配置复制过去
 */
function initUserDataFolder() {
    if (!app.isPackaged) return;

    try {
        const sourceGfriendsDir = path.join(process.resourcesPath, 'gfriends');
        if (!fs.existsSync(gfriendsJSONFilePath) && fs.existsSync(sourceGfriendsDir)) {
            fs.mkdirSync(gfriendsDir, { recursive: true });
            fs.cpSync(sourceGfriendsDir, gfriendsDir, { recursive: true });
            console.log('【初始化】已将内置 gfriends 复制到 userData 目录');
        }

        const sourceActorFile = path.join(builtInConfigDir, 'actor.json');
        if (!fs.existsSync(actorJsonFile) && fs.existsSync(sourceActorFile)) {
            fs.copyFileSync(sourceActorFile, actorJsonFile);
            console.log('【初始化】已将内置 actor.json 复制到 userData 目录');
        }
    } catch (err) {
        console.error('【初始化】复制便携版初始数据失败:', err);
    }
}

ipcMain.handle('mpv:get-params', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const videoId = config.getVideoId(win);
    let index_type = '';

    if(videoId) {
        index_type = 'mpv_player'
    }
    return {index_type};
});

async function createWindow() {
    mainWindow = new BrowserWindow({
        width: winWidth,
        height: winHeight,
        minWidth: 1200,
        minHeight: 900,
        fullscreenable: true,
        simpleFullscreen: false,
        transparent: false,
        frame: false,
        resizable: true,
        show: false,
        backgroundColor: '#111520',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            webSecurity: false,
            plugins: true,
        }
    });

    mainWindow.once('ready-to-show', () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.show();
        if (process.env.NODE_ENV === 'development') {
            mainWindow.webContents.openDevTools();
        }
    });

    let params = {
        index_type: ''
    };

    if (process.env.NODE_ENV === 'development') {
        mainWindow.loadURL('http://localhost:5173/index.html?index_type=');
        console.log('mainWindow is running!', mainWindow);
    } else {
        const filePath = app.isPackaged
            ? path.join(process.resourcesPath, 'app', 'index.html')
            : path.join(__dirname, '../dist/index.html');
        mainWindow.loadFile(filePath, {query: params});
    }
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
    return mainWindow;
}

// 设置 IPC 处理器
function setupIPCHandlers() {
    ipcMain.on('close-window', ()=> {
        if (mpvController) mpvController.destroyAll();
        mainWindow.close();
    });
    ipcMain.on('min-window', ()=> {
        mainWindow.minimize();
    });
    ipcMain.on('mpv:min-window', (event)=> {
        const win = BrowserWindow.fromWebContents(event.sender);
        win.setParentWindow(null);
        win.minimize();
    });
    ipcMain.on('max-window', ()=> {
        if (mainWindow.isMaximized()) {
            mainWindow.unmaximize();
        } else {
            mainWindow.maximize();
        }
    });

    // 查找用户电脑上的真实 Chrome 或 Windows 自带 Edge
    function findSystemBrowserPath() {
        const candidates = [
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
            'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ];
        return candidates.find((p) => p && fs.existsSync(p)) || null;
    }

// 获取一个随机空闲的本地端口，防止冲突
    function getFreePort() {
        return new Promise((resolve, reject) => {
            const srv = net.createServer();
            srv.listen(0, '127.0.0.1', () => {
                const addr = srv.address();
                srv.close(() => resolve(addr.port));
            });
            srv.on('error', reject);
        });
    }

// 通过 CDP JSON 接口轮询等待浏览器页面就绪
    async function waitForCdpTarget(port, timeoutMs = 15000) {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            try {
                const res = await fetch(`http://127.0.0.1:${port}/json/list`);
                if (res.ok) {
                    const list = await res.json();
                    const page = list.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
                    if (page) return page;
                }
            } catch {}
            await new Promise((r) => setTimeout(r, 350));
        }
        throw new Error('连接浏览器调试端口超时');
    }

    // 创建视频窗口
    ipcMain.handle('mpv:create-window', async (event, { videoPaths, bounds }) => {
        try {
            const parentWindow = BrowserWindow.fromWebContents(event.sender);
            if (!parentWindow) throw new Error('无法找到父窗口');
            let playPath;
            if (videoPaths && videoPaths.length > 0) {
                playPath = videoPaths[0];
                try {
                    await fsp.access(playPath);
                } catch (e) {
                    playPath = '';
                }
            }
            const [videoId, videoWindow] = await mpvController.createVideoWindow(parentWindow, playPath, __dirname, null, {debug: false});
            if (videoPaths && videoPaths.length > 0) {
                for (let i = 0; i < videoPaths.length; i++) {
                    try {
                        await fsp.access(videoPaths[i]);
                        const videoInfo = await getVideoInfo(videoPaths[i]);
                        config.addVideoFile(videoPaths[i], videoInfo?.duration || 0);
                    } catch (error) {}
                }
                if (videoWindow && !videoWindow.isDestroyed()) {
                    videoWindow.webContents.send('mpv:playlist-updated');
                }
            }
            videoWindow.removeAllListeners('minimize');
            videoWindow.on('minimize', () => {
                if (!mainWindow?.webContents) return;
                mainWindow.webContents.send('video-minimized', {videoId});
            });
            handleRestoreVideoWindow(videoId);
            mainWindow.webContents.send('hide-restore-button');
            return { success: true, videoId };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    function handleRestoreVideoWindow(videoId) {
        const data = mpvController.getVideoWindowData(videoId);
        if (!data || !data.window) return false;
        const videoWindow = data.window;
        if (videoWindow.isMinimized()) videoWindow.restore();
        videoWindow.setParentWindow(mainWindow);
        videoWindow.show();
        videoWindow.focus();
    }

    ipcMain.handle("restore-video-window", (event, {videoId}) => {
        handleRestoreVideoWindow(videoId);
        return true;
    });

    ipcMain.handle('mpv:set-bounds', async (event, { videoId, bounds }) => {
        try {
            const success = await mpvController.setWindowBounds(videoId, bounds);
            return { success };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:set-visible', async (event, { videoId, visible }) => {
        try {
            const success = await mpvController.setWindowVisible(videoId, visible);
            return { success };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:close-window', async (event) => {
        try {
            const win = BrowserWindow.fromWebContents(event.sender);
            const videoId = config.getVideoId(win);
            const success = await mpvController.closeVideo(videoId);
            mainWindow.webContents.send('video-closed');
            return { success };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:play-pause', async (event) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            return await mpvController.togglePlayPause(videoId);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:play', async (event) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            return await mpvController.play(videoId);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:pause', async (event) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            return await mpvController.pause(videoId);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:seek', async (event, { time }) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            return await mpvController.seek(videoId, time);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:fast-forward', async (event, { seconds, sec } = {}) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            return await mpvController.fastForward(videoId, seconds ?? sec);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:rewind', async (event, { seconds, sec } = {}) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            return await mpvController.rewind(videoId, seconds ?? sec);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.on('set-speed', async (event, { speed }) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            return await mpvController.setSpeed(videoId, speed);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:get-status', async (event, { videoId }) => {
        try {
            return await mpvController.getPlaybackStatus(videoId);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:getplaybackstatus', async (event) => {
        try {
            const videoId = config.getVideoId(BrowserWindow.fromWebContents(event.sender));
            const status = mpvController.getPlaybackStatus(videoId);
            return { success: true, status };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:switch-video', async (event, { videoPath }) => {
        try {
            const videoWin = BrowserWindow.fromWebContents(event.sender);
            const videoId = config.getVideoId(videoWin);
            try {
                await fsp.access(videoPath);
                return await mpvController.switchVideo(videoId, videoPath);
            } catch (error) {
                return { success: false, error: '视频文件不存在!' };
            }
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:start-status-polling', async (event, { videoId }) => {
        try {
            mpvController._startStatusPolling(videoId);
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('mpv:stop-status-polling', async (event, { videoId }) => {
        try {
            mpvController._stopStatusPolling(videoId);
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('select-folder', async (event,{index}) => {
        const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
        if (result.canceled) return null;
        let isSet = config.setSelectFolder(result.filePaths[0], index);
        return isSet ? result.filePaths[0] : null;
    });

    ipcMain.handle('get-tmp-select-folder', async (event,{index}) => {
        const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
        return result.canceled ? null : result.filePaths[0];
    });

    ipcMain.handle('get-tmp-select-file', async (event,{index}) => {
        const result = await dialog.showOpenDialog(mainWindow, {
            properties: ['openFile'],
            filters: [{ name: 'JSON 文件', extensions: ['json'] }]
        });
        return result.canceled ? null : result.filePaths[0];
    });

    ipcMain.handle('get-select-folders', async () => {
        return config.getSelectFolders();
    });

    ipcMain.on('log-info', (event, msg) => {
        console.log('来自渲染进程日志:', msg);
    });

    let lastBounds = null;
    let aspectRatio = 0;
    const [minWidth, minHeight] = getLogicalWH(480, 400);

    ipcMain.on('border-drag-start', (event, edge) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        lastBounds = win.getBounds();
        aspectRatio = lastBounds.width / (lastBounds.height - headerFooterHeight);
    });

    ipcMain.on('border-drag', (event, { dx, dy, edge }) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        const originalBounds = lastBounds;
        if (!originalBounds) return;

        const physicalDx = Math.round(dx);
        const physicalDy = Math.round(dy);
        const newBounds = { ...originalBounds };

        switch (edge) {
            case 'right':
                newBounds.width = Math.max(originalBounds.width + physicalDx, minWidth);
                newBounds.height = Math.max(newBounds.width / aspectRatio + headerFooterHeight, minHeight);
                break;
            case 'bottom':
                newBounds.height = Math.max(originalBounds.height + physicalDy, minHeight);
                newBounds.width = Math.max((newBounds.height - headerFooterHeight) * aspectRatio, minWidth);
                break;
            case 'left':
                newBounds.width = Math.max(originalBounds.width - physicalDx, minWidth);
                newBounds.height = Math.max(newBounds.width / aspectRatio + headerFooterHeight, minHeight);
                newBounds.x = originalBounds.x + (originalBounds.width - newBounds.width);
                newBounds.y = originalBounds.y + (originalBounds.height - newBounds.height);
                break;
            case 'top':
                newBounds.height = Math.max(originalBounds.height - physicalDy, minHeight);
                newBounds.width = Math.max((newBounds.height - headerFooterHeight) * aspectRatio, minWidth);
                newBounds.x = originalBounds.x + (originalBounds.width - newBounds.width);
                newBounds.y = originalBounds.y + (originalBounds.height - newBounds.height);
                break;
        }
        win.setBounds(newBounds);
        lastBounds = newBounds;
    });

    ipcMain.on('border-drag-end', (event) => {
        lastBounds = null;
    });

    ipcMain.handle('get-init-params', (event) => {
        let params = config.getConfig();
        params.genres = getGenresMap();
        params.genresTypes = getGenresTypeMap();
        params.ltxPage01File = ltxPage1File;
        return params;
    });

    ipcMain.handle('toggle-fullscreen', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win) {
            const isFull = isFullScreen(win);
            win.setFullScreen(!isFull);
            return !isFull;
        }
        return false;
    });

    ipcMain.handle('get-fullscreen', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        return win ? isFullScreen(win) : false;
    });

    ipcMain.handle('get-volume', (event) => config.getVolume());
    ipcMain.handle('get-mute', (event) => config.getMute());
    ipcMain.handle('get-speed', (event) => config.getPlaySpeed());

    ipcMain.handle('mpv:delete-videoFromList', async (event,{videoPath}) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        const videoId = config.getVideoId(win);
        config.deleteVideoFromList(videoPath);
        return await mpvController.stopVideoByVideoPath(videoId, videoPath);
    });

    ipcMain.handle('mpv:clear-playlist', async (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        const videoId = config.getVideoId(win);
        config.clearPlayList();
        return await mpvController.stopVideoByVideoPath(videoId, 'clear');
    });

    ipcMain.handle('open-file', async (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        const videoId = config.getVideoId(win);
        const result = await dialog.showOpenDialog(win, {
            title: '选择要打开的文件',
            properties: ['openFile'],
            filters: [{ name: '视频文件', extensions: ['mp4', 'mkv', 'avi', 'mov', 'vob', 'iso', 'ts', 'm2ts', 'rmvb', 'flv', 'wmv', 'rm', 'mpg', 'mpeg', 'm4v', 'm2t', 'mts'] }]
        });

        if (!result.canceled && result.filePaths.length > 0) {
            const videoPath = result.filePaths[0];
            await mpvController.switchVideo(videoId, videoPath);
            await new Promise(resolve => setTimeout(resolve, 500));
            const duration = await mpvController.getVideoDuration(videoId);
            config.addVideoFile(videoPath, duration);
            return { success: true, videoPath };
        } else {
            return null;
        }
    });

    ipcMain.handle('mpv:stop-video', async (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        const videoId = config.getVideoId(win);
        await mpvController.stopVideo(videoId);
    });

    ipcMain.on('mpv:set-play-type', async (event,{playType}) => {
        config.setPlayType(playType);
    });

    ipcMain.handle('mpv:replay', async (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        const videoId = config.getVideoId(win);
        await mpvController.replay(videoId);
    });

    ipcMain.on('set-volume', (event, value) => {
        config.setVolume(value);
        const win = BrowserWindow.fromWebContents(event.sender);
        const videoId = config.getVideoId(win);
        mpvController.setVolume(videoId, value);
    });

    ipcMain.on('set-mute', (event, value) => {
        config.setMute(value);
        const win = BrowserWindow.fromWebContents(event.sender);
        const videoId = config.getVideoId(win);
        mpvController.setMute(videoId, value);
    });

    ipcMain.handle('mpv:removeFavorite', (event, {id}) => config.removeFavorite(id));
    ipcMain.handle('mpv:addFavorite', (event, {id}) => config.addFavorite(id));
    ipcMain.handle('mpv:clearFavorite', (event) => config.clearFavorite());
    ipcMain.handle('get-actors', (event) => getActorMap());

    // ================= JavDB 登录弹窗并自动保存 Cookie =================
    ipcMain.handle('open-javdb-login-window', async (_, { forceRelogin = false } = {}) => {
        return new Promise(async (resolve) => {
            const ses = session.fromPartition('persist:javdb_auth');
            const chromeMajor = process.versions.chrome.split('.')[0];
            const chromeUA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
            ses.setUserAgent(chromeUA);

            // 同步修正 Sec-Ch-Ua，消除与 User-Agent 的指纹矛盾
            ses.webRequest.onBeforeSendHeaders(
                { urls: ['*://*.javdb.com/*'] },
                (details, callback) => {
                    const headers = { ...details.requestHeaders };
                    headers['User-Agent'] = chromeUA;
                    headers['Sec-Ch-Ua'] = `"Google Chrome";v="${chromeMajor}", "Chromium";v="${chromeMajor}", "Not_A Brand";v="24"`;
                    headers['Sec-Ch-Ua-Mobile'] = '?0';
                    headers['Sec-Ch-Ua-Platform'] = '"Windows"';
                    callback({ requestHeaders: headers });
                }
            );

            if (forceRelogin) {
                try {
                    await ses.clearStorageData({ storages: ['cookies'] });
                } catch {}
            }

            try {
                await ses.cookies.set({ url: 'https://javdb.com', name: 'over18', value: '1' });
                await ses.cookies.set({ url: 'https://javdb.com', name: 'locale', value: 'zh' });
            } catch {}

            const loginWin = new BrowserWindow({
                width: 900,
                height: 680,
                title: '登录 JavDB 账号（请点击右上角登入，并勾选保持登入）',
                autoHideMenuBar: true,
                backgroundColor: '#14161c',
                parent: mainWindow || undefined,
                webPreferences: {
                    session: ses,
                    nodeIntegration: false,
                    contextIsolation: true,
                },
            });

            let isResolved = false;

            const showErrorInWindow = (title, detail) => {
                if (loginWin.isDestroyed()) return;
                const html = `
                  <html>
                    <body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#14161c;color:#e5e7eb;font-family:sans-serif;padding:24px;box-sizing:border-box;text-align:center;">
                      <h3 style="color:#f45873;margin:0 0 12px;">${title}</h3>
                      <p style="color:#9ca3af;font-size:13px;line-height:1.6;margin:0;">${detail}</p>
                      <p style="color:#6b7280;font-size:12px;margin-top:16px;">请确认 VPN / 系统代理已开启并可正常访问 javdb.com</p>
                    </body>
                  </html>
                `;
                loginWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
            };

            const saveCookieAndClose = async () => {
                if (isResolved) return;
                const cookies = await ses.cookies.get({ domain: 'javdb.com' });
                const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join('; ');

                const saveDir = path.join(userDataDir, 'config');
                if (!fs.existsSync(saveDir)) {
                    fs.mkdirSync(saveDir, { recursive: true });
                }

                fs.writeFileSync(
                    path.join(saveDir, 'javdb_cookie.json'),
                    JSON.stringify({ cookie: cookieStr, updateTime: Date.now() }, null, 2),
                    'utf-8'
                );

                isResolved = true;
                if (!loginWin.isDestroyed()) loginWin.close();
                resolve({ success: true, message: 'JavDB 登录成功！' });
            };

            const checkLoginSuccess = async () => {
                if (isResolved || loginWin.isDestroyed()) return;
                const currentUrl = loginWin.webContents.getURL();
                if (!currentUrl.includes('javdb.com')) return;
                if (currentUrl.includes('/login') || currentUrl.includes('/user_sessions')) return;

                try {
                    const cookies = await ses.cookies.get({ domain: 'javdb.com' });
                    const hasRememberToken = cookies.some((c) => c.name === 'remember_me_token' && c.value);
                    const hasLogoutBtn = await loginWin.webContents.executeJavaScript(
                        `Boolean(document.querySelector('a[href*="/logout"]'))`
                    );
                    if (hasRememberToken || hasLogoutBtn) {
                        await saveCookieAndClose();
                    }
                } catch {}
            };

            // 2. 监听加载失败（忽略 -3 ERR_ABORTED，这是重定向时的正常取消）
            loginWin.webContents.on('did-fail-load', (_, errorCode, errorDescription, validatedURL, isMainFrame) => {
                if (!isMainFrame || errorCode === -3) return;
                console.error(`[JavDB 登录窗口加载失败] ${errorCode} ${errorDescription} <- ${validatedURL}`);
                showErrorInWindow('页面加载失败', `${errorDescription} (${errorCode})<br>${validatedURL}`);
            });

            loginWin.webContents.on('did-finish-load', checkLoginSuccess);

            loginWin.on('closed', () => {
                if (!isResolved) {
                    resolve({ success: false, message: '登录已取消' });
                }
            });

            // 如需进一步排查 Cloudflare/JS 报错，可临时解开下面这行看独立控制台：
            // loginWin.webContents.openDevTools({ mode: 'detach' });

            loginWin.loadURL('https://javdb.com/login', { userAgent: chromeUA }).catch((err) => {
                if (err?.code === 'ERR_ABORTED') return;
                console.error('[JavDB loadURL 异常]', err);
            });
        });
    });
}

let serverProcess;
function startServer(){
    const isDev = process.env.NODE_ENV === 'development';
    if(isDev) return;

    const serverPath = app.isPackaged
        ? path.join(process.resourcesPath,'server', 'index.js')
        : path.join(__dirname, '..','server', 'index.js');

    // 增加一个日志记录文件，这样即使后台静默崩溃，你也能看到具体原因
    const logFile = path.join(userDataDir, 'server_log.txt');
    const out = fs.openSync(logFile, 'a');

    serverProcess = spawn(process.execPath, [serverPath], {
        env: {
            ...process.env,
            NODE_ENV: 'production',
            ELECTRON_RUN_AS_NODE: 'true',
            APP_USER_DATA: userDataDir
        },
        stdio: ['ignore', out, out] // 把所有日志写进 userData/server_log.txt
    });

    // serverProcess.stdout.on('data', (data) => console.log(`Server: ${data}`));
    // serverProcess.stderr.on('data', (data) => console.error(`Server Error: ${data}`));
    serverProcess.on('close', (code) => console.log(`Server process exited with code ${code}`));
}

app.commandLine.appendSwitch("no-sandbox");

const threeDaysTime = 3 * 24 * 60 * 60 * 1000;
function checkAndDownload() {
    const localFile = gfriendsJSONFilePath;
    const remoteUrl = githubPath;

    try {
        const tagStat = fs.statSync(etagFile);
        const time = tagStat.mtime.getTime();
        if(Date.now() - time < threeDaysTime) {
            return;
        }
    } catch (error) {
        return;
    }

    const req = https.request(remoteUrl, { method: 'HEAD' }, (headRes) => {
        let remoteETag = headRes.headers.etag;
        fs.stat(localFile, (err, stats) => {
            let localETag = null;
            try {
                localETag = fs.readFileSync(etagFile, 'utf8');
            } catch (e) {}

            if (remoteETag) {
                remoteETag = remoteETag.replaceAll('\"', '');
            }

            if (localETag !== remoteETag) {
                https.get(remoteUrl, {
                    headers: {
                        'Accept-Encoding': 'gzip, deflate',
                        'User-Agent': 'Node.js'
                    }
                }, (downloadRes) => {
                    if (downloadRes.statusCode !== 200) return;

                    const gunzip = zlib.createGunzip();
                    const fileStream = fs.createWriteStream(tempFile);

                    downloadRes.on('error', () => fileStream.destroy());
                    gunzip.on('error', () => downloadRes.pipe(fileStream));

                    fileStream.on('finish', async () => {
                        await loadLargeJson(gfriendsJSONFilePath);
                        fs.writeFileSync(etagFile, remoteETag);
                        if (fs.existsSync(localFile)) fs.unlinkSync(localFile);
                        fs.rename(tempFile, localFile, (err) => {
                            if (err) console.error('重命名失败:', err);
                        });
                    });

                    downloadRes.pipe(gunzip).pipe(fileStream);
                }).on('error', () => {});
            }
        });
    });

    req.on('error', () => {});
    req.end();
}

function getActorMap(){
    if(fs.existsSync(actorJsonFile)) {
        const content = fs.readFileSync(actorJsonFile, 'utf8');
        if (content) {
            try {
                const map = JSON.parse(content);
                for (const [key, value] of Object.entries(map)) {
                    if(value['head']){
                        value['head'] = `${gfriendsFolder}/${value['head']}`;
                        value['head'] = value['head'].split('?')[0].replaceAll('\\','/');
                    }
                }
                return map;
            } catch (err) {
                return null;
            }
        }
    }
    return null;
}

function getGenresMap(){
    if(fs.existsSync(genResJsonFile)) {
        try {
            return JSON.parse(fs.readFileSync(genResJsonFile, 'utf8'));
        } catch { return null; }
    }
    return null;
}

function getGenresTypeMap(){
    if(fs.existsSync(genresTypeJsonFile)) {
        try {
            return JSON.parse(fs.readFileSync(genresTypeJsonFile, 'utf8'));
        } catch { return null; }
    }
    return null;
}

app.whenReady().then(async () => {
    initUserDataFolder();
    startServer();
    mainWindow = await createWindow();
    mpvController = new WindowsMPVController();

    const filter = { urls: ['*://*/*'] };

    session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ['*://*/*'] },
        (details, callback) => {
            if (details.resourceType === 'image') {
                const headers = { ...details.requestHeaders };
                for (const key of Object.keys(headers)) {
                    const lower = key.toLowerCase();
                    if (lower === 'referer' || lower === 'origin' || lower === 'user-agent') {
                        delete headers[key];
                    }
                }
                headers['User-Agent'] = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
                callback({ requestHeaders: headers });
                return;
            }
            callback({ requestHeaders: details.requestHeaders });
        }
    );

    // 👇 已修复：将原先拼写错误的 headers 改为正确的 details.responseHeaders
    session.defaultSession.webRequest.onHeadersReceived(filter, (details, callback) => {
        if (details.resourceType === 'image') {
            const headers = { ...details.responseHeaders };
            for (const key of Object.keys(headers)) {
                if (key.toLowerCase() === 'cross-origin-resource-policy') {
                    delete headers[key];
                }
            }
            callback({ responseHeaders: headers });
            return;
        }
        callback({ responseHeaders: details.responseHeaders });
    });

    setupIPCHandlers();
    mainWindow.webContents.on('before-input-event', (event, input) => {
        if (input.key === 'F11') {
            event.preventDefault();
        }
    });
    console.log('Electron MPV 播放器已启动');

    // checkActorAndDownloadImage();
    // checkAndDownload();
});

app.on('window-all-closed', () => {
    try {
        if (mpvController) mpvController.destroyAll();
    } catch {}
    if (serverProcess && !serverProcess.killed) {
        try { serverProcess.kill('SIGKILL'); } catch {}
    }
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        await createWindow();
    }
});

app.on('before-quit', () => {
    try {
        if (mpvController) mpvController.destroyAll();
    } catch {}
});