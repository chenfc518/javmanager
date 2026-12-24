import { insertLTX } from "../DBUtils.js";
import { invalidateFacetsCache } from "./appCache.js";

let ltxAbortController = null;
let currentLtxPromise = null;

export const ltxTaskState = {
    isRunning: false,
    finished: false,
    cancelled: false,
    total: 0,
    current: 0,
    insert: 0,
    skipped: 0,
    error: null
};

export async function runUpdateLTXTask(filePath) {
    ltxAbortController = new AbortController();

    ltxTaskState.isRunning = true;
    ltxTaskState.finished = false;
    ltxTaskState.cancelled = false;
    ltxTaskState.total = 0;
    ltxTaskState.current = 0;
    ltxTaskState.insert = 0;
    ltxTaskState.skipped = 0;
    ltxTaskState.error = null;

    currentLtxPromise = (async () => {
        try {
            const result = await insertLTX(
                filePath,
                (progress) => {
                    if (!progress) return;
                    if (progress.total !== undefined) ltxTaskState.total = progress.total;
                    if (progress.current !== undefined) ltxTaskState.current = progress.current;
                    if (progress.insert !== undefined) ltxTaskState.insert = progress.insert;
                    if (progress.skipped !== undefined) ltxTaskState.skipped = progress.skipped;
                },
                ltxAbortController.signal
            );

            if (result?.cancelled || ltxAbortController?.signal.aborted) {
                ltxTaskState.cancelled = true;
                ltxTaskState.error = '导入已手动取消';
            } else if (result?.success) {
                ltxTaskState.insert = result.insert ?? ltxTaskState.insert;
                ltxTaskState.skipped = result.skipped ?? ltxTaskState.skipped;
                if (ltxTaskState.total > 0) {
                    ltxTaskState.current = ltxTaskState.total;
                }
                await invalidateFacetsCache();
            } else {
                ltxTaskState.error = result?.error || '数据导入失败！';
            }
        } catch (err) {
            if (ltxAbortController?.signal.aborted) {
                ltxTaskState.cancelled = true;
                ltxTaskState.error = '导入已手动取消';
            } else {
                ltxTaskState.error = err?.message || '数据格式错误！';
            }
        } finally {
            ltxTaskState.isRunning = false;
            ltxTaskState.finished = true;
            ltxAbortController = null;
        }
    })().finally(() => {
        currentLtxPromise = null;
    });

    return currentLtxPromise;
}

export async function cancelUpdateLTXTask() {
    if (ltxAbortController) {
        ltxAbortController.abort();
    }
    ltxTaskState.cancelled = true;
    ltxTaskState.error = '导入已手动取消';

    if (currentLtxPromise) {
        await currentLtxPromise.catch(() => {});
    }
    return { ...ltxTaskState };
}
