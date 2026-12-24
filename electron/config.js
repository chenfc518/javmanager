import fs from 'fs';
import path from 'path';
import {fileURLToPath} from "url";
import {getDriveBySerial, getVolumeSerial} from "../common/Tools.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultVolume = 60;
const defaultPlaySpeed = 1;
const singleVideoId = 'single_window';

// console.log(dbDir)
/**
 * 1.单个播放 2.顺序播放 3.列表循环 4.单个循环 5.随机播放
 * @type {number}
 */
const defaultPlayType = 1;
const defaultSerialNumber = 'AAAAAAAA';

function getSelectFolders(){
    const obj = getConfig();
    if(!obj.selectFolders){
        return null;
    }
    return obj.selectFolders;
}
const isDev = process.env.NODE_ENV === 'development';

// 只读内置资源根目录：
// 开发环境 -> <项目>/electron
// 打包后   -> <exe>/resources（兼容 main 进程和 ELECTRON_RUN_AS_NODE 下的 server 子进程）
const resourcesBase = isDev
    ? __dirname
    : (typeof process.resourcesPath === 'string'
        ? process.resourcesPath
        : process.env.APP_USER_DATA
            ? path.join(path.dirname(process.env.APP_USER_DATA), 'resources')
            : path.join(path.dirname(process.execPath), 'resources'));

// 可读写数据根目录：
// 开发环境 -> <项目>/electron（保留你原有的 electron/config 和 electron/db 数据）
// 打包后   -> <exe>/userData（与 main.js / server/utils/common.js 一致）
const userDataBase = isDev
    ? __dirname
    : (process.env.APP_USER_DATA
        ? process.env.APP_USER_DATA
        : path.join(path.dirname(process.execPath), 'userData'));

function resolveResourcePath(...args) {
    return path.join(resourcesBase, ...args);
}

function resolveUserDataPath(...args) {
    return path.join(userDataBase, ...args);
}

// 可读写数据
const configDir = resolveUserDataPath('config');
const configPath = resolveUserDataPath('config', 'config.json');
const dbDir = resolveUserDataPath('db');
const databasePath = resolveUserDataPath('db', 'jav.db');

// 只读工具
const mpvExePath = resolveResourcePath('mpv', 'mpv.exe');
const m7zExePath = resolveResourcePath('7z', '7z.exe');
const ffprobePath = resolveResourcePath('ffmpeg', 'ffprobe.exe');

function setSelectFolder(folderPath, index){
    let obj = getConfig();
    let vol = folderPath.split(':')[0];
    let serialNumber = getVolumeSerial(vol);

    if(obj.selectFolders && obj.selectFolders.length > 0){
        for(let i=0;i<obj.selectFolders.length;i++){
            if(obj.selectFolders[i]){
                if(obj.selectFolders[i].path === folderPath){
                    return false;
                }
            }
        }
    }

    obj.selectFolders[index] = {serialNumber, path:folderPath};
    _writeConfig(obj);
    return true;
}

export function showPath(path){
    return path.replace('G:\\pic_backup\\single\\uploaded\\0401-0600\\convert\\electron-app', '');
}

function getConfig () {
    let obj = null;
    if(fs.existsSync(configPath)){
        const content = fs.readFileSync(configPath,'utf8');
        if(content){
            try {
                obj = JSON.parse(content);
                if(!obj.volume && obj.volume !== 0){
                    // console.log(obj.volume);
                    obj.volume = defaultVolume;
                }
                obj.isMute = !!obj.isMute;
                obj.playSpeed = obj.playSpeed || defaultPlaySpeed;
                obj.playList = obj.playList || [];
                obj.playType = obj.playType || defaultPlayType;
                obj.selectFolders = obj.selectFolders || [];
                obj.favoriteList = obj.favoriteList || [];

                for(let i=0;i<obj.selectFolders.length;i++){
                    if(obj.selectFolders[i]){
                        let sf = obj.selectFolders[i];
                        if (sf.serialNumber && (!sf.path || !fs.existsSync(sf.path))) {
                            let driver = getDriveBySerial(sf.serialNumber);
                            if(driver){
                                // console.log("driver:",driver);
                                driver = driver.replace(':',"");
                                let arr = sf.path.split(':');
                                sf.path = driver + ':' + arr[1];
                            }
                        }
                    }
                }
            }catch(e){
                console.error(e);
            }
        }
    }

    if(obj){
        return obj;
    }

    return {
        volume: defaultVolume,
        playSpeed: defaultPlaySpeed,
        isMute: false,
        playList: [],
        playType: defaultPlayType,
        selectFolders: [],
        favoriteList: [],
    };
}

function _writeConfig(config) {
    if(!fs.existsSync(configDir)){
        fs.mkdirSync(configDir,{ recursive: true });
    }
    fs.writeFileSync(configPath, JSON.stringify(config));
}

function _setConfigValue(key, value){
    let obj = getConfig();
    obj[key] = value;
    _writeConfig(obj);
}

function setVolume(value){
    _setConfigValue('volume', value);
}

function getVolume(){
    const ob = getConfig();
    // console.log('getVolume', !ob.volume);
    if(ob.volume !== undefined && ob.volume !== null){
        return ob.volume;
    }
    return 60;
}

function setMute(value){
    _setConfigValue('isMute', value);
}

function getMute(){
    const ob = getConfig();
    if(ob.isMute){
        return true;
    }
    return false;
}

function setPlaySpeed(value){
    _setConfigValue('playSpeed', value);
}
function getPlaySpeed(){
    const ob = getConfig();
    if(ob.playSpeed){
        return ob.playSpeed;
    }
    return 1;
}

function getVideoId(videoWindow){
    return videoWindow ? (videoWindow.videoId || singleVideoId) : singleVideoId;
}

function deleteVideoFromList(videoPath){
    const obj = getConfig();
    let playList = obj.playList;
    obj.playList = playList.filter(item => item.filePath !== videoPath);
    _writeConfig(obj);
}

function clearPlayList(){
    const obj = getConfig();
    obj.playList = [];
    _writeConfig(obj);
}

function getMPVExePath(){
    return mpvExePath;
}

function getCurrentDateTime() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

function addVideoFile(videoPath,duration, replace = false){
    const obj = getConfig();
    const playList = obj.playList;
    const exists = playList.some(item => item.filePath.replaceAll('\/','\\') === videoPath.replaceAll('\/','\\'));
    if(!exists){
        const time = getCurrentDateTime();
        playList.push({filePath:videoPath,duration:Math.trunc(duration),addDate:time});
        _writeConfig(obj);
    }else if(exists && replace){
        let index = playList.findIndex(item => item.filePath.replaceAll('\/','\\') === videoPath.replaceAll('\/','\\'));
        if(index !== -1){
            playList.splice(index, 1);
            const time = getCurrentDateTime();
            playList.push({filePath:videoPath,duration:Math.trunc(duration),addDate:time});
            _writeConfig(obj);
        }
    }
}

function setPlayType(type){
    const obj = getConfig();
    obj.playType = type;
    _writeConfig(obj);
}

function removeFavorite(id){
    const obj = getConfig();
    let arr = obj.favoriteList;
    const index = arr.indexOf(id);
    if(index !== -1){
        arr.splice(index, 1);
    }
    _writeConfig(obj);

    return obj;
}

function clearFavorite(){
    const obj = getConfig();
    obj.favoriteList = [];
    _writeConfig(obj);
    return obj;
}

function addFavorite(id){
    const obj = getConfig();
    let arr = obj.favoriteList;
    const index = arr.indexOf(id);
    if(index === -1){
        arr.push(id);
    }
    _writeConfig(obj);

    return obj;
}

export default {
    getSelectFolders,setSelectFolder,
    getConfig,getMPVExePath,addVideoFile,
    setVolume,getVolume,
    getMute,setMute,removeFavorite,addFavorite,clearFavorite,
    setPlaySpeed, getPlaySpeed,getVideoId,deleteVideoFromList,clearPlayList,
    setPlayType,ffprobePath,databasePath,dbDir,m7zExePath
}