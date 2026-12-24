import sqlite3 from "sqlite3";
import {open} from 'sqlite'
import fs from 'fs';
import fsPromise from 'fs/promises';
import {XMLParser, XMLBuilder } from "fast-xml-parser";
import path from "path";
import {databaseService} from "./database.js";
import klaw from "klaw";
import axios from 'axios'
import https from 'https';
import {
    getDriveBySerial,
    getHash, getLinkType,
    getVideoInfo,
    getVolumeSerial,
    isVideo,
    parseEd2k, parseMagnet, parseLink,
    walkDir
} from "../common/Tools.js";
import {recordTxtPath, getActors, writeActors, fileTreeJsonFile, gfriendsFolder, writeJSON, convertTagsToGenre} from "./utils/common.js";
import {getDmmCoverUrl, getExtraFanart} from "./spider_jav.js";

const movie_table_name = 'movies';
const comKeys = [
    'z-DMM(骑)', 'z-DMM(步)', 'y-Minnano', 'x-溜池ゴロー', 'x-WANZ', 'x-KMP', 'x-DAS', 'x-BeFree','w-えむっ娘ラボ','w-OPPAI',
'5-Ebody','4-Kawaii','2-Nanairo',
'9-AVDBS','8-Ideapocket','8-Honnaka','8-Bambi','7-Madonna','6-Tpowers','6-Mines','5-痴女天堂','5-Premium',
    'v-Prestige','v-Fitch','v-Attackers','7-Moodyz','9-Javrave','9-Eightman','8-Warashi','7-未満','7-S1','6-Capsule',
];
export async function clearTable(){
    const db = await databaseService.connect();
    await db.run(`DELETE FROM ${movie_table_name}`);

    // 检查是否存在 sqlite_sequence
    const hasSeq = await db.get(`
    SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'
  `);

    // 如果存在，再重置自增主键
    if (hasSeq) {
        await db.run(`DELETE FROM sqlite_sequence WHERE name=?`, [movie_table_name]);
    }

    return true;
}

const minSize = 104857600;

/**
 *
 * @param lineSet AAAABBBB://
 * @param path2 G://
 */
function checkIsSameFolder(lineSet, path2) {
    if(path2){

        let arr2 = path2.split(':');

        let driver2 = getVolumeSerial(arr2[0]);
        let str = driver2 + ':' +arr2[1];

        return lineSet.has(str);

    }
    return false;
}

function loadFileToSet(filePath){
    let lineSet;
    if(fs.existsSync(filePath)){
        const lines = fs.readFileSync(filePath,'utf8');
        lineSet = lines.split(/\r?\n/);
        return new Set(lineSet);
    }
    return new Set();
}

let scanList = [];
export function getScanList(){
    return scanList;
}
export async function scanFolder(selectFolder){
    // let driver = selectFolder.split(':');
    // let serialNumber = getVolumeSerial(driver[0]) || '';
    _scannedCount = 0;
    _dbCount = 0;
    scanList = [];
    const lineSet = loadFileToSet(recordTxtPath);
    return await walkDir(selectFolder,{
        exts:['.nfo'],
        onHandle: async (item)=> {
            let nfoPath = item.path;
            if((nfoPath.indexOf('-cd') === -1 || nfoPath.indexOf('-cd1') !== -1) && (nfoPath.indexOf('-web') === -1)){
                const dirpath = path.dirname(nfoPath);
                if(checkIsSameFolder(lineSet, dirpath)){
                    return;
                }
                const no = path.basename(nfoPath, path.extname(nfoPath));
                const files = fs.readdirSync(dirpath);

                let video_list = [];

                let video_total_size = 0
                let frame_width = 0
                let frame_height = 0
                let total_duration = 0

                for (const file of files){
                    if(isVideo(file)){
                        const file_path = path.join(dirpath, file);
                        const videoInfo = await getVideoInfo(file_path);
                        const width = videoInfo.width;
                        const height = videoInfo.height;
                        const video_size = videoInfo.size;
                        const duration = videoInfo.duration;
                        total_duration += duration;

                        const max_frame = Math.max(width, height);

                        if(max_frame > frame_width || max_frame > frame_height){
                            frame_width = width;
                            frame_height = height;
                        }

                        video_list.push(file_path);
                        // let video_size =
                    }
                }

                const web_nfo = nfoPath.replace('-cd1','').replace('.nfo','-web.nfo');

                let pre = nfoPath.replace(/\.nfo$/i,'');
                const fanart = pre + '-fanart.jpg';
                const poster = pre + '-poster.jpg';
                const thumb = pre + '-thumb.jpg';


                let extrafanart_list = [];
                let extra_folder = path.join(dirpath, 'extrafanart');

                if(fs.existsSync(extra_folder)){
                    const imgs = fs.readdirSync(extra_folder);
                    for(let img of imgs){
                        extrafanart_list.push(path.join(extra_folder, img));
                    }
                }

                const webposts = [fanart, poster, thumb];

                await set_video_info({
                    frame_width, frame_height,
                    total_duration, nfoPath, web_nfo, video_list, webposts, extrafanart_list
                });
                scanList.push(web_nfo);
                _scannedCount++;
            }
        }
    });
}

let _scannedCount = 0;
export function getScannedCount(){
    return _scannedCount;
}

async function set_video_info(params){
    const {
        frame_width, frame_height,
            total_duration, nfoPath, web_nfo, video_list,webposts,extrafanart_list
    } = params;

    const xml = await parseNFO(nfoPath);

    let has_duration = false;
    let has_resolution = false;
    let has_videolist = false;
    let has_fanart = false;
    let has_extrafanart = false;

    let res = frame_width + '*' + frame_height;

    const movies = xml.movie;
    for (let key in movies){
        if(key === 'duration'){
            has_duration = true;
            movies[key] = total_duration;
        }
        if(key === 'resolution'){
            has_resolution = true;
            movies[key] = res;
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
    if(!has_resolution) movies['resolution'] = res;
    if(!has_videolist) movies['videolist'] = video_list.join('|');
    if(!has_fanart) movies['webfanart'] = webposts.join('|');
    if(!has_extrafanart) movies['webextrafanart'] = extrafanart_list.join('|');

    const builder = new XMLBuilder({
        format: true,
        ignoreAttributes: false
    });

    const newXml = builder.build(xml);

    fs.writeFileSync(web_nfo,newXml,'utf-8');
}

/**
 * 解析 NFO 文件支持层级结构
 * @param {string} filePath NFO 文件路径
 * @returns {Promise<Object|Array>} 解析后的 JSON 对象
 */
export async function parseNFO(filePath) {
    const xml = await fsPromise.readFile(filePath, 'utf8');

    const parser = new XMLParser({ignoreAttributes: false});
    return parser.parse(xml);
}
let _dbCount = 0;
export function get_dbCount(){
    return _dbCount;
}

let _actorMap;
//读取所有nfo文件,将数据插入数据表
export async function insertNFOToDB(webNfoList){
    _dbCount = 0;
    const db = await createTable();
    _actorMap = getActors() || {};
    await db.exec('BEGIN');

    try {
        for(const nfoPath of webNfoList){
            _dbCount++;
            await insertNFOToTable(nfoPath);
        }
        await db.exec("COMMIT");
    } catch (err) {
        await db.exec("ROLLBACK");
        throw err;   // 继续抛，保证外层知道
    }

    let newArr = webNfoList.map((item)=>{
        const nfoDir = path.dirname(item);
        const _arr = nfoDir.split(':');
        const serial = getVolumeSerial(_arr[0]);
        return serial + ':' + _arr[1]
    });

    writeActors(_actorMap);
    //await fsPromise.writeFile(recordTxtPath, newArr.join('\n')+'\n', { flag: 'a',encoding:'utf8' });
}

export async function clearRecordTxt(){
    await fsPromise.writeFile(recordTxtPath, '', { flag: 'w',encoding:'utf8' });
}

async function findTags(nfoPath){
    const obj = await parseNFO(nfoPath);
    return obj.movie.tag;
}

async function loadLargeJson(){
    return new Promise((resolve, reject) => {
        fs.readFile(fileTreeJsonFile, 'utf8', (err, content) => {
            if (err) {
                reject(err);
                return;
            }

            try {
                // 使用setTimeout避免阻塞事件循环
                setTimeout(() => {
                    try {
                        const fileTree = JSON.parse(content);
                        // const keyValue = Object.entries(fileTree.Content);
                        // console.log(keys);
                        resolve(fileTree.Content);
                    } catch (parseError) {
                        reject(parseError);
                    }
                }, 0);
            } catch (error) {
                reject(error);
            }
        });
    });
}

const gfriendsUrl1 = 'https://cdn.jsdelivr.net/gh/xinxin8816/gfriends/';
const gfriendsUrl2 = 'https://raw.githubusercontent.com/gfriends/gfriends/master/';

async function downloadImage(url, savePath, retries = 3, delay = 1000) {
    try {
        // 确保目录存在
        const dir = path.dirname(savePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
            console.log('📁 创建目录:', dir);
        }
        savePath = savePath.split('?')[0];
        // 确定下载URL（根据重试次数选择不同的镜像）
        const baseUrl = retries < 2 ? gfriendsUrl2 : gfriendsUrl1;
        let downUrl = `${baseUrl}${url}`.split("?")[0]; // 移除可能的查询参数

        console.log('📥 下载:', downUrl);

        const response = await axios({
            url: downUrl, // 修复：这里应该是 'url' 而不是 'downUrl'
            method: 'GET',
            responseType: 'stream',
            timeout: 20000, // 20 秒超时
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'image/*'
            }
        });

        // 检查响应状态
        if (response.status !== 200) {
            throw new Error(`HTTP ${response.status}`);
        }

        return new Promise((resolve, reject) => {
            const writer = fs.createWriteStream(savePath);

            response.data.pipe(writer);

            let error = null;

            writer.on('error', (err) => {
                error = err;
                writer.close();
                reject(err);
            });

            writer.on('finish', () => {
                writer.close();
                if (!error) {
                    console.log('✅ 下载成功:', savePath);
                    resolve(true);
                }
            });

            // 添加超时处理
            const timeout = setTimeout(() => {
                writer.destroy();
                reject(new Error('写入文件超时'));
            }, 30000);

            writer.on('close', () => {
                clearTimeout(timeout);
            });
        });

    } catch (error) {
        console.warn(`❌ 下载失败 (剩余重试: ${retries}): ${error.message}`);

        if (retries > 0) {
            console.log(`🔁 ${delay}ms 后重试...`);

            // 指数退避延迟
            const nextDelay = delay * 1.5;
            await new Promise(res => setTimeout(res, delay));

            return downloadImage(url, savePath, retries - 1, nextDelay);
        } else {
            console.error("🚨 已达到最大重试次数，下载失败！");

            // 删除可能已创建的空文件或损坏文件
            try {
                if (fs.existsSync(savePath)) {
                    fs.unlinkSync(savePath);
                    console.log('🗑️ 已删除损坏文件:', savePath);
                }
            } catch (cleanupError) {
                console.warn('清理文件失败:', cleanupError.message);
            }

            throw error;
        }
    }
}

let _isDownloading = false;
export async function checkActorAndDownloadImage() {
    if(_isDownloading){
        return;
    }
    _isDownloading = true;
    const actorMap = getActors();
    if(actorMap){
        let downList = [];
        try {
            const fileTree = await loadLargeJson();

            function getImageName(name){

                for(const key of comKeys){
                    // console.log(key)
                    if(fileTree[key] && fileTree[key][`${name}.jpg`]){
                        return `Content/${key}/${fileTree[key][`${name}.jpg`]}`;
                    }
                }

                for(const [key, value] of Object.entries(fileTree)){
                    // console.log(value)
                    if(comKeys.indexOf(key) === -1 && value[`${name}.jpg`]){
                       return `Content/${key}/${value[`${name}.jpg`]}`;
                    }
                }



                return null;
            }


            for (const [key, value] of Object.entries(actorMap)) {
                if(!value || !value.head){
                    // downList.push({name: key, value});
                    let path = getImageName(key);
                    if(path){
                        downList.push({key, path})
                    }else{
                        const arrNames = key.split(/\s+/);
                        path = getImageName(arrNames[0]);
                        if(path){
                            downList.push({key, path})
                        }else{
                            path = getImageName(arrNames[arrNames.length - 1]);
                            if(path){
                                downList.push({key, path})
                            }
                        }
                    }
                    // path = path.replace('AI-Fix-', '');

                }
            }

            for (const item of downList) {
                let result = await downloadImage(`${item.path}`,`${gfriendsFolder}/${item.path}`);
                if(result && actorMap[item.key]){
                    actorMap[item.key]['head'] = item.path;
                    writeActors(actorMap);
                }
            }
            _isDownloading = false;
        }catch (error){
            console.error(`图片下载失败,${error}`);
            _isDownloading = false;
        }


    }
}

async function insertNFOToTable(nfoPath){
    const obj = await parseNFO(nfoPath);

    const movie = obj.movie;
    const plot = movie.plot || "";
    const outline = movie.outline || "";
    const originalplot = movie.originalplot || '';
    const tagline = movie.tagline || '';
    const premiered = movie.premiered || '';
    const releasedate = movie.releasedate || "";
    const release = movie.release || "";
    const num = movie.num || '';
    const title = movie.title || '';
    const originaltitle = movie.originaltitle || '';
    const sorttitle = movie.sorttitle || '';
    const mpaa = movie.mpaa || '';
    const customrating = movie.customrating || '';
    const countrycode = movie.countrycode || '';

    const vol = nfoPath.split(':')[0];
    const serialnumber = getVolumeSerial(vol);

    let actor = "";

    if(movie.actor){
        if(Array.isArray(movie.actor)){
            let arr = [];
            movie.actor.forEach(at=>{
                const name = at.name;
                if(name && !_actorMap[name]){
                    _actorMap[name] = {};
                }
                arr.push(name);
            });
            actor = arr.join(',');
        }else{
            actor = movie.actor.name || "";
            if(actor && !_actorMap[actor]){
                _actorMap[actor] = {};
            }
        }
    }

    const rating = movie.rating || 0;

    const criticrating = movie.criticrating || "";

    const year = ~~movie.year || 2000;
    const runtime = movie.runtime || 0;

    const series = movie.series || "";
    const studio = movie.studio || "";
    const maker = movie.maker || "";
    const publisher = movie.publisher || "";

    const label = movie.label || "";
    const tags = Array.isArray(movie.tag) ? movie.tag.join(",") : (movie.tag ? String(movie.tag) : "");

    const genre = Array.isArray(movie.genre) ? movie.genre.join(",") : (movie.genre ? String(movie.genre) : "");

    const duration = ~~movie.duration || 0;
    const resolution = movie.resolution || "";
    const videolist = movie.videolist || "";
    const webfanart = movie.webfanart || "";
    const webextrafanart = movie.webextrafanart || "";

    const director = movie.director || "";

    const db = await databaseService.connect();
    const fileSize = 0;
    const fileHash = getHash(videolist+serialnumber);
    const vtype = 'local'
    await db.run(`INSERT INTO ${movie_table_name} 
    (
     plot, outline,originalplot,tagline,premiered,releasedate,release_,
     num,title,originaltitle,sorttitle,mpaa,customrating,countrycode,actor,
     director,rating,criticrating,year,runtime,series,studio,maker,publisher,label,
     tags,genre,duration,resolution,videolist,webfanart,serialnumber,webextrafanart,file_size,file_hash,vtype
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,?,?,?,?,?,?) ON CONFLICT(file_hash, file_size) DO NOTHING`,
        [
            plot,outline,originalplot,tagline,premiered,releasedate,release,
            num,title,originaltitle,sorttitle,mpaa,customrating,countrycode,actor,
            director,rating,criticrating,year,runtime,series,studio,maker,publisher,label,
            tags,genre,duration,resolution,videolist,webfanart,serialnumber,webextrafanart,fileSize,fileHash,vtype
        ]);
}

export async function insertLTX(ltxPath, onProgress, signal) {
    _actorMap = getActors() || {};
    const content = fs.readFileSync(ltxPath, 'utf8');
    let arr;

    try {
        arr = JSON.parse(content);
    } catch (e) {
        return { success: false, error: "数据格式错误！" };
    }

    if (!Array.isArray(arr)) {
        return { success: false, error: "数据格式错误：文件内容必须是 JSON 数组！" };
    }

    const db = await createTable();
    await db.exec('BEGIN');

    const total = arr.length;
    let inserted = 0;
    let skipped = 0;

    onProgress?.({ total, current: 0, insert: 0, skipped: 0 });

    try {
        const stmt = await getLtxSTMT(db);
        try {
            for (let i = 0; i < total; i++) {
                // 👇 每条处理前检查是否已被取消
                if (signal?.aborted) {
                    const cancelErr = new Error('导入已手动取消');
                    cancelErr.isCancelled = true;
                    throw cancelErr;
                }

                const ltx = arr[i];
                const res = await insertLTXToTable(stmt, ltx);

                // 👇 处理完当前条目后再次检查（防止刚才正好在等 DMM 网络请求时点了取消）
                if (signal?.aborted) {
                    const cancelErr = new Error('导入已手动取消');
                    cancelErr.isCancelled = true;
                    throw cancelErr;
                }

                if (res.changes > 0) {
                    inserted++;
                } else {
                    skipped++;
                }

                // 每处理 4 条或最后一条时汇报一次进度
                if ((i + 1) % 4 === 0 || i + 1 === total) {
                    onProgress?.({
                        total,
                        current: i + 1,
                        insert: inserted,
                        skipped
                    });
                    await new Promise((resolve) => setImmediate(resolve));
                }
            }
            await db.exec("COMMIT");
        } finally {
            await stmt.finalize();
        }

        writeActors(_actorMap);
        writeJSON(arr, ltxPath);
        return { success: true, insert: inserted, skipped: skipped };
    } catch (err) {
        try {
            await db.exec("ROLLBACK");
        } catch {}

        if (err?.isCancelled || signal?.aborted) {
            return { success: false, cancelled: true, error: '导入已手动取消' };
        }
        return { success: false, error: err?.message || String(err) };
    }
}

export async function updateWebFanart(obj){
    const updateCols = [];
    const vs = [];
    if(obj.webfanart){
        updateCols.push('webfanart = ?');
        vs.push(obj.webfanart);
    }
    if(obj.webextrafanart){
        const extraStr = Array.isArray(obj.webextrafanart)
            ? obj.webextrafanart.join('|')
            : (obj.webextrafanart || '');
        updateCols.push('webextrafanart = ?');
        vs.push(extraStr);
    }
    if(updateCols.length > 0){
        const setStr = updateCols.join(',');
        vs.push(obj.movieId);
        const sql = `UPDATE movies SET ${setStr} WHERE id = ?;`;

        const db = await createTable();
        return await db.run(sql, vs);
    }

    return null;
}

async function insertLTXToTable(stmt, movie){
    const plot = movie.title_zh || "";
    const outline = movie.outline || "";
    const originalplot = movie.title || '';
    const tagline = movie.date ? ('发行日期 ' + movie.date) : '';
    const premiered = movie.date || '';
    const releasedate = movie.date || "";
    const release = movie.date || "";
    const num = movie.code || '';
    const title = movie.title_zh || '';
    const originaltitle = movie.title || '';
    const sorttitle = movie.title || '';
    const mpaa = movie.mpaa || 'JP-18+';
    const customrating = movie.customrating || 'JP-18+';
    const countrycode = movie.countrycode || 'JP';
    const javdb_url = movie.url || '';
    const extraField = movie.extra_field || "";
    const no_watermark_fanart = movie.no_watermark_fanart || "";

    // const vol = nfoPath.split(':')[0];
    // const serialnumber = getVolumeSerial(vol);

    let actor = "";

    if(movie.actors){
        if(Array.isArray(movie.actors)){
            let arr = [];
            movie.actors.forEach(name=>{
                if(name && !_actorMap[name]){
                    _actorMap[name] = {};
                }
                arr.push(name);
            });
            actor = arr.join(',');
        }else{
            actor = movie.actors || "";
            if(actor && !_actorMap[actor]){
                _actorMap[actor] = {};
            }
        }
    }

    const rating = movie.rawScore || 0;

    const criticrating = movie.score ? (movie.score * 10) : "";

    let year = 2000;
    if(movie.date){
        year = ~~movie.date.split('-')[0];
    }
    const runtime =  0;

    const series = movie.series || "";
    const studio = movie.studio || "";
    const maker = movie.maker || "";
    const publisher = movie.maker || "";

    const label = movie.maker || "";
    const genreList = Array.isArray(movie.genres) ? movie.genres : (movie.genres ? [movie.genres] : []);
    const tags = genreList.join(",");

    const genre = genreList.join(",");

    let link = '';
    const duration = 0;
    const resolution = "";
    const videolist = link = movie.link || "";
    let webfanart = movie.cover || "";
    let webextrafanart = movie.shot || "";
    const linkType = movie.linkType || "";
    const serialnumber = '';
    const director = movie.director || "";

    let needUpdateFanart = false;

    //todo 放开注释
    // if(!webfanart){
    //     webfanart = await getDmmCoverUrl(num);
    //     if(webfanart){
    //         movie.cover = webfanart;
    //     }
    // }

    //todo 放开注释
    // if(!webextrafanart || webextrafanart.includes("pixhost")){
    //     let extra = await getExtraFanart(num);
    //     console.log("获取封面：", num, extra);
    //     if(extra){
    //         if(Array.isArray(extra)){
    //             extra = extra.join('|')
    //         }
    //         movie.shot = extra;
    //         webextrafanart = extra;
    //         needUpdateFanart = true;
    //     }else{
    //         movie.shot = '';
    //     }
    // }

    // if(webextrafanart && webextrafanart.indexOf('demosaic') === -1){
    //     // console.log(webextrafanart)
    // }

    // const db = await createTable();

    let fileSize = movie.size || 0;
    let fileHash = '';
    let obj = null;
    if(linkType === 'ed2k'){
        obj = parseEd2k(link);
        if (obj) {
            fileSize = obj.fileSize;
            fileHash = obj.hash;
        } else {
            fileHash = getHash(link);
        }
    }else if(linkType === 'magnet'){
        obj = parseMagnet(link);
        fileHash = obj ? obj.hash : getHash(link);
    }else{
        fileHash = getHash(link);
    }

    const vtype = 'ltx';
    let resources = '';
    if(movie.resources){
        resources = JSON.stringify(movie.resources);
    }
    const subtitle_url = movie.subtitle || '';

    fileHash = (fileHash || '').toUpperCase();

    return await stmt.run(
        plot,outline,originalplot,tagline,premiered,releasedate,release,
        num,title,originaltitle,sorttitle,mpaa,customrating,countrycode,actor,
        director,rating,criticrating,year,runtime,series,studio,maker,publisher,label,
        tags,genre,duration,resolution,videolist,webfanart,serialnumber,webextrafanart,
        fileSize,fileHash,vtype,resources,subtitle_url,javdb_url,extraField,no_watermark_fanart
    );

}

export async function insertToDownload(list, type){
// const db = await databaseService.connect();
//     console.log(list)
    const db = await createDownloadListTable();
    await db.exec('BEGIN');

    try {
        for(const res of list){
            const delRes = await db.run(
                `DELETE FROM download_list WHERE movie_id = ? AND link = ? AND type = ?`,
                [res.movie_id, res.link, type]
            );
            let status = '';
            // console.log(res.num)
            if(delRes.changes === 0){
                await db.run(
                    `INSERT INTO download_list (movie_id, link, title, file_size, type, num) VALUES (?, ?, ?, ?, ?, ?)`,
                    [res.movie_id, res.link, res.title, res.file_size, type, res.num]
                );
                status = 'inserted'
            }else{
                status = 'deleted'
            }
            res.status = status;
        }
        await db.exec("COMMIT");
        return {success:true, data: list};
    } catch (err) {
        await db.exec("ROLLBACK");
        return {success: false,error:err}
    }
}

export async function getDownloads(){
    const db = await createDownloadListTable();
    return await db.all(`SELECT * FROM download_list`);
}

export async function getAllMovies(){
    const db = await createTable();
    const list = await db.all('SELECT * FROM movies');

    const newList = [];
    for (const movie of list){
        const item = {};
        item.code = movie.num;
        item.title_zh = movie.title || "";
        item.title = movie.originaltitle || "";
        item.actors = [];
        if(movie.actor){
            item.actors = movie.actor.split(',');
        }
        item.date = movie.releasedate || "";
        item.maker = movie.maker || "";
        item.cover = movie.webfanart || "";
        item.no_watermark_fanart = movie.no_watermark_fanart || "";
        item.javdb_url = movie.javdb_url || "";
        item.score = (movie.criticrating || 10) / 10;
        item.rawScore = movie.rating || 1;
        item.shot = movie.webextrafanart || "";
        item.director = movie.director || "";
        item.genres = [];
        if(movie.genre){
            item.genres = movie.genre.split(',');
        }
        item.subtitle = movie.subtitle_url || '';
        item.link = movie.videolist || '';
        if(movie.vtype !== 'local'){
            item.linkType = getLinkType(movie.videolist) || '';
        }
        item.resources = [];
        if(movie.resources){
            try {
                item.resources = JSON.parse(movie.resources);
            }catch (err){}
        }
        item.size = movie.file_size || 0;
        item.extra_field = movie.extra_field || "";
        newList.push(item);
    }

    return newList;
}


async function getLtxSTMT(db){

    return await db.prepare(`INSERT INTO ${movie_table_name}
    (
     plot, outline,originalplot,tagline,premiered,releasedate,release_,
     num,title,originaltitle,sorttitle,mpaa,customrating,countrycode,actor,
     director,rating,criticrating,year,runtime,series,studio,maker,publisher,label,
     tags,genre,duration,resolution,videolist,webfanart,serialnumber,webextrafanart,
     file_size,file_hash,vtype,resources,subtitle_url,javdb_url,
     extra_field,no_watermark_fanart
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
               ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,?,?,?,?,?,?,?,?,?,?,?)
                             ON CONFLICT(file_hash, file_size) DO NOTHING`);
}

export async function createTable(){
    const db = await databaseService.connect();
    //字段名对应nfo文件
    await db.exec(`
    create table if not exists ${movie_table_name} (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        num TEXT,
        title TEXT,
        plot TEXT,
        outline TEXT,
        originalplot TEXT,
        tagline TEXT,
        premiered TEXT,
        releasedate TEXT,
        release_ TEXT,
        originaltitle TEXT,
        sorttitle TEXT,
        mpaa TEXT,
        customrating TEXT,
        countrycode TEXT,
        actor TEXT,
        director TEXT,
        rating TEXT,
        criticrating TEXT,
        year INTEGER,
        runtime INTEGER,
        series TEXT,
        studio TEXT,
        maker TEXT,
        publisher TEXT,
        label TEXT,
        tags TEXT,
        genre TEXT,
        duration INTEGER,
        resolution TEXT,
        videolist TEXT,
        webfanart TEXT,
        serialnumber TEXT,
        webextrafanart TEXT,
        no_watermark_fanart TEXT,
        local_fanart TEXT,
        local_extrafanart TEXT,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        vtype TEXT,
        resources TEXT,
        subtitle_url TEXT,
        file_size INTEGER,
        file_hash TEXT,
        javdb_url TEXT,
        extra_field TEXT,
        UNIQUE(file_hash, file_size)
    );
    CREATE INDEX IF NOT EXISTS idx_movies_num ON ${movie_table_name}(num);
    CREATE INDEX IF NOT EXISTS idx_movies_releasedate ON ${movie_table_name}(releasedate);
    CREATE INDEX IF NOT EXISTS idx_movies_rating ON ${movie_table_name}(rating);
    CREATE INDEX IF NOT EXISTS idx_movies_file_size ON ${movie_table_name}(file_size);
    CREATE INDEX IF NOT EXISTS idx_movies_publisher ON ${movie_table_name}(publisher);
    CREATE INDEX IF NOT EXISTS idx_movies_maker ON ${movie_table_name}(maker);
    CREATE INDEX IF NOT EXISTS idx_movies_director ON ${movie_table_name}(director);
    CREATE INDEX IF NOT EXISTS idx_movies_year ON ${movie_table_name}(year);
    CREATE INDEX IF NOT EXISTS idx_movies_vtype ON ${movie_table_name}(vtype);
`);

    return db;
}

export async function createDownloadListTable() {
    const db = await databaseService.connect();
    await db.exec(`
        CREATE TABLE IF NOT EXISTS download_list (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         movie_id INTEGER,
         num TEXT,
         link TEXT,
         title TEXT,
         file_size INTEGER,
         type TEXT,
         created_at TEXT DEFAULT (datetime('now', 'localtime')),
         UNIQUE(movie_id, link, type)                   
            );
        CREATE INDEX IF NOT EXISTS idx_download_list_movie_type ON download_list(movie_id, type);
    `);

    return db;
}

/**
 * 检查给定链接和番号是否已存在于 movies 表中（链接查 videolist/resources，番号查 num）
 * @param {string[]} links
 * @param {string[]} codes
 */
export async function checkLinksInDB(links = [], codes = []) {
    const db = await createTable();
    const rows = await db.all(
        `SELECT num, vtype, videolist, resources FROM ${movie_table_name}
         WHERE (num IS NOT NULL AND num != '')
            OR (videolist IS NOT NULL AND videolist != '')
            OR (resources IS NOT NULL AND resources != '')`
    );

    const existingRawLinks = new Set();
    const existingHashes = new Set();
    const existingCodes = new Set();

    const addExistingLink = (raw) => {
        if (!raw || typeof raw !== 'string') return;
        const trimmed = raw.trim();
        if (!trimmed) return;
        existingRawLinks.add(trimmed.toLowerCase());
        const parsed = parseLink(trimmed);
        if (parsed?.hash) {
            existingHashes.add(parsed.hash.toUpperCase());
        }
    };

    for (const row of rows) {
        if (row.num && row.vtype !== 'local') {
            existingCodes.add(String(row.num).trim().toUpperCase());
        }
        if (row.videolist) {
            const rawV = String(row.videolist).trim();
            if (/^ed2k:\/\//i.test(rawV)) {
                for (const part of rawV.split(/[\r\n]+/)) {
                    addExistingLink(part);
                }
            } else {
                for (const part of rawV.split(/[|\r\n]+/)) {
                    addExistingLink(part);
                }
            }
        }
        if (row.resources) {
            try {
                const arr = typeof row.resources === 'string'
                    ? JSON.parse(row.resources)
                    : row.resources;
                if (Array.isArray(arr)) {
                    for (const item of arr) {
                        if (typeof item === 'string') {
                            addExistingLink(item);
                        } else if (item && typeof item === 'object') {
                            addExistingLink(item.link || item.url || '');
                        }
                    }
                }
            } catch {}
        }
    }

    let existingCount = 0;
    const codeArr = Array.isArray(codes) ? codes : [];
    const results = (Array.isArray(links) ? links : []).map((rawLink, idx) => {
        const link = String(rawLink || '').trim();
        const norm = link.toLowerCase();
        const parsedHash = parseLink(link)?.hash?.toUpperCase() || '';
        const linkExists = Boolean(
            (norm && existingRawLinks.has(norm)) ||
            (parsedHash && existingHashes.has(parsedHash))
        );
        const code = String(codeArr[idx] || '').trim().toUpperCase();
        const codeExists = Boolean(code && code !== '未知番号' && existingCodes.has(code));
        const exists = Boolean(linkExists || codeExists);
        if (exists) existingCount++;
        return { link, code, linkExists, codeExists, exists };
    });

    return { results, existingCount };
}

/**
 * 手动添加单条视频到 movies 表
 * @param {object} movie
 */
export async function addMovieToDB(movie = {}) {
    const num = String(movie.num || '').trim();
    const title = String(movie.title || '').trim();
    const videolistRaw = String(movie.videolist || '').trim();

    if (!num) return { success: false, error: '番号不能为空！' };
    if (!title) return { success: false, error: '标题不能为空！' };
    if (!videolistRaw) return { success: false, error: '下载地址不能为空！' };

    const links = videolistRaw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    const primaryLink = links[0] || '';
    if (!primaryLink) return { success: false, error: '下载地址不能为空！' };

    const db = await createTable();
    const actorMap = getActors() || {};

    const releasedate = String(movie.releasedate || '').trim();
    const yearMatch = releasedate.match(/^(\d{4})/);
    const year = yearMatch ? Number(yearMatch[1]) : 2000;

    const actorList = String(movie.actor || '')
        .split(/[,，]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    for (const name of actorList) {
        if (!actorMap[name]) {
            actorMap[name] = {};
        }
    }
    const actor = actorList.join(',');

    const director = String(movie.director || '').trim();
    const publisher = String(movie.publisher || '').trim();
    const maker = String(movie.maker || publisher || '').trim();
    const tags = String(movie.tags || '')
        .split(/[,，]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(',');
    const genre = String(movie.genre || '').trim() || convertTagsToGenre(tags);

    const subtitle_url = String(movie.subtitle_url || '').trim();
    const javdb_url = String(movie.javdb_url || '').trim();
    const webfanart = String(movie.cover || movie.webfanart || '').trim();
    const webextrafanart = String(movie.webextrafanart || '')
        .split(/[\r\n|]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join('|');

    const parsedPrimary = parseLink(primaryLink);
    const fileSize = parsedPrimary?.fileSize || Number(movie.file_size) || 0;
    const fileHash = (parsedPrimary?.hash || getHash(primaryLink)).toUpperCase();

    const resources = links.length > 1
        ? JSON.stringify(
            links.map((lnk) => {
                const p = parseLink(lnk);
                return {
                    link: lnk,
                    type: getLinkType(lnk) || '',
                    size: p?.fileSize || 0,
                    added_at: Date.now(),
                };
            })
        )
        : '';

    const stmt = await getLtxSTMT(db);
    try {
        const res = await stmt.run(
            title, // plot
            '', // outline
            title, // originalplot
            releasedate ? `发行日期 ${releasedate}` : '', // tagline
            releasedate, // premiered
            releasedate, // releasedate
            releasedate, // release_
            num,
            title,
            title, // originaltitle
            title, // sorttitle
            'JP-18+', // mpaa
            'JP-18+', // customrating
            'JP', // countrycode
            actor,
            director,
            movie.rating || 0,
            movie.rating ? movie.rating * 10 : '',
            year,
            movie.runtime || 0,
            String(movie.series || '').trim(),
            '', // studio
            maker,
            publisher,
            maker, // label
            tags,
            genre,
            0, // duration
            '', // resolution
            primaryLink, // videolist
            webfanart,
            '', // serialnumber
            webextrafanart,
            fileSize,
            fileHash,
            'ltx', // vtype
            resources,
            subtitle_url,
            javdb_url,
            '', // extra_field
            '' // no_watermark_fanart
        );

        if (res.changes === 0) {
            return { success: false, error: '该视频或下载地址已存在于数据库中！' };
        }

        if (actorList.length > 0) {
            writeActors(actorMap);
        }

        return { success: true, id: res.lastID };
    } finally {
        await stmt.finalize();
    }
}

/**
 * 按番号查询非本地（vtype != 'local'）影片记录，用于修改视频界面回填
 * @param {string} code
 */
export async function findNonLocalMovieByCode(code) {
    const cleanCode = String(code || '').trim();
    if (!cleanCode) return null;

    const db = await createTable();
    const row = await db.get(
        `SELECT * FROM ${movie_table_name}
         WHERE UPPER(TRIM(num)) = UPPER(?)
           AND IFNULL(vtype, '') != 'local'
         ORDER BY id DESC
         LIMIT 1`,
        [cleanCode]
    );

    if (!row) return null;

    const linkList = [];
    const seen = new Set();
    const pushLink = (lnk) => {
        const s = String(lnk || '').trim();
        if (!s || seen.has(s)) return;
        seen.add(s);
        linkList.push(s);
    };

    if (row.videolist) {
        for (const part of String(row.videolist).split(/\r?\n/)) {
            pushLink(part);
        }
    }

    if (row.resources) {
        try {
            const arr = typeof row.resources === 'string'
                ? JSON.parse(row.resources)
                : row.resources;
            if (Array.isArray(arr)) {
                for (const item of arr) {
                    if (typeof item === 'string') {
                        pushLink(item);
                    } else if (item && typeof item === 'object') {
                        pushLink(item.link || item.url || '');
                    }
                }
            }
        } catch {}
    }

    return {
        ...row,
        cover: row.webfanart || '',
        videolist: linkList.join('\n'),
    };
}

/**
 * 更新单条非本地影片记录
 * @param {object} movie
 */
export async function updateMovieInDB(movie = {}) {
    const id = Number(movie.id);
    const num = String(movie.num || '').trim();
    const title = String(movie.title || '').trim();
    const videolistRaw = String(movie.videolist || '').trim();

    if (!id) return { success: false, error: '请先查找并加载要修改的视频！' };
    if (!num) return { success: false, error: '番号不能为空！' };
    if (!title) return { success: false, error: '标题不能为空！' };
    if (!videolistRaw) return { success: false, error: '下载地址不能为空！' };

    const links = videolistRaw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    const primaryLink = links[0] || '';
    if (!primaryLink) return { success: false, error: '下载地址不能为空！' };

    const db = await createTable();
    const actorMap = getActors() || {};

    const releasedate = String(movie.releasedate || '').trim();
    const yearMatch = releasedate.match(/^(\d{4})/);
    const year = yearMatch ? Number(yearMatch[1]) : 2000;

    const actorList = String(movie.actor || '')
        .split(/[,，]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    for (const name of actorList) {
        if (!actorMap[name]) {
            actorMap[name] = {};
        }
    }
    const actor = actorList.join(',');

    const director = String(movie.director || '').trim();
    const publisher = String(movie.publisher || '').trim();
    const maker = String(movie.maker || publisher || '').trim();
    const tags = String(movie.tags || '')
        .split(/[,，]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(',');
    const genre = convertTagsToGenre(tags) || String(movie.genre || '').trim();

    const subtitle_url = String(movie.subtitle_url || '').trim();
    const javdb_url = String(movie.javdb_url || '').trim();
    const webfanart = String(movie.cover || movie.webfanart || '').trim();
    const webextrafanart = String(movie.webextrafanart || '')
        .split(/[\r\n|]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join('|');

    const parsedPrimary = parseLink(primaryLink);
    const fileSize = parsedPrimary?.fileSize || Number(movie.file_size) || 0;
    const fileHash = (parsedPrimary?.hash || getHash(primaryLink)).toUpperCase();

    const resources = links.length > 1
        ? JSON.stringify(
            links.map((lnk) => {
                const p = parseLink(lnk);
                return {
                    link: lnk,
                    type: getLinkType(lnk) || '',
                    size: p?.fileSize || 0,
                    added_at: Date.now(),
                };
            })
        )
        : '';

    try {
        const res = await db.run(
            `UPDATE ${movie_table_name}
             SET title = ?,
                 originaltitle = ?,
                 sorttitle = ?,
                 plot = ?,
                 originalplot = ?,
                 releasedate = ?,
                 premiered = ?,
                 release_ = ?,
                 tagline = ?,
                 year = ?,
                 actor = ?,
                 director = ?,
                 publisher = ?,
                 maker = ?,
                 label = ?,
                 tags = ?,
                 genre = ?,
                 subtitle_url = ?,
                 javdb_url = ?,
                 webfanart = ?,
                 webextrafanart = ?,
                 videolist = ?,
                 resources = ?,
                 file_size = ?,
                 file_hash = ?
             WHERE id = ?`,
            [
                title,
                title,
                title,
                title,
                title,
                releasedate,
                releasedate,
                releasedate,
                releasedate ? `发行日期 ${releasedate}` : '',
                year,
                actor,
                director,
                publisher,
                maker,
                maker,
                tags,
                genre,
                subtitle_url,
                javdb_url,
                webfanart,
                webextrafanart,
                primaryLink,
                resources,
                fileSize,
                fileHash,
                id,
            ]
        );

        if (res.changes === 0) {
            return { success: false, error: '未找到对应的视频记录！' };
        }

        if (actorList.length > 0) {
            writeActors(actorMap);
        }

        return { success: true, id };
    } catch (err) {
        if (String(err?.message || '').includes('UNIQUE constraint failed')) {
            return { success: false, error: '该视频或下载地址已存在于其他记录中！' };
        }
        return { success: false, error: err?.message || '修改失败！' };
    }
}

/**
 * 按 ID 列表从 movies 表删除视频记录（同时清理 download_list 关联）
 * @param {number[]} ids
 */
export async function deleteMoviesFromDB(ids = []) {
    const cleanIds = Array.from(
        new Set(
            (Array.isArray(ids) ? ids : [ids])
                .map((id) => Number(id))
                .filter((id) => Number.isInteger(id) && id > 0)
        )
    );

    if (cleanIds.length === 0) {
        return { success: false, error: '请选择要删除的视频！' };
    }

    const db = await createTable();
    const placeholders = cleanIds.map(() => '?').join(',');
    try {
        await db.run(`DELETE FROM download_list WHERE movie_id IN (${placeholders})`, cleanIds);
    } catch {}

    const res = await db.run(`DELETE FROM ${movie_table_name} WHERE id IN (${placeholders})`, cleanIds);
    return {
        success: true,
        deletedCount: res?.changes || 0,
    };
}






