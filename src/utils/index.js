import { customRef } from 'vue'

/**
 * 将秒数转换为 HH:MM:SS 格式
 * @param {number} seconds - 总秒数
 * @param {boolean} showHours - 是否总是显示小时部分（即使为0）
 * @returns {string} 格式化的时间字符串
 */
export function formatSecondsToTime(seconds, showHours = true) {
    // 处理无效输入
    if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) {
        return showHours ? '00:00:00' : '00:00';
    }

    // 取整
    seconds = Math.floor(seconds);

    // 计算小时、分钟、秒
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    // 格式化为两位数
    const formatNumber = (num) => num.toString().padStart(2, '0');

    // 根据是否显示小时返回不同格式
    if (showHours || hours > 0) {
        return `${formatNumber(hours)}:${formatNumber(minutes)}:${formatNumber(secs)}`;
    } else {
        return `${formatNumber(minutes)}:${formatNumber(secs)}`;
    }
}

// let selectedFolder = '';
// export function setJavFolder(value){
//     selectedFolder = value;
// }

// utils/urlParams.js

/**
 * 获取URL参数的工具函数
 * @param {string} key - 参数名，不传则返回所有参数对象
 * @param {string} url - 自定义URL，默认使用当前页面URL
 * @returns {string|object|null} 参数值或参数对象
 */
export function getUrlParam(key, url = window.location.href) {
    try {
        // 创建URL对象
        const urlObj = new URL(url)
        const params = new URLSearchParams(urlObj.search)

        // 如果不传key，返回所有参数对象
        if (!key) {
            const result = {}
            for (const [k, v] of params) {
                result[k] = v
            }
            return result
        }

        // 返回指定参数值
        return params.get(key)
    } catch (error) {
        console.error('URL参数解析失败:', error)
        return key ? null : {}
    }
}

/**
 * 设置URL参数（不刷新页面）
 * @param {object} params - 参数对象
 * @param {boolean} replace - 是否替换历史记录
 */
export function setUrlParams(params, replace = false) {
    const url = new URL(window.location.href)
    const searchParams = new URLSearchParams(url.search)

    // 设置新参数
    Object.entries(params).forEach(([key, value]) => {
        if (value === null || value === undefined || value === '') {

            searchParams.delete(key)
        } else {
            // if(key === 'filters')
            //     throw new Error("")
            searchParams.set(key, String(value))
        }
    })

    // 更新URL
    url.search = searchParams.toString()
    const method = replace ? 'replaceState' : 'pushState'
    // console.log(searchParams)
    window.history[method](null, '', url.toString())
}

/**
 * 删除URL参数
 * @param {string|string[]} keys - 要删除的参数名或参数名数组
 */
export function removeUrlParams(keys) {
    const keyArray = Array.isArray(keys) ? keys : [keys]
    const params = getUrlParam()

    keyArray.forEach(key => {
        delete params[key]
    })

    // console.log(params)
    setUrlParams(params, true)
}

/**
 * 创建一个可读写的自定义 ref
 * @param {any} initialValue 初始值
 * @param {Function} valueAfterFn 设置值 后自动调用的
 */
export function createCustomRef(initialValue, valueAfterFn) {
    return customRef((track, trigger) => {
        let value = initialValue

        return {
            get() {
                track() // 追踪依赖
                // console.log('GET ->', value)
                return value
            },
            set(newValue) {
                value = newValue
                valueAfterFn && !valueAfterFn(newValue)
                trigger() // 触发更新
            }
        }
    })
}

export const getImageUrl = (url,serialNumber = 'AAAAAAAA',local_url='') => {
    if(url && url.startsWith('http')) {
        if(local_url){
            return window.get_cache_img_url(local_url);
        }
        return url;
    }
    // return './images/noimage.jpg'
    let poster = "";
    if(url){
        const arr = url.split('|').map(s => s.trim()).filter(Boolean);
        for (let img of arr ) {
            if(img.includes('fanart')) {
                poster = img;
                break;
            }
        }
        if (!poster && arr.length > 0) {
            poster = arr[0];
        }
    }
    return getImageUrl2(poster,serialNumber,local_url);
}

export function getErrorImage(url){
    if(!url || !url.startsWith('http')){
        return '';
    }
    return url;
}

export const getImageUrl2 = (url, serialNumber, local_url = '') => {
    if (!url) return '';

    if (url.startsWith('http://') || url.startsWith('https://')) {
        if(local_url){
            return window.get_cache_img_url(local_url);
        }
        return url;
    }

    if (local_url && typeof window !== 'undefined' && typeof window.get_cache_img_url === 'function') {
        return window.get_cache_img_url(local_url);
    }

    if (typeof window !== 'undefined' && typeof window.get_api_url === 'function') {
        return window.get_api_url(
            `api/proxy_img?url=${encodeURIComponent(url)}&serialnumber=${encodeURIComponent(serialNumber || '')}`
        );
    }

    let _url = url;
    if(_url){
        _url = _url.replaceAll("/",'\\');
    }

    // console.log(serialNumber)
    if(electronConfig){
        const folders = electronConfig.selectFolders;
        let folderPath;
        for (let folder of folders){
            if(folder.serialNumber === serialNumber){
                folderPath = folder.path;
            }
        }
        // console.log(folderPath);
        return `${folderPath}\\${_url}`
    }


    return `\\${_url}`
}

/**
 * 智能获取图片链接：优先使用本地缓存，没有缓存则使用网络图片
 * @param {string} localName - item.local_fanart (例如 "abc12345.jpg")
 * @param {string} webUrl - item.webfanart (例如 "https://cf.javfree.me/...")
 */
export function getMovieImageUrl(localName, webUrl) {
    // 1. 如果本地缓存存在，直接使用后端本地静态服务，秒开且零流量！
    if (localName && typeof localName === 'string' && localName.trim()) {
        return window.get_api_url(`cache_images/${localName.trim()}`);
    }

    // 2. 如果本地还没下载，走原来的网络图逻辑
    return webUrl || '';
}

export function getNoImageUrl(){
    return process.env.NODE_ENV === 'development' ? '/src/assets/images/noimage.jpg' : '';
}

let electronConfig = null;
export async function getElectronConfig(){
    return electronConfig = await getMPV().getInitParams();
}

export function isFavorite(item, list){
    if(!list || list.length === 0 || !item){
        return false;
    }
    // console.log(item, list)
    for(let i = 0; i < list.length; i++) {
        const _item = list[i];
        if((_item.movie_id === item.id || _item.movie_id === item.movie_id)
            &&_item.type === 'favorite'){
            return true;
        }
    }
    return false;
}

export function getObjectType(val) {
    return Object.prototype.toString.call(val).slice(8, -1);
}

export function isAddDownload(item, list){
    if(!list || list.length === 0 || !item){
        return false;
    }

    for(let i = 0; i < list.length; i++) {
        const _item = list[i];
        if((_item.movie_id === item.id || _item.movie_id === item.movie_id)
            && _item.type !== 'favorite'
            && (_item.link === item.link || _item.link === item.videolist)){
            return true;
        }
    }
    return false;
}

export async function removeFavorite(mv){
    return electronConfig = await getMPV().removeFavorite(mv.id);
    // electronConfig = await getMPV().getInitParams();
}

export async function clearFavorite(){
    return electronConfig = await getMPV().clearFavorite();
}

// export async function addFavorite(mv){
//     return electronConfig = await getMPV().addFavorite(mv.id);
//     // electronConfig = await getMPV().getInitParams();
// }

export function getFullVideoPaths(movies){
    if(!Array.isArray(movies)){
        movies = [movies];
    }

    let videoPaths = [];
    for(let i=0; i<movies.length; i++){
        let mv = movies[i];
        if(mv.videolist){
            let arr = mv.videolist.split('|').map((p) => {
                const trimmed = p.trim();
                const isAbs = /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith('\\\\');
                let fullPath = isAbs ? trimmed : `${getFolderBySerialNumber(mv.serialnumber)}\\${trimmed}`;
                fullPath = fullPath.replaceAll(/\//g, '\\');
                return fullPath;
            });
            videoPaths = videoPaths.concat(arr);
        }
    }

    return videoPaths;
}

export function getFolderBySerialNumber(serialNumber){
    for (let i=0; i<electronConfig.selectFolders.length; i++) {
        let item = electronConfig.selectFolders[i];
        if(serialNumber === item.serialNumber){
            return item.path;
        }
    }

    return '';
}

export const filterTagsArr = ['h264','发行', '片商','系列'];

export const isFilterTag = (tag) => {
    if(!tag){
        return false;
    }

    let _tag = tag.toLowerCase();
    for(let i = 0; i < filterTagsArr.length; i++) {
        if(_tag.includes(filterTagsArr[i])){
            return true;
        }
    }
    return false;
}

export function checkGenres(genres, map){
    if(!map || !genres || !map[genres]){
        return false;
    }

    return true;
}

export function getGenresName(genres, map){
    if(checkGenres(genres, map)){
        return map[genres];
    }
    return '';
}

export const isNullNfoValue = (tag) => {
    let _tag = '';
    if(!tag || !tag.toLowerCase().trim()){
        return true;
    }
    _tag = tag.toLowerCase();

    if(_tag.includes('未知') || _tag.includes('not') || _tag.includes('found')
    || _tag.includes('null') || _tag.includes('undefined')){
        return true;
    }

    return false;
}

/**
 * 将字节数转换为易读的文件大小（B / KB / MB / GB / TB）
 * @param {number|string|null} bytes - 字节数
 * @param {number} [decimals=2] - 最多保留几位小数（默认 2 位）
 * @returns {string}
 */
export function formatFileSize(bytes, decimals = 2) {
    if (bytes === null || bytes === undefined || bytes === '') return '-';

    let val = Number(bytes);
    if (Number.isNaN(val) || val < 0) return '-';
    if (val === 0) return '0 B';

    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let i = 0;

    while (val >= 1024 && i < units.length - 1) {
        val /= 1024;
        i++;
    }

    // parseFloat 会自动去掉末尾多余的 0（例如 2.00 GB -> 2 GB）
    // 如果希望强制保留两位小数（如 2.00 GB），去掉外层的 parseFloat(...) 即可
    return `${parseFloat(val.toFixed(decimals))}${units[i]}`;
}

export async function checkActorAndDownloadImage(){
    // await fetch(window.get_api_url('api/check_actor_download_image'));
}

// export function playMovie(listStr,index = 0){
//     if(listStr && listStr.length > 0){
//         const arr = listStr.split('|');
//         _playMovie(arr[index]);
//     }
// }
// export function playMovieByPath(path){
//     _playMovie(path);
// }
//
// function _playMovie(path){
//     fetch(window.get_api_url(
//         `api/play_movie?movie_path=${path}`));
// }
//
// const testVideo = 'G:\\pic_backup\\single\\uploaded\\0401-0600\\convert\\JAV_output\\JULIA\\MIDD-972 JULIA\\MIDD-972-cd1.wmv'
// export async function playAllMovie(listStr){
//     // const str = encodeURIComponent(listStr)
//     //
//     // fetch(window.get_api_url(
//     //     `api/play_all_movie?movie_path=${str}`));
//
//     const result = await window.electronAPI.playVideo(testVideo);
//     if (result.success) {
//
//         console.log('视频加载成功', 'success');
//     } else {
//         console.log('加载视频失败: ' + result.error, 'error');
//     }
// }

/**
 * 通用节流函数
 * @param {Function} fn - 要被节流执行的函数
 * @param {number} delay - 节流间隔（毫秒）
 * @param {boolean} [immediate=false] - 是否立即执行一次
 * @returns {Function} - 返回带节流功能的函数
 */
export function throttle(fn, delay, immediate = false) {
    let timer = null;
    let lastCall = 0;

    return function (...args) {
        const now = Date.now();

        if (immediate && !lastCall) {
            fn.apply(this, args);
            lastCall = now;
            return;
        }

        if (now - lastCall >= delay) {
            fn.apply(this, args);
            lastCall = now;
        } else {
            clearTimeout(timer);
            timer = setTimeout(() => {
                fn.apply(this, args);
                lastCall = Date.now();
            }, delay - (now - lastCall));
        }
    };
}

export function getFileName(filePath){
    if(!filePath)return '';
    return filePath.split(/[/\\]/).pop();
}

/****************************************mpv接口方法*************************************/
export function getMPV(){
    return window.mpvAPI;
}

export function getElectronAPI(){
    return window.electronAPI;
}

// toggleFullScreen: () => ipcRenderer.invoke('toggle-fullscreen'),
//     getFullScreen: () => ipcRenderer.invoke('get-fullscreen'),
//
//     setVolume: (value) => ipcRenderer.send('set-volume',value),
//     getVolume: () => ipcRenderer.invoke('get-volume'),
//     setMute: (value) => ipcRenderer.send('set-mute',value),
//     getMute: () => ipcRenderer.invoke('get-mute'),
//     setSpeed: (value) => ipcRenderer.send('set-speed', value),
//     getSpeed: () => ipcRenderer.invoke('get-speed'),
//     getInitParams: () => ipcRenderer.invoke('get-init-params'),
//     switchVideo: (videoId, videoPath) => ipcRenderer.invoke('mpv:swit

function _getVideoId(){
    return getUrlParam('videoId') || 'single_window';
}

const playerTips = ['这里好空啊，放点视频进来吧～','等你的一部好片🍿','还没有视频哦～','我已经准备好啦，快让我播放点什么！'];

let lastTip = null;
export function getRandomItemNoRepeat() {
    if (playerTips.length === 0) return null;
    let item;
    do {
        item = playerTips[Math.floor(Math.random() * playerTips.length)];
    } while (item === lastTip && playerTips.length > 1);
    lastTip = item;
    return item;
}

export async function selectFolder(index) {
    let result = await window.electronAPI.selectFolder(index);
    await getSelectFolders();
    return result;
}

export async function getTmpSelectFile(index = 0){
    return await window.electronAPI.getTmpSelectFile(index);
}

export async function getTmpSelectFolder(index = 0){
    return await window.electronAPI.getTmpSelectFolder(index);
}

let _selectFolders = null;
export async function getSelectFolder(index) {
    if(_selectFolders && _selectFolders[index]){
        return _selectFolders[index];
    }
    _selectFolders = await getSelectFolders();

    if(_selectFolders){
        return _selectFolders[index];
    }
    return null;
}

export async function getSelectFolders(){
    _selectFolders = await window.electronAPI.getSelectFolders();
    return _selectFolders;
}




export function formatTimeAgo(dateInput) {
    if (!dateInput) return {s:'',f:''};

    let targetTime;

    if (typeof dateInput === 'string') {
        const trimmed = dateInput.trim();

        // 1. 如果只是纯日期格式 "YYYY-MM-DD"
        if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) {
            const [y, m, d] = trimmed.split('-').map(Number);
            // 本地时区解析为当天的 00:00:00（避免时区偏差）
            targetTime = new Date(y, m - 1, d).getTime();
        }
        // 2. 带时分秒的格式 "YYYY-MM-DD HH:mm:ss"
        else {
            targetTime = new Date(trimmed.replace(/-/g, '/')).getTime();
        }
    } else {
        targetTime = new Date(dateInput).getTime();
    }

    if (Number.isNaN(targetTime)) return {s:'',f:''};

    const diffMs = Date.now() - targetTime;

    // 如果遇到比当前还晚的未来时间（比如预告片），返回 '今天' 或 '刚刚'
    if (diffMs <= 0) return {s:'刚刚',f:'刚刚'};

    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);
    const diffMonth = Math.floor(diffDay / 30);
    const diffYear = Math.floor(diffDay / 365);

    if (diffYear >= 1) return {s:`${diffYear}y`,f:`${diffYear}年`};       // 超过 1 年 (例如: 19y)
    if (diffMonth >= 1) return {s:`${diffMonth}mo`,f:`${diffMonth}月`};    // 超过 1 个月 (例如: 2mo)
    if (diffDay >= 1) return {s:`${diffDay}d`,f:`${diffDay}天`};         // 超过 1 天 (例如: 5d)
    if (diffHour >= 1) return {s:`${diffHour}h`,f:`${diffHour}小时`};       // 超过 1 小时 (例如: 3h)
    if (diffMin >= 1) return {s:`${diffMin}min`,f:`${diffMin}分钟`};       // 超过 1 分钟 (例如: 12min)

    return {s:'刚刚',f:'刚刚'};
}

export { parseEd2k, parseMagnet, getLinkType, parseLink } from '../../common/linkParser.js';

// const mpvInstance = {
//     async toggleFullScreen(){
//         return await getMPV().toggleFullScreen(_getVideoId());
//     },
//     async getFullScreen(){
//         return await getMPV().getFullScreen(_getVideoId());
//     }
// }
