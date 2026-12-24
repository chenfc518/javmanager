import { execSync,spawn,execFile  } from 'child_process';
import iconv from 'iconv-lite';
import klaw from 'klaw';
import fs from 'fs/promises';
import pLimit from 'p-limit';
import net from 'net';
import fsm from 'fs';
import path from 'path';
import config from "../electron/config.js";
const limit = pLimit(5);
import crypto from 'node:crypto';

const endfixs = [
    ".mp4",
    ".mov",
    ".avi",
    ".mkv",
    ".rmvb",
    ".flv",
    ".wmv",
    ".rm",
    ".vob",
    ".mpg",
    ".mpeg",
    ".m4v",
    ".m2t",
    ".m2ts",
    '.mts',
    '.iso'
];

const serialMap = {

};

/**
 * 根据盘符获取序列号AAAAAA
 * @param driveLetter
 * @returns {*|string|null}
 */
export function getVolumeSerial(driveLetter) {
    if (!driveLetter) return null;
    const key = String(driveLetter).replace(':', '').toUpperCase();
    if(serialMap[key]) {
        return serialMap[key];
    }
    try {
        let exeStr = `vol ${key}:`;
        const result = execSync(exeStr,{ encoding: 'utf8' });
        const match = result.match(/([A-F0-9]{4}-[A-F0-9]{4})/i);
        let serial = match ? match[1].replace('-','').toUpperCase() : null;
        serialMap[key] = serial;
        return serial;
    } catch {
        return null;
    }
}

/**
 * 根据序列号获取盘符
 * @param serial
 * @returns {*|null}
 */
export function getDriveBySerial(serial) {
    if (!serial) return null;
    const targetSerial = serial.toUpperCase();
    for(let key in serialMap) {
        if(serialMap[key] === targetSerial){
            return key + ':';
        }
    }
    try {
        const buffer = execSync('wmic logicaldisk get DeviceID,VolumeSerialNumber', { encoding: 'buffer' });
        const output = iconv.decode(buffer, 'gbk');
        const lines = output.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

        for (const line of lines.slice(1)) {
            const [device, vol] = line.split(/\s+/);
            let _vol = vol;
            if(_vol){
                _vol = _vol.replace('-','').toUpperCase();
            }
            if (_vol === targetSerial) {
                const key = device.replace(':', '').toUpperCase();
                serialMap[key] = _vol;
                return device;
            }
        }
        return null;
    } catch (err) {
        console.error(err);
        return null;
    }
}

export function isVideo(fileName) {
    for (let idx in endfixs){
        if(fileName.toLowerCase().endsWith(endfixs[idx])){
            return true;
        }
    }
    return false;
}

/**
 * 扫描目录并读取文件内容
 * @param {string} rootDir - 根目录
 * @param {object} options
 * @param {string[]} [options.ignoreDirs] - 忽略的目录
 * @param {string[]} [options.exts] - 只读取指定扩展名（可选）
 * @param {number} [options.concurrency=10] - 并发限制
 */
export async function walkDir(rootDir, options = {}) {
    const {
        ignoreDirs = ['preview', 'behind the scenes','extrafanart','extrafanart_copy'],
        exts = endfixs,
        concurrency = 20,
        onHandle = null
    } = options;

    const limit = pLimit(concurrency);
    const tasks = [];

    return new Promise((resolve, reject) => {
        klaw(rootDir)
            .on('data', (item) => {
                const rel = item.path.replace(rootDir, '').split(/[\\/]/);
                if (rel.some((p) => ignoreDirs.includes(p))) return;
                if (!item.stats.isFile()) return;

                // 只读取指定扩展名的文件
                const lowerPath = item.path.toLowerCase();
                if (exts.length > 0 && !exts.some((ext) => lowerPath.endsWith(ext.toLowerCase()))) return;

                // ✅ 异步处理逻辑：读取文件内容
                tasks.push(
                    limit(async () => {
                        return onHandle ? await onHandle(item) : null;
                        // try {
                        //     const content = await fs.readFile(item.path, 'utf8');
                        //     return {
                        //         path: item.path,
                        //         size: content.length,
                        //         content,
                        //     };
                        // } catch (err) {
                        //     console.warn('读取失败:', item.path, err.message);
                        //     return null;
                        // }
                    })
                );
            })
            .on('end', async () => {
                try {
                    const results = await Promise.all(tasks);
                    resolve(results.filter(Boolean));
                } catch (err) {
                    reject(err);
                }
            })
            .on('error', reject);
    });
}

// const sizeInKB = videoInfo.size / 1024;
// const sizeInMB = videoInfo.size / (1024 * 1024);
// const sizeInGB = videoInfo.size / (1024 * 1024 * 1024);

export async function getVideoInfo(videoPath) {
    return limit(() => new Promise((resolve, reject) => {
        const ffprobePath = config.ffprobePath;

        // // 检查文件是否存在
        // if (!fsm.existsSync(ffprobePath)) {
        //     reject(new Error('FFprobe not found'));
        //     return;
        // }

        const ffprobe = spawn(ffprobePath, [
            '-v', 'quiet',
            // '-probesize', '10M',
            '-print_format', 'json',
            '-show_format',
            '-show_streams',
            videoPath
        ]);

        let stdout = '';
        let stderr = '';

        ffprobe.stdout.on('data', (data) => {
            stdout += data.toString();
        });

        ffprobe.stderr.on('data', (data) => {
            stderr += data.toString();
        });

        ffprobe.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`FFprobe failed: ${stderr}`));
                return;
            }

            try {
                const data = JSON.parse(stdout);

                const videoStream = data.streams.find(stream =>
                    stream.codec_type === 'video'
                );

                const width = videoStream?.width ? parseInt(videoStream.width) : 0;
                const height = videoStream?.height ? parseInt(videoStream.height) : 0;

                const result = {
                    width,
                    height,
                    duration: parseFloat(data.format?.duration) || 0,
                    size: parseInt(data.format?.size) || 0
                };
                // console.log(result);
                resolve(result);
            } catch (err) {
                reject(new Error(`Parse error: ${err.message}`));
            }
        });

        ffprobe.on('error', (err) => {
            reject(err);
        });
    }))
}



export const generateUniqueId = (() => {
    const EPOCH = 1704067200000;
    const MAX_SEQ = 4096;
    let lastTimestamp = -1;
    let sequence = 0;

    return function () {
        const now = Date.now();
        if (now <= lastTimestamp) {
            sequence++;
            if (sequence >= MAX_SEQ) {
                lastTimestamp++;
                sequence = 0;
            }
        } else {
            lastTimestamp = now;
            sequence = 0;
        }
        return (lastTimestamp - EPOCH) * MAX_SEQ + sequence;
    };
})();

export function getHash(str) {
    return crypto.createHash('md5').update(str).digest('hex');
}

export { parseEd2k, parseMagnet, getLinkType, parseLink } from './linkParser.js';







// console.log(getSerialByDrive('D:'));
// console.log(getDriveBySerial('F69A-C8E6'));
