import express from "express";
import path from 'path';
import fs from 'fs';
import config from "../electron/config.js";
import { getMovieDataByCode, getSubtitleCatUrl, getExtraFanart, getDmmCoverUrl } from "./spider_jav.js";
import { getDriveBySerial } from "../common/Tools.js";
import { replaceDriveLetter } from "./utils/localPath.js";
import { splitIntoParts } from "./utils/common.js";
import { databaseService } from "./database.js";
import {
    clearTable,
    clearRecordTxt,
    checkActorAndDownloadImage,
    insertToDownload,
    getDownloads,
    getAllMovies,
    checkLinksInDB,
    addMovieToDB,
    findNonLocalMovieByCode,
    updateMovieInDB,
    deleteMoviesFromDB,
} from "./DBUtils.js";
import { invalidateFacetsCache } from "./services/appCache.js";
import {
    getSavedJavdbCookie,
    clearSavedJavdbCookie,
    getJavdbStatus,
} from "./services/javdbService.js";
import {
    cacheTaskState,
    getImageCacheDir,
    downloadImageBuffer,
    runBackgroundCacheTask,
    stopBackgroundCacheTask,
    checkAndResumeCacheTask,
} from "./services/imageCacheService.js";
import {
    repairTaskState,
    runRepairDataTask,
    stopRepairDataTask,
} from "./services/repairDataService.js";
import {
    ltxTaskState,
    runUpdateLTXTask,
    cancelUpdateLTXTask,
} from "./services/ltxService.js";
import {
    startScan,
    cancelScan,
    getScanStatus,
    resetTryCount,
} from "./services/scanService.js";
import {
    paginateQuery,
    PaginationService,
    getMovie,
} from "./services/paginationService.js";

export { getSavedJavdbCookie, clearSavedJavdbCookie };

function returnError(res, error) {
    res.status(500).json({
        success: false,
        error: error.message
    });
}

async function setupExpressRoutes(app) {
    app.get('/api/cache_images/start', async (req, res) => {
        if (cacheTaskState.isRunning) {
            return res.json({ success: true, message: '后台缓存任务已经在运行中...' });
        }
        runBackgroundCacheTask().catch((err) => console.error('Background cache error:', err));
        res.json({ success: true, message: '后台缓存任务已启动' });
    });

    app.get('/api/cache_images/status', async (req, res) => {
        res.json({
            success: true,
            ...cacheTaskState
        });
    });

    app.all('/api/cache_images/stop', async (req, res) => {
        const state = await stopBackgroundCacheTask(true);
        res.json({
            success: true,
            message: '已停止后台缓存任务',
            ...state
        });
    });

    app.post('/api/movies', async (req, res) => {
        try {
            const {
                page = 1,
                pageSize = 10,
                search = '',
                num = '',
                sortBy = 'created_at',
                sortOrder = 'DESC',
                filters = '',
                suren = '',
                unc_type = '',
                director = '',
                maker = '',
                publisher = '',
                tag = '',
                tags = [],
                resources = [],
                actor = '',
                year = 0,
                withFacets = true
            } = req.body;

            const paginationService = new PaginationService();
            await paginationService.init();

            const result = await paginationService.getVideos({
                page: parseInt(page),
                pageSize: parseInt(pageSize),
                search,
                num,
                sortBy,
                sortOrder,
                filters,
                suren,
                unc_type,
                director,
                maker,
                publisher,
                tag,
                tags,
                resources,
                actor,
                year,
                withFacets
            });

            res.json(result);
        } catch (error) {
            returnError(res, error);
        }
    });

    app.post('/api/movies/facets', async (req, res) => {
        try {
            const filterOptions = req.body || {};
            const paginationService = new PaginationService();
            await paginationService.init();

            const { whereClause, params, hasFilter } = await paginationService.buildWhereClause(filterOptions);
            const facets = await paginationService.computeFacets(filterOptions, whereClause, params, hasFilter);

            res.json({ success: true, ...facets });
        } catch (error) {
            returnError(res, error);
        }
    });

    app.get('/api/clear_database', async (req, res) => {
        try {
            await stopBackgroundCacheTask(true);

            let result = await clearTable();
            await clearRecordTxt();
            await invalidateFacetsCache();
            res.json({ success: result });
        } catch (error) {
            if (error.toString().indexOf('no such table') != -1) {
                await clearRecordTxt();
            }
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    app.get('/api/scan_folder', async (req, res) => {
        try {
            const cfg = config.getConfig();
            const selectFolders = cfg.selectFolders;

            if (selectFolders && selectFolders.length > 0) {
                res.json({ success: true });
                const selectFolder = selectFolders[0];
                resetTryCount();
                startScan(selectFolder.path);
            } else {
                res.json({
                    success: false,
                    error: '你还未选择文件夹！'
                });
            }
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    app.get('/api/get_scan_status', async (req, res) => {
        res.json(getScanStatus());
    });

    app.get('/api/get_movie_byid', async (req, res) => {
        try {
            const params = req.query;
            const ids = String(params.id).split(',').map(Number);
            const result = await getMovie(ids);
            res.json(result);
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    app.get('/api/check_actor_download_image', async (req, res) => {
        try {
            checkActorAndDownloadImage();
            res.json({ success: true });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    app.post('/api/update_ltx', async (req, res) => {
        try {
            const { filePath } = req.body;
            if (!filePath || !fs.existsSync(filePath)) {
                return res.json({ success: false, error: '文件不存在！' });
            }

            if (ltxTaskState.isRunning) {
                return res.json({ success: true, message: 'LTX 导入任务已在运行中' });
            }

            runUpdateLTXTask(filePath).catch((err) => {
                console.error('Update LTX error:', err);
            });

            res.json({ success: true });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    app.get('/api/update_ltx/status', async (req, res) => {
        res.json({
            success: true,
            ...ltxTaskState
        });
    });

    app.all('/api/update_ltx/cancel', async (req, res) => {
        try {
            const state = await cancelUpdateLTXTask();
            res.json({
                success: true,
                ...state
            });
        } catch (error) {
            returnError(res, error);
        }
    });

    app.post('/api/check_links', async (req, res) => {
        try {
            const { links = [], codes = [] } = req.body || {};
            const data = await checkLinksInDB(links, codes);
            res.json({ success: true, ...data });
        } catch (err) {
            returnError(res, err);
        }
    });

    app.post('/api/add_movie', async (req, res) => {
        try {
            const result = await addMovieToDB(req.body || {});
            if (result.success) {
                await invalidateFacetsCache();
            }
            res.json(result);
        } catch (err) {
            returnError(res, err);
        }
    });

    app.get('/api/find_movie_by_code', async (req, res) => {
        try {
            const code = String(req.query?.code || '').trim();
            if (!code) {
                return res.status(400).json({ success: false, error: '请提供番号' });
            }
            const movie = await findNonLocalMovieByCode(code);
            res.json({ success: Boolean(movie), data: movie || null });
        } catch (err) {
            returnError(res, err);
        }
    });

    app.post('/api/update_movie', async (req, res) => {
        try {
            const result = await updateMovieInDB(req.body || {});
            if (result.success) {
                await invalidateFacetsCache();
            }
            res.json(result);
        } catch (err) {
            returnError(res, err);
        }
    });

    app.post('/api/delete_movies', async (req, res) => {
        try {
            const rawIds = req.body?.ids ?? (req.body?.id !== undefined ? [req.body.id] : []);
            const result = await deleteMoviesFromDB(rawIds);
            if (result.success && result.deletedCount > 0) {
                await invalidateFacetsCache();
            }
            res.json(result);
        } catch (err) {
            returnError(res, err);
        }
    });

    app.post('/api/scrape_movie', async (req, res) => {
        try {
            const code = String(req.body?.code || '').trim();
            if (!code) {
                return res.status(400).json({ success: false, error: '请提供番号' });
            }
            const useDmmCover = Boolean(req.body?.useDmmCover);
            const [movieRes, subtitleRes, extraRes, dmmCoverRes] = await Promise.allSettled([
                getMovieDataByCode(code),
                getSubtitleCatUrl(code),
                getExtraFanart(code),
                useDmmCover ? getDmmCoverUrl(code) : Promise.resolve(''),
            ]);
            const movieData = movieRes.status === 'fulfilled' ? movieRes.value : null;
            const subtitleUrl = subtitleRes.status === 'fulfilled' ? (subtitleRes.value || '') : '';
            const extraRaw = extraRes.status === 'fulfilled' ? extraRes.value : null;
            const extraStr = Array.isArray(extraRaw)
                ? extraRaw.filter(Boolean).join('|')
                : (extraRaw ? String(extraRaw).trim() : '');
            const dmmCoverUrl = dmmCoverRes.status === 'fulfilled' ? (dmmCoverRes.value || '') : '';

            let merged = movieData
                ? {
                    ...movieData,
                    subtitle_url: movieData.subtitle_url || subtitleUrl,
                    webextrafanart: extraStr || movieData.webextrafanart || '',
                    webfanart: (useDmmCover && dmmCoverUrl) ? dmmCoverUrl : (movieData.webfanart || ''),
                }
                : null;

            if (!merged && (subtitleUrl || extraStr || dmmCoverUrl)) {
                merged = {
                    num: code,
                    subtitle_url: subtitleUrl,
                    webextrafanart: extraStr,
                    webfanart: dmmCoverUrl,
                };
            }

            res.json({ success: Boolean(merged), data: merged });
        } catch (err) {
            returnError(res, err);
        }
    });

    app.post('/api/add_download', async (req, res) => {
        const { data, type } = req.body;
        try {
            const result = await insertToDownload(data, type);
            const r = await getDownloads();
            await invalidateFacetsCache();
            res.json({ data: r, result: result });
        } catch (err) {
            returnError(res, err);
        }
    });

    app.get('/api/get_downloads', async (req, res) => {
        try {
            const result = await getDownloads();
            res.json(result);
        } catch (err) {
            returnError(res, err);
        }
    });

    app.all('/api/delete_download', async (req, res) => {
        try {
            const params = req.method === 'POST' ? req.body : req.query;
            let idsToDelete = [];

            if (Array.isArray(params)) {
                idsToDelete = params.map(item => (typeof item === 'object' ? item.id : item));
            } else if (Array.isArray(params?.ids)) {
                idsToDelete = params.ids;
            } else if (params?.ids) {
                idsToDelete = String(params.ids).split(',').map(Number);
            } else if (params?.id) {
                idsToDelete = [Number(params.id)];
            }

            idsToDelete = idsToDelete.filter(id => Number.isInteger(Number(id)) && Number(id) > 0);

            if (idsToDelete.length === 0) {
                return res.status(400).json({
                    success: false,
                    error: '请提供要删除的有效 id 或 ids'
                });
            }

            const db = await databaseService.connect();
            const placeholders = idsToDelete.map(() => '?').join(',');
            const deleteSql = `DELETE FROM download_list WHERE id IN (${placeholders})`;

            const result = await db.run(deleteSql, idsToDelete);
            await invalidateFacetsCache();
            const updatedList = await getDownloads();

            res.json({
                success: true,
                deletedCount: result.changes,
                list: updatedList
            });
        } catch (error) {
            returnError(res, error);
        }
    });

    app.all('/api/cancel_scan', async (req, res) => {
        try {
            await cancelScan();
            res.json({ success: true });
        } catch (err) {
            returnError(res, err);
        }
    });

    app.use('/cache_images', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        next();
    }, express.static(getImageCacheDir()));

    app.get('/api/proxy_img', async (req, res) => {
        const targetUrl = String(req.query.url || '').trim();
        if (!targetUrl) {
            return res.status(400).end();
        }

        if (/^https?:\/\//i.test(targetUrl)) {
            try {
                const buffer = await downloadImageBuffer(targetUrl, null, 15000);
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.setHeader('Cache-Control', 'public, max-age=86400');
                res.setHeader('Content-Type', targetUrl.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/jpeg');
                return res.send(buffer);
            } catch {
                return res.status(502).end();
            }
        }

        // 本地图片（vtype === 'local'）：通过 serialnumber 匹配用户选择的目录与数据库中的相对路径拼接完整路径
        try {
            const serialnumber = String(req.query.serialnumber || '').trim().toUpperCase();
            let resolvedPath = '';

            if (path.isAbsolute(targetUrl)) {
                let absPath = targetUrl;
                if (serialnumber) {
                    const drive = getDriveBySerial(serialnumber);
                    if (drive) {
                        absPath = replaceDriveLetter(absPath, drive);
                    }
                }
                if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
                    resolvedPath = absPath;
                }
            } else {
                const selectFolders = config.getSelectFolders() || [];
                const cleanRel = targetUrl.replace(/^[/\\]+/, '');
                const matched = [];
                const others = [];
                for (const sf of selectFolders) {
                    if (!sf?.path) continue;
                    if (serialnumber && sf.serialNumber && String(sf.serialNumber).trim().toUpperCase() === serialnumber) {
                        matched.push(sf);
                    } else {
                        others.push(sf);
                    }
                }

                for (const sf of [...matched, ...others]) {
                    const candidate = path.join(sf.path, cleanRel);
                    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
                        resolvedPath = candidate;
                        break;
                    }
                }
            }

            if (!resolvedPath) {
                return res.status(404).end();
            }

            const ext = path.extname(resolvedPath).toLowerCase();
            const mimeMap = {
                '.png': 'image/png',
                '.webp': 'image/webp',
                '.gif': 'image/gif',
                '.bmp': 'image/bmp',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
            };
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            res.setHeader('Content-Type', mimeMap[ext] || 'image/jpeg');
            return res.sendFile(path.resolve(resolvedPath));
        } catch {
            return res.status(500).end();
        }
    });

    app.post('/api/backup_data', async (req, res) => {
        const params = req.body;
        const count = params?.fileCount || 1;
        const save_path = params?.dir;
        const data_list = await getAllMovies();

        if (!fs.existsSync(save_path)) {
            fs.mkdirSync(save_path);
        }
        if (data_list && data_list.length > 0) {
            const result = splitIntoParts(data_list, count);
            for (let i = 0; i < result.length; i++) {
                let numStr = String(i + 1).padStart(2, '0');
                fs.writeFileSync(
                    path.join(save_path, `page${numStr}.json`),
                    JSON.stringify(result[i], null, 2),
                    'utf8'
                );
            }

            res.json({
                success: true,
                msg: '备份成功！'
            });
        } else {
            res.json({
                success: true,
                msg: '没有可备份数据！'
            });
        }
    });

    app.get('/api/javdb/status', async (req, res) => {
        const status = await getJavdbStatus();
        res.json(status);
    });

    app.post('/api/javdb/logout', async (req, res) => {
        clearSavedJavdbCookie();
        res.json({ success: true });
    });

    app.get('/api/repair_data/start', async (req, res) => {
        if (repairTaskState.isRunning) {
            return res.json({ success: true, message: '修复数据任务已经在运行中...' });
        }
        runRepairDataTask().catch((err) => console.error('Repair data error:', err));
        res.json({ success: true, message: '已启动数据修复任务' });
    });

    app.get('/api/repair_data/status', async (req, res) => {
        res.json({
            success: true,
            ...repairTaskState,
        });
    });

    app.all('/api/repair_data/stop', async (req, res) => {
        const state = await stopRepairDataTask();
        res.json({
            success: true,
            message: '已停止修复数据任务',
            ...state,
        });
    });

    checkAndResumeCacheTask();
}

export default {
    paginateQuery,
    PaginationService,
    setupExpressRoutes
};
