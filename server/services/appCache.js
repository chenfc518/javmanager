import { databaseService } from "../database.js";

export const IMAGE_CACHE_PENDING_KEY = 'image_cache_pending';

let baseFacetsCache = null;
let lastFilterCache = {
    cacheKey: '',
    stats: null
};

export function getBaseFacetsMemoryCache() {
    return baseFacetsCache;
}

export function setBaseFacetsMemoryCache(stats) {
    baseFacetsCache = stats;
}

export function getLastFilterCache() {
    return lastFilterCache;
}

export function setLastFilterCache(cacheKey, stats) {
    lastFilterCache = { cacheKey, stats };
}

export async function ensureAppCacheTable(db) {
    await db.exec(`
        CREATE TABLE IF NOT EXISTS app_cache (
            cache_key TEXT PRIMARY KEY,
            cache_value TEXT
        );
    `);
}

export async function getAppCache(db, key) {
    try {
        await ensureAppCacheTable(db);
        const row = await db.get(`SELECT cache_value FROM app_cache WHERE cache_key = ?`, [key]);
        return row?.cache_value ?? null;
    } catch {
        return null;
    }
}

export async function setAppCache(db, key, value) {
    try {
        await ensureAppCacheTable(db);
        await db.run(
            `INSERT INTO app_cache (cache_key, cache_value) VALUES (?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET cache_value = excluded.cache_value`,
            [key, String(value)]
        );
    } catch {}
}

// 清空内存缓存 + 同步删掉数据库里的持久化缓存
export async function invalidateFacetsCache() {
    baseFacetsCache = null;
    lastFilterCache = { cacheKey: '', stats: null };
    try {
        const db = await databaseService.connect();
        await db.run(`DELETE FROM app_cache WHERE cache_key = 'base_facets'`);
    } catch {}
}

export async function loadBaseFacetsFromDB(db) {
    try {
        const val = await getAppCache(db, 'base_facets');
        if (val) return JSON.parse(val);
    } catch {}
    return null;
}

export async function saveBaseFacetsToDB(db, stats) {
    if (!stats || stats.total === 0) return;
    await setAppCache(db, 'base_facets', JSON.stringify(stats));
}
