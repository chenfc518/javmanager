import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Worker } from 'node:worker_threads';
import { promisify } from 'util';
import { recordTxtPath } from "../utils/common.js";
import { get_dbCount, insertNFOToDB } from "../DBUtils.js";
import { invalidateFacetsCache } from "./appCache.js";

const wait = promisify(setTimeout);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRootDir = path.dirname(__dirname);

let _isScanFinish = true;
let _scanError = '';
let _scanStep = 0;
let _scanMsg = '';
let _scanProgress = { scanned: 0, total: 0 };
let _tryCount = 0;
let _scanWorker = null;
let _isScanCancelled = false;

function getWorkerPath() {
    const sameDirWorker = path.join(__dirname, 'scanWorker.js');
    if (fs.existsSync(sameDirWorker)) {
        return sameDirWorker;
    }
    return path.join(serverRootDir, 'scanWorker.js');
}

export function getScanStatus() {
    return {
        success: true,
        step: _scanStep,
        msg: _scanMsg,
        scanCount: _scanProgress.scanned,
        dbCount: get_dbCount(),
        scanFinish: _isScanFinish,
        scanError: _scanError
    };
}

export function resetTryCount() {
    _tryCount = 0;
}

export async function cancelScan() {
    _isScanCancelled = true;
    _scanMsg = '扫描已取消';
    _isScanFinish = true;

    if (_scanWorker) {
        await _scanWorker.terminate();
        _scanWorker = null;
    }
}

export async function startScan(folderPath) {
    try {
        _isScanFinish = false;
        _isScanCancelled = false;
        _scanError = '';
        _scanStep = 1;
        _scanMsg = '';
        _scanProgress = { scanned: 0, total: 0 };
        const workerFile = getWorkerPath();

        const worker = new Worker(workerFile, {
            type: 'module',
            workerData: {
                folderPath,
                recordTxtPath: recordTxtPath,
                ignoreDirs: ['preview', 'behind the scenes', 'extrafanart', 'extrafanart_copy'],
                exts: ['.nfo'],
                concurrency: 6,
            }
        });

        _scanWorker = worker;

        worker.on('message', async (msg) => {
            if (_isScanCancelled) return;

            if (msg.type === 'progress') {
                _scanProgress = msg.payload;
            } else if (msg.type === 'done') {
                _scanStep = 2;
                const webNfoList = msg.payload || [];

                try {
                    if (webNfoList.length === 0) {
                        _scanMsg = '未扫描到新视频！';
                    } else {
                        _scanMsg = `扫描到 ${webNfoList.length} 条新数据，开始入库...`;
                        await wait(100);
                        if (_isScanCancelled) return;
                        await insertNFOToDB(webNfoList);
                        await wait(50);
                        await invalidateFacetsCache();
                        _scanMsg = '入库完成，您现在可以关闭界面！';
                    }
                    _isScanFinish = true;
                } catch (err) {
                    console.error('DB 插入失败：', err);
                    _scanError = err.message;
                    _isScanFinish = true;
                }
                _scanWorker = null;
                await worker.terminate();
            }
        });

        worker.on('error', (err) => {
            if (_isScanCancelled) return;
            console.error('scan worker error', err);
            _scanError = err.message;
            _isScanFinish = true;
            _scanWorker = null;
        });

        worker.on('exit', (code) => {
            _scanWorker = null;
            if (_isScanCancelled) return;

            if (code !== 0) {
                if (_tryCount <= 1) {
                    _scanError = `worker exit ${code},正重重试...`;
                    _isScanFinish = false;
                } else {
                    console.error('scan worker exited with code', code);
                    _scanError = `worker exit ${code},请您稍候重试！`;
                    _isScanFinish = true;
                }
            }
        });
    } catch (err) {
        console.error('scan error:', err);
        _isScanFinish = true;
        _scanError = err.message;
    }
}
