import path from 'path';
import crypto from 'node:crypto';
import fs, { promises as fsp } from 'fs';
import https from 'node:https';
import http from 'node:http';
import { promisify } from 'util';
import { getDmmCoverUrl, getExtraFanart } from '../spider_jav.js';
import { userDataDir } from "../utils/common.js";
import { databaseService } from "../database.js";
import { parseImageSize } from "../analyze_sizes.js";
import { getAppCache, IMAGE_CACHE_PENDING_KEY, setAppCache } from "./appCache.js";

const wait = promisify(setTimeout);

let cacheTaskStopFlag = false;
let currentCachePromise = null;
let cacheAbortController = null;
const activeDownloadRequests = new Set();

export const cacheTaskState = {
    isRunning: false,
    stopped: false,
    total: 0,
    current: 0,
    successCount: 0,
    failCount: 0,
    error: null
};

// 开发环境 -> <项目>/cache_images
// 打包后   -> <exe目录>/cache_images
export function getImageCacheDir() {
    const dir = path.join(path.dirname(userDataDir), 'cache_images');
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
}

/**
 * 纯 Node 内置的稳健图片流下载器（抗 ECONNRESET、跟随重定向、支持超时与立即打断）
 */
export function downloadImageBuffer(url, outerSignal, timeoutMs = 35000, maxRedirects = 3) {
    return new Promise((resolve, reject) => {
        if (outerSignal?.aborted || cacheTaskStopFlag) {
            return reject(new Error('ABORTED'));
        }

        let req = null;
        let timer = null;

        const cleanup = () => {
            if (timer) clearTimeout(timer);
            if (req) activeDownloadRequests.delete(req);
        };

        const onAbort = () => {
            cleanup();
            if (req) req.destroy();
            reject(new Error('ABORTED'));
        };

        if (outerSignal) {
            outerSignal.addEventListener('abort', onAbort, { once: true });
        }

        try {
            const urlObj = new URL(url);
            const isHttps = urlObj.protocol === 'https:';
            const client = isHttps ? https : http;

            const options = {
                hostname: urlObj.hostname,
                port: urlObj.port || (isHttps ? 443 : 80),
                path: urlObj.pathname + urlObj.search,
                method: 'GET',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                    'Referer': `${urlObj.protocol}//${urlObj.host}/`,
                    'Origin': `${urlObj.protocol}//${urlObj.host}`,
                    'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
                    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
                    'Connection': 'keep-alive'
                },
                rejectUnauthorized: false
            };

            req = client.get(options, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    cleanup();
                    if (maxRedirects <= 0) return reject(new Error('Too many redirects'));
                    const redirectUrl = new URL(res.headers.location, url).toString();
                    return downloadImageBuffer(redirectUrl, outerSignal, timeoutMs, maxRedirects - 1)
                        .then(resolve)
                        .catch(reject);
                }

                if (res.statusCode !== 200) {
                    cleanup();
                    res.resume();
                    return reject(new Error(`HTTP ${res.statusCode}`));
                }

                const chunks = [];
                res.on('data', (chunk) => chunks.push(chunk));
                res.on('end', () => {
                    cleanup();
                    resolve(Buffer.concat(chunks));
                });
                res.on('error', (err) => {
                    cleanup();
                    reject(err);
                });
            });

            activeDownloadRequests.add(req);

            timer = setTimeout(() => {
                cleanup();
                req.destroy();
                reject(new Error('TIMEOUT'));
            }, timeoutMs);

            req.on('error', (err) => {
                cleanup();
                reject(err);
            });
        } catch (err) {
            cleanup();
            reject(err);
        }
    });
}

const PLACEHOLDER_CHECK_HOSTS = /(?:imagetwist|pixhost|imagenpic|imagexport)/i;

function sanitizeCode(code) {
    if (!code || typeof code !== 'string') return '';
    return code.trim().toUpperCase().replace(/[\\/:*?"<>|\s]+/g, '_');
}

function findExistingByType(dir, typePart, safeCode = '') {
    if (!fs.existsSync(dir)) return null;
    try {
        const prefix = `${typePart}.`;
        const files = fs.readdirSync(dir);
        for (const f of files) {
            if (f.startsWith(prefix)) {
                const fullPath = path.join(dir, f);
                if (fs.statSync(fullPath).size > 0) {
                    return safeCode ? `${safeCode}/${f}` : f;
                }
            }
        }
    } catch {}
    return null;
}

async function downloadAndSaveImage(
    url,
    outerSignal,
    _movieId,
    code,
    type = 'webfanart',
    index = 1
) {
    if (outerSignal?.aborted || cacheTaskStopFlag) return null;

    if (!url || typeof url !== 'string' || (!url.startsWith('http://') && !url.startsWith('https://'))) {
        return null;
    }

    try {
        const cacheDir = getImageCacheDir();
        const urlObj = new URL(url);

        let ext = '.jpg';
        try {
            const parsedExt = path.extname(urlObj.pathname).toLowerCase();
            if (/^\.(?:jpg|jpeg|png|webp|avif)$/.test(parsedExt)) {
                ext = parsedExt;
            }
        } catch {}

        let typePart;
        if (type === 'no_watermark') {
            typePart = 'no_watermark';
        } else if (type === 'extra') {
            typePart = `extra_${index}`;
        } else {
            typePart = 'webfanart';
        }

        const safeCode = sanitizeCode(code);
        let relativePath;

        if (safeCode) {
            const targetDir = path.join(cacheDir, safeCode);

            if (!fs.existsSync(targetDir)) {
                await fsp.mkdir(targetDir, { recursive: true });
            }

            const existing = findExistingByType(targetDir, typePart, safeCode);
            if (existing) {
                return existing;
            }

            relativePath = `${safeCode}/${typePart}${ext}`;
        } else {
            const urlHash = crypto.createHash('md5').update(url).digest('hex');
            relativePath = `${typePart}_${urlHash}${ext}`;
        }

        const localFilePath = path.join(cacheDir, relativePath);

        if (!safeCode && fs.existsSync(localFilePath) && fs.statSync(localFilePath).size > 0) {
            return relativePath;
        }

        const buffer = await downloadImageBuffer(url, outerSignal, 35000);
        if (!buffer || buffer.length === 0) return null;

        if (PLACEHOLDER_CHECK_HOSTS.test(urlObj.hostname)) {
            const imgSize = parseImageSize(buffer);
            if (imgSize && imgSize.width < 320 && imgSize.height < 240) {
                console.warn(`[拦截失效占位图] ${code || ''} ${imgSize.width}x${imgSize.height} <- ${url}`);
                return null;
            }
        }

        await fsp.writeFile(localFilePath, buffer);
        return relativePath;
    } catch (err) {
        if (err.message !== 'ABORTED') {
            console.warn(`[下载跳过] ${code || ''} ${path.basename(url || '')}: ${err.message}`);
        }
        return null;
    }
}

export async function runBackgroundCacheTask() {
    if (cacheTaskState.isRunning) return currentCachePromise;

    cacheTaskStopFlag = false;
    cacheAbortController = new AbortController();

    cacheTaskState.isRunning = true;
    cacheTaskState.stopped = false;
    cacheTaskState.current = 0;
    cacheTaskState.successCount = 0;
    cacheTaskState.failCount = 0;
    cacheTaskState.error = null;

    currentCachePromise = (async () => {
        try {
            const db = await databaseService.connect();
            await setAppCache(db, IMAGE_CACHE_PENDING_KEY, '1');

            const movies = await db.all(`
                SELECT id, num, webfanart, no_watermark_fanart, webextrafanart, local_fanart, local_extrafanart
                FROM movies
                WHERE ((local_fanart IS NULL OR local_fanart = '')
                    OR (local_extrafanart IS NULL OR local_extrafanart = ''))
                  AND vtype IS NOT 'local'
            `);

            const downloadTasks = [];
            for (const movie of movies) {
                if (!movie.local_fanart) {
                    downloadTasks.push({
                        movieId: movie.id,
                        code: movie.num,
                        type: 'fanart',
                        webfanart: (movie.webfanart || '').trim(),
                        noWatermarkFanart: (movie.no_watermark_fanart || '').trim(),
                    });
                }

                if (!movie.local_extrafanart) {
                    const existingUrls = (movie.webextrafanart || '')
                        .split('|')
                        .map((p) => p.trim())
                        .filter((p) => p.startsWith('http'));

                    downloadTasks.push({
                        movieId: movie.id,
                        code: movie.num,
                        type: 'extra',
                        existingUrls,
                    });
                }
            }

            cacheTaskState.total = downloadTasks.length;

            const CONCURRENCY = 6;
            let nextTaskIdx = 0;

            const worker = async () => {
                while (!cacheTaskStopFlag) {
                    const idx = nextTaskIdx++;
                    if (idx >= downloadTasks.length) break;

                    const task = downloadTasks[idx];

                    if (task.type === 'fanart') {
                        let targetUrl = '';
                        let sourceType = 'webfanart';
                        const hasNoWatermark = task.noWatermarkFanart && task.noWatermarkFanart.startsWith('http');
                        const hasWebFanart = task.webfanart && task.webfanart.startsWith('http');

                        if (hasNoWatermark) {
                            targetUrl = task.noWatermarkFanart;
                            sourceType = 'no_watermark';
                        } else if (!hasWebFanart) {
                            try {
                                targetUrl = await getDmmCoverUrl(task.code);
                            } catch {
                                targetUrl = null;
                            }

                            if (cacheTaskStopFlag) break;

                            if (!targetUrl) {
                                cacheTaskState.current++;
                                cacheTaskState.failCount++;
                                continue;
                            }

                            await db.run(
                                `UPDATE movies SET no_watermark_fanart = ?, webfanart = ? WHERE id = ?`,
                                [targetUrl, targetUrl, task.movieId]
                            );
                            sourceType = 'no_watermark';
                        } else {
                            if (task.webfanart.toLowerCase().includes('jdbstatic')) {
                                let dmmUrl = null;
                                try {
                                    dmmUrl = await getDmmCoverUrl(task.code);
                                } catch {
                                    dmmUrl = null;
                                }

                                if (cacheTaskStopFlag) break;

                                if (dmmUrl) {
                                    await db.run(
                                        `UPDATE movies SET no_watermark_fanart = ? WHERE id = ?`,
                                        [dmmUrl, task.movieId]
                                    );
                                    targetUrl = dmmUrl;
                                    sourceType = 'no_watermark';
                                } else {
                                    targetUrl = task.webfanart;
                                    sourceType = 'webfanart';
                                }
                            } else {
                                targetUrl = task.webfanart;
                                sourceType = 'webfanart';
                            }
                        }

                        let fileName = await downloadAndSaveImage(
                            targetUrl,
                            cacheAbortController.signal,
                            task.movieId,
                            task.code,
                            sourceType,
                            1
                        );

                        const fallbackUrl = hasWebFanart ? task.webfanart : '';
                        if (!fileName && !cacheTaskStopFlag && fallbackUrl && fallbackUrl !== targetUrl) {
                            console.warn(`[回退下载] ${task.code} 无水印图下载失败，改用 webfanart 重试`);
                            fileName = await downloadAndSaveImage(
                                fallbackUrl,
                                cacheAbortController.signal,
                                task.movieId,
                                task.code,
                                'webfanart',
                                1
                            );
                        }

                        if (cacheTaskStopFlag) break;

                        cacheTaskState.current++;
                        if (fileName) {
                            await db.run(`UPDATE movies SET local_fanart = ? WHERE id = ?`, [fileName, task.movieId]);
                            cacheTaskState.successCount++;
                        } else {
                            cacheTaskState.failCount++;
                        }
                    } else {
                        const savedFiles = [];

                        if (task.existingUrls.length > 0) {
                            for (let i = 0; i < task.existingUrls.length; i++) {
                                if (cacheTaskStopFlag) break;
                                const fileName = await downloadAndSaveImage(
                                    task.existingUrls[i],
                                    cacheAbortController.signal,
                                    task.movieId,
                                    task.code,
                                    'extra',
                                    i + 1
                                );
                                if (fileName) {
                                    savedFiles.push(fileName);
                                }
                            }
                            if (cacheTaskStopFlag) break;
                        }

                        if (savedFiles.length === 0) {
                            if (task.existingUrls.length > 0) {
                                console.warn(`[图源失效重抓] ${task.code} 原 webextrafanart 已失效，正在调用 getExtraFanart 重新获取...`);
                            }

                            let extraRes = null;
                            try {
                                extraRes = await getExtraFanart(task.code);
                            } catch {
                                extraRes = null;
                            }

                            if (cacheTaskStopFlag) break;

                            const extraUrls = Array.isArray(extraRes)
                                ? extraRes.filter(Boolean)
                                : (extraRes ? [extraRes] : []);

                            if (extraUrls.length > 0) {
                                await db.run(
                                    `UPDATE movies SET webextrafanart = ? WHERE id = ?`,
                                    [extraUrls.join('|'), task.movieId]
                                );

                                for (let j = 0; j < extraUrls.length; j++) {
                                    if (cacheTaskStopFlag) break;
                                    const fileName = await downloadAndSaveImage(
                                        extraUrls[j],
                                        cacheAbortController.signal,
                                        task.movieId,
                                        task.code,
                                        'extra',
                                        j + 1
                                    );
                                    if (fileName) {
                                        savedFiles.push(fileName);
                                    }
                                }
                                if (cacheTaskStopFlag) break;
                            }
                        }

                        if (savedFiles.length > 0) {
                            await db.run(
                                `UPDATE movies SET local_extrafanart = ? WHERE id = ?`,
                                [savedFiles.join('|'), task.movieId]
                            );
                            if (savedFiles.length > 1) {
                                cacheTaskState.total += (savedFiles.length - 1);
                            }
                            cacheTaskState.current += savedFiles.length;
                            cacheTaskState.successCount += savedFiles.length;
                        } else {
                            cacheTaskState.current++;
                            cacheTaskState.failCount++;
                        }
                    }
                }
            };

            const workerCount = Math.min(CONCURRENCY, Math.max(1, downloadTasks.length));
            await Promise.all(Array.from({ length: workerCount }, () => worker()));

            if (!cacheTaskStopFlag) {
                await setAppCache(db, IMAGE_CACHE_PENDING_KEY, '0');
            }
        } catch (err) {
            if (!cacheTaskStopFlag) {
                cacheTaskState.error = err.message;
            }
        } finally {
            cacheTaskState.isRunning = false;
            cacheAbortController = null;
        }
    })().finally(() => {
        currentCachePromise = null;
    });

    return currentCachePromise;
}

export async function stopBackgroundCacheTask(resetPending = true) {
    cacheTaskStopFlag = true;
    cacheTaskState.stopped = true;

    for (const reqItem of activeDownloadRequests) {
        try {
            reqItem.destroy();
        } catch {}
    }
    activeDownloadRequests.clear();

    if (cacheAbortController) {
        cacheAbortController.abort();
    }

    if (currentCachePromise) {
        await currentCachePromise.catch(() => {});
    }

    if (resetPending) {
        try {
            const db = await databaseService.connect();
            await setAppCache(db, IMAGE_CACHE_PENDING_KEY, '0');
        } catch {}
    }

    return { ...cacheTaskState };
}

export async function checkAndResumeCacheTask() {
    try {
        await wait(3000);
        const db = await databaseService.connect();
        const pending = await getAppCache(db, IMAGE_CACHE_PENDING_KEY);

        if (pending === '1' && !cacheTaskState.isRunning) {
            let hasMovie = false;
            try {
                const row = await db.get(`SELECT 1 FROM movies
                                          WHERE ((local_fanart IS NULL OR local_fanart = '')
                                              OR (local_extrafanart IS NULL OR local_extrafanart = ''))
                                            AND vtype IS NOT 'local'
                                              LIMIT 1`);
                hasMovie = Boolean(row);
            } catch {
                hasMovie = false;
            }

            if (!hasMovie) {
                await setAppCache(db, IMAGE_CACHE_PENDING_KEY, '0');
                return;
            }

            console.log('[Cache] 检测到上次图片缓存未完成，正在自动恢复后台下载...');
            runBackgroundCacheTask().catch((err) => console.error('Resume cache error:', err));
        }
    } catch (err) {
        console.error('Check resume cache error:', err);
    }
}
