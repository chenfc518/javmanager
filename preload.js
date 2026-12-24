import { contextBridge, ipcRenderer, shell } from 'electron';

// let MPV = require('mpv.js');


let mpvPlayer = null;

// 暴露安全的 API 给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
    selectFolder: (index) => ipcRenderer.invoke('select-folder',{index}),
    getTmpSelectFile: (index) => ipcRenderer.invoke('get-tmp-select-file',{index}),
    getTmpSelectFolder: (index) => ipcRenderer.invoke('get-tmp-select-folder',{index}),
    getSelectFolders: () => ipcRenderer.invoke('get-select-folders'),
    openFile:() => ipcRenderer.invoke('open-file'),
    closeWindow: () => ipcRenderer.send('close-window'),
    minWindow: () => ipcRenderer.send('min-window'),
    maxWindow: () => ipcRenderer.send('max-window'),
    getActors: () => ipcRenderer.invoke('get-actors'),
    onVideoMinimized: (callback) => ipcRenderer.on("video-minimized", callback),
    onVideoClosed: (callback) => ipcRenderer.on("video-closed", callback),
    restoreVideoWindow: (videoId) => ipcRenderer.invoke("restore-video-window",{videoId}),
    hideRestoreButton: (callback) => ipcRenderer.on('hide-restore-button', callback),
    openBrowser: (url) => shell.openExternal(url),
    openJavdbLoginWindow: (options = {}) => ipcRenderer.invoke('open-javdb-login-window', options),
});

contextBridge.exposeInMainWorld('mpvAPI', {
    /**
     * 启动window时获取的参数，之前用index.html?param=xxx不安全
     * @returns {Promise<any>}
     */
    getParams: () => ipcRenderer.invoke('mpv:get-params'),
    minWindow: () => ipcRenderer.send('mpv:min-window'),
    createWindow: (params) =>
        ipcRenderer.invoke('mpv:create-window', params),
    closeVideoWindow: () => ipcRenderer.invoke('mpv:close-window'),
    playVideo: () => ipcRenderer.invoke('mpv:play'),
    pauseVideo: () => ipcRenderer.invoke('mpv:pause'),
    fastForward: (sec = 5) => ipcRenderer.invoke('mpv:fast-forward', {sec}),
    rewind: (sec = 5) => ipcRenderer.invoke('mpv:rewind', {sec}),
    getPlaybackStatus: () => ipcRenderer.invoke('mpv:getplaybackstatus'),
    seekVideo:(time) => ipcRenderer.invoke('mpv:seek', {time}),

    borderDrag:(dx,dy,edge) => ipcRenderer.send('border-drag',{dx,dy,edge}),
    borderDragStart:(dx,dy,edge) => ipcRenderer.send('border-drag-start',{dx,dy,edge}),
    borderDragEnd:(dx,dy,edge) => ipcRenderer.send('border-drag-end',{dx,dy,edge}),
    toggleFullScreen: () => ipcRenderer.invoke('toggle-fullscreen'),
    getFullScreen: () => ipcRenderer.invoke('get-fullscreen'),

    setVolume: (value) => ipcRenderer.send('set-volume',value),
    getVolume: () => ipcRenderer.invoke('get-volume'),
    setMute: (value) => ipcRenderer.send('set-mute',value),
    getMute: () => ipcRenderer.invoke('get-mute'),
    setSpeed: (value) => ipcRenderer.send('set-speed', {speed:value}),
    getSpeed: () => ipcRenderer.invoke('get-speed'),
    getInitParams: () => ipcRenderer.invoke('get-init-params'),
    switchVideo: (videoPath) => ipcRenderer.invoke('mpv:switch-video',{videoPath}),
    deleteVideoFromList: (videoPath) => ipcRenderer.invoke('mpv:delete-videoFromList',{videoPath}),
    clearPlayList: () => ipcRenderer.invoke('mpv:clear-playlist'),
    setPlayType: (playType) => ipcRenderer.send('mpv:set-play-type',{playType}),
    stopVideo: () => ipcRenderer.invoke('mpv:stop-video'),
    replay:() => ipcRenderer.invoke('mpv:replay'),
    getPlayList: () => ipcRenderer.invoke('mpv:getplaylist'),
    removeFavorite: (id) => ipcRenderer.invoke('mpv:removeFavorite',{id}),
    addFavorite: (id) => ipcRenderer.invoke('mpv:addFavorite',{id}),
    clearFavorite: () => ipcRenderer.invoke('mpv:clearFavorite'),
    onPlaylistUpdated: (callback) => ipcRenderer.on('mpv:playlist-updated', callback),
    // addVideoFile: (videoPath,duration) =>ipcRenderer.invoke('mpv:add-videoFile',{videoPath,duration}),
});

contextBridge.exposeInMainWorld('logger', {
    info: (msg) => ipcRenderer.send('log-info', msg)
})
