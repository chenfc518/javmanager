import { promisify } from 'util';
import {
    getJavdbMovieData,
    getMovieDataByCode,
    getDmmCoverUrl,
    getExtraFanart,
    readJavdbAuth,
    clearJavdbCookie,
} from '../spider_jav.js';
import { databaseService } from "../database.js";
import { invalidateFacetsCache } from "./appCache.js";

const wait = promisify(setTimeout);

let repairTaskStopFlag = false;
let currentRepairPromise = null;

export const repairTaskState = {
    isRunning: false,
    stopped: false,
    total: 0,
    current: 0,
    successCount: 0,
    failCount: 0,
    currentCode: '',
    failedCodes: [],
    error: null,
};

export async function runRepairDataTask() {
    if (repairTaskState.isRunning) return currentRepairPromise;

    repairTaskStopFlag = false;
    repairTaskState.isRunning = true;
    repairTaskState.stopped = false;
    repairTaskState.total = 0;
    repairTaskState.current = 0;
    repairTaskState.successCount = 0;
    repairTaskState.failCount = 0;
    repairTaskState.currentCode = '';
    repairTaskState.failedCodes = [];
    repairTaskState.error = null;

    currentRepairPromise = (async () => {
        try {
            const db = await databaseService.connect();

            const movies = await db.all(`
                SELECT *
                FROM movies
                WHERE ((title IS NULL OR trim(title) = '')
                   OR (javdb_url IS NULL OR trim(javdb_url) = ''))
                  AND vtype IS NOT 'local'
            `);

            repairTaskState.total = movies.length;
            if (movies.length === 0) return;

            const colRows = await db.all(`PRAGMA table_info(movies)`);
            const validCols = new Set(colRows.map((c) => c.name));

            const CONCURRENCY = 1;
            let nextIdx = 0;

            const worker = async () => {
                while (!repairTaskStopFlag) {
                    const idx = nextIdx++;
                    if (idx >= movies.length) break;

                    const movie = movies[idx];
                    const code = (movie.num || '').trim();
                    repairTaskState.currentCode = code;

                    const needNoWatermark =
                        validCols.has('no_watermark_fanart') &&
                        (!movie.no_watermark_fanart || !String(movie.no_watermark_fanart).trim());

                    const needExtra =
                        validCols.has('webextrafanart') &&
                        (!movie.webextrafanart || !String(movie.webextrafanart).trim());

                    const fetchMetaTask = async () => {
                        let meta = null;
                        const rawUrl = (movie.javdb_url || '').trim();
                        const auth = readJavdbAuth();

                        if (rawUrl && /^https?:\/\/[^/]*javdb/i.test(rawUrl)) {
                            try {
                                meta = await getJavdbMovieData(rawUrl, auth.cookie);
                            } catch (err) {
                                if (err?.message === 'JAVDB_LOGIN_EXPIRED') {
                                    clearJavdbCookie();
                                }
                            }
                        }

                        if (repairTaskStopFlag) return null;

                        if (!meta && code) {
                            meta = await getMovieDataByCode(code);
                        }
                        return meta;
                    };

                    const fetchDmmCoverTask = async () => {
                        if (!needNoWatermark || !code) return null;
                        try {
                            return await getDmmCoverUrl(code);
                        } catch {
                            return null;
                        }
                    };

                    const fetchExtraTask = async () => {
                        if (!needExtra || !code) return null;
                        try {
                            return await getExtraFanart(code);
                        } catch {
                            return null;
                        }
                    };

                    let meta = null;
                    let dmmCoverRes = null;
                    let extraRes = null;

                    try {
                        try {
                            meta = await fetchMetaTask();
                        } catch (err) {
                            console.warn(`[修复元数据异常] ${code}:`, err.message);
                        }
                        if (repairTaskStopFlag) break;

                        const metaHasDmmCover = meta?.webfanart && /dmm\.co(?:m|\.jp)/i.test(meta.webfanart);
                        if (needNoWatermark && !metaHasDmmCover && code) {
                            try {
                                dmmCoverRes = await fetchDmmCoverTask();
                            } catch (err) {
                                console.warn(`[探测封面异常] ${code}:`, err.message);
                            }
                        }
                        if (repairTaskStopFlag) break;

                        if (needExtra && code) {
                            try {
                                extraRes = await fetchExtraTask();
                            } catch (err) {
                                console.warn(`[探测截图异常] ${code}:`, err.message);
                            }
                        }
                        if (repairTaskStopFlag) break;
                    } catch (err) {
                        console.warn(`[修复数据异常] ${code}:`, err.message);
                    }

                    if (repairTaskStopFlag) break;

                    let updated = false;
                    const setClauses = [];
                    const params = [];

                    const pushUpdate = (col, val) => {
                        if (!validCols.has(col)) return;
                        if (val === undefined || val === null || val === '' || val === 0) return;
                        setClauses.push(`${col} = ?`);
                        params.push(val);
                    };

                    if (meta) {
                        pushUpdate('title', meta.title);
                        pushUpdate('releasedate', meta.releasedate);
                        pushUpdate('runtime', meta.runtime);
                        pushUpdate('director', meta.director);
                        pushUpdate('maker', meta.maker);
                        pushUpdate('publisher', meta.publisher);
                        pushUpdate('series', meta.series);
                        pushUpdate('rating', meta.rating);
                        if (meta.rating > 0) {
                            pushUpdate('criticrating', meta.rating * 10);
                        }
                        pushUpdate('tags', meta.tags);
                        pushUpdate('genre', meta.genre);
                        pushUpdate('actor', meta.actor);

                        if (!movie.javdb_url || !String(movie.javdb_url).trim()) {
                            pushUpdate('javdb_url', meta.javdb_url);
                        }
                    }

                    const dmmCover =
                        dmmCoverRes ||
                        (meta?.webfanart && /dmm\.co(?:m|\.jp)/i.test(meta.webfanart) ? meta.webfanart : '');

                    if (needNoWatermark && dmmCover) {
                        pushUpdate('no_watermark_fanart', dmmCover);
                    }

                    const bestWebFanart = dmmCover || meta?.webfanart || '';
                    const oldWebFanart = (movie.webfanart || '').trim();
                    const shouldUpdateWebFanart =
                        !oldWebFanart || oldWebFanart.toLowerCase().includes('jdbstatic');

                    if (shouldUpdateWebFanart && bestWebFanart && bestWebFanart !== oldWebFanart) {
                        pushUpdate('webfanart', bestWebFanart);
                    }

                    if (needExtra && extraRes) {
                        const extraStr = Array.isArray(extraRes)
                            ? extraRes.filter(Boolean).join('|')
                            : String(extraRes).trim();
                        if (extraStr) {
                            pushUpdate('webextrafanart', extraStr);
                        }
                    }

                    if (setClauses.length > 0) {
                        params.push(movie.id);
                        await db.run(
                            `UPDATE movies SET ${setClauses.join(', ')} WHERE id = ?`,
                            params
                        );
                        updated = true;
                    }

                    repairTaskState.current++;
                    if (updated) {
                        repairTaskState.successCount++;
                    } else {
                        repairTaskState.failCount++;
                        repairTaskState.failedCodes.push(code || `ID:${movie.id}`);
                    }

                    await wait(1000);
                }
            };

            const workerCount = Math.min(CONCURRENCY, movies.length);
            await Promise.all(Array.from({ length: workerCount }, () => worker()));

            if (repairTaskState.successCount > 0) {
                await invalidateFacetsCache();
            }
        } catch (err) {
            if (!repairTaskStopFlag) {
                repairTaskState.error = err.message;
            }
        } finally {
            repairTaskState.isRunning = false;
            repairTaskState.currentCode = '';
        }
    })().finally(() => {
        currentRepairPromise = null;
    });

    return currentRepairPromise;
}

export async function stopRepairDataTask() {
    repairTaskStopFlag = true;
    repairTaskState.stopped = true;
    if (currentRepairPromise) {
        await currentRepairPromise.catch(() => {});
    }
    return { ...repairTaskState };
}
