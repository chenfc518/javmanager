// scanWorker.js
import { parentPort, workerData } from 'worker_threads';
import klaw from 'klaw';
import path from 'path';
import fs from 'fs/promises';
import pLimit from 'p-limit';
import { XMLParser, XMLBuilder } from 'fast-xml-parser';
import { fileURLToPath } from 'url';
import {getVideoInfo, getVolumeSerial, isVideo} from "../common/Tools.js";
import {parseNFO} from "./DBUtils.js";

// 需要你实现或导入的函数：getVideoInfo, getVolumeSerial, isVideo, parseNFO
// 我在下面给出 reasonable placeholder 或说明，你需要用你已有的实现替换
// 示例： import { getVideoInfo, getVolumeSerial, isVideo } from './videoUtils.js';

const { folderPath, recordTxtPath, ignoreDirs = [],
    exts = ['.nfo'],
    concurrency = 6 } =
    workerData;

let scannedCount = 0;
let webNfoList = [];

(async function main() {
    try {
        // 1. 读取 recordTxtPath 到 Set（异步）
        const lineSet = await loadFileToSet(recordTxtPath);
        // 2. walkDir 异步遍历并处理文件，使用 klaw（事件驱动）
        // console.log(folderPath);
        await walkDir(folderPath, {
            ignoreDirs,
            exts,
            concurrency,
            onHandle: async (item) => {
                // item.path item.stats
                const nfoPath = item.path;
                // console.log(item)
                if ((nfoPath.indexOf('-cd') === -1 || nfoPath.indexOf('-cd1') !== -1) && (nfoPath.indexOf('-web') === -1)) {
                    const dirpath = path.dirname(nfoPath);

                    if (checkIsSameFolder(lineSet, dirpath)) return;

                    const files = await fs.readdir(dirpath);

                    // filter videos
                    const videoFiles = files.filter(isVideo);

                    // 并发限制 getVideoInfo
                    const limit = pLimit(concurrency);
                    const infos = await Promise.all(videoFiles.map(f => limit(async () => {
                        const file_path = path.join(dirpath, f);
                        try {
                            return await getVideoInfo(file_path); // 请保证这个函数是异步且不会 block
                        } catch (e) {
                            console.warn('getVideoInfo failed', file_path, e.message);
                            return null;
                        }
                    })));

                    // aggregate
                    let video_list = [];
                    let total_duration = 0;
                    let frame_width = 0;
                    let frame_height = 0;

                    for (let i = 0; i < infos.length; i++) {
                        const info = infos[i];
                        if (!info) continue;
                        total_duration += info.duration || 0;
                        const width = info.width || 0;
                        const height = info.height || 0;
                        const max_frame = Math.max(width, height);
                        if (max_frame > Math.max(frame_width, frame_height)) {
                            frame_width = width;
                            frame_height = height;
                        }
                        const fullVideo = path.join(dirpath, videoFiles[i]);
                        video_list.push(fullVideo);

                    }

                    const web_nfo = nfoPath.replace('-cd1','').replace('.nfo','-web.nfo');

                    // extrafanart
                    const extrafanart_list = [];
                    const extra_folder = path.join(dirpath, 'extrafanart');
                    try {
                        const stat = await fs.stat(extra_folder).catch(()=>null);
                        if (stat && stat.isDirectory()){
                            const imgs = await fs.readdir(extra_folder);
                            for (const img of imgs) {
                                extrafanart_list.push(path.join(extra_folder, img));
                            }
                        }
                    } catch (e) {
                        // ignore
                    }

                    const pre = nfoPath.replace(/\.nfo$/i, '');
                    const fanart = pre + '-fanart.jpg';
                    const poster = pre + '-poster.jpg';
                    const thumb = pre + '-thumb.jpg';
                    const webposts = [fanart, poster, thumb];

                    // update xml and write web_nfo (async)
                    await set_video_info({
                        folderPath,
                        frame_width, frame_height,
                        total_duration, nfoPath, web_nfo, video_list, webposts, extrafanart_list
                    });

                    webNfoList.push(web_nfo);
                    scannedCount++;

                    // send progress periodically
                    // if (scannedCount % 20 === 0) {
                    parentPort.postMessage({ type: 'progress', payload: { scanned: scannedCount } });
                    // }
                }
            }
        });

        // 扫描结束，回传结果
        parentPort.postMessage({ type: 'done', payload: webNfoList });

        // 可选：告诉主线程把 recordTxtPath 写入（也可以在主线程写）
        // const appendLines = webNfoList.map(item => {
        //     const nfoDir = path.dirname(item);
        //     const _arr = nfoDir.split(':');
        //     const serial = getVolumeSerial(_arr[0]);
        //     return serial + ':' + _arr[1];
        // });
        // parentPort.postMessage({ type: 'appendRecord', payload: { path: recordTxtPath, content: appendLines.join('\n') + '\n' } });

    } catch (err) {
        // console.log('error', err);
        parentPort.postMessage({ type: 'error', payload: { message: err.message } });
    }
})();

/* ---------- 辅助函数（全部异步） ---------- */

async function walkDir(rootDir, options = {}) {
    const { ignoreDirs = [], exts = ['.nfo'], concurrency = 20, onHandle = null } = options;
    return new Promise((resolve, reject) => {
        const limit = pLimit(concurrency);
        const tasks = [];

        klaw(rootDir)
            .on('data', (item) => {
                const relArr = path.relative(rootDir, item.path).split(/[\\/]/);
                if (relArr.some((p) => ignoreDirs.includes(p))) return;
                if (!item.stats.isFile()) return;
                const lowerPath = item.path.toLowerCase();
                if (exts.length > 0 && !exts.some((ext) => lowerPath.endsWith(ext.toLowerCase()))) return;

                tasks.push(limit(async () => {
                    if (onHandle) {
                        try {
                            await onHandle(item);
                        } catch (e) {
                            console.warn('onHandle error', item.path, e.message);
                        }
                    }
                }));
            })
            .on('end', async () => {
                try {
                    await Promise.all(tasks);
                    resolve();
                } catch (err) {
                    reject(err);
                }
            })
            .on('error', reject);
    });
}

async function loadFileToSet(filePath){
    return new Set();
    try {
        const data = await fs.readFile(filePath, 'utf8').catch(()=>null);
        if (!data) return new Set();
        const lines = data.split(/\r?\n/).filter(Boolean);
        return new Set(lines);
    } catch (e) {
        return new Set();
    }
}

function checkIsSameFolder(lineSet, path2) {
    if (path2) {
        let arr2 = path2.split(':');
        let driver2 = getVolumeSerial(arr2[0]); // 这个函数需同步或异步返回盘符序列号（你已有实现）
        let str = driver2 + ':' + arr2[1];
        return lineSet.has(str);
    }
    return false;
}

/* set_video_info: 解析 nfo 并写出 web_nfo（全部异步） */
async function set_video_info(params){
    const {
        folderPath,
        frame_width, frame_height,
        total_duration, nfoPath, web_nfo, video_list, webposts, extrafanart_list
    } = params;

    const xml = await parseNFO(nfoPath); // parseNFO 在 worker 内实现（异步读文件后解析）

    let has_duration = false;
    let has_resolution = false;
    let has_videolist = false;
    let has_fanart = false;
    let has_extrafanart = false;

    const movies = xml.movie || {};
    for (let key in movies){
        if(key === 'duration'){
            has_duration = true;
            movies[key] = total_duration;
        }
        if(key === 'resolution'){
            has_resolution = true;
            movies[key] = `${frame_width}*${frame_height}`;
        }
        if(key === 'videolist'){
            has_videolist = true;
            movies[key] = video_list.join('|');
        }
        if(key === 'webfanart'){
            has_fanart = true;
            movies[key] = webposts.join('|');
        }
        if(key === 'webextrafanart'){
            has_extrafanart = true;
            movies[key] = extrafanart_list.join('|');
        }
    }

    if(!has_duration) movies['duration'] = total_duration;
    if(!has_resolution) movies['resolution'] = `${frame_width}*${frame_height}`;
    if(!has_videolist) movies['videolist'] = video_list.join('|');
    if(!has_fanart) movies['webfanart'] = webposts.join('|');
    if(!has_extrafanart) movies['webextrafanart'] = extrafanart_list.join('|');

    const builder = new XMLBuilder({ format: true, ignoreAttributes: false });
    const newXml = builder.build(xml);

    // 异步写入 web_nfo（确保目录存在）
    await fs.mkdir(path.dirname(web_nfo), { recursive: true }).catch(()=>null);
    await fs.writeFile(web_nfo, newXml, 'utf8');
}





