import {
    filtersMap,
    getGenreKey,
    getGenres,
    uncTypeMap,
} from "../utils/common.js";
import { databaseService } from "../database.js";
import { createTable } from "../DBUtils.js";
import { extractAVCodes, isValidAVCode } from "../utils/av_utils.js";
import { resolveLocalMoviePaths } from "../utils/localPath.js";
import {
    getBaseFacetsMemoryCache,
    getLastFilterCache,
    loadBaseFacetsFromDB,
    saveBaseFacetsToDB,
    setBaseFacetsMemoryCache,
    setLastFilterCache,
} from "./appCache.js";

/**
 * 通用分页查询函数
 */
export async function paginateQuery(options = {}) {
    const {
        tableName = 'movies',
        page = 1,
        pageSize = 10,
        columns = ['*'],
        where = '',
        orderBy = 'id DESC',
        params = []
    } = options;

    const db = await databaseService.connect();

    const offset = (page - 1) * pageSize;
    const selectColumns = columns.join(', ');
    const whereClause = where ? `WHERE ${where}` : '';
    const orderByClause = orderBy ? `ORDER BY ${orderBy}` : '';

    const dataQuery = `
        SELECT ${selectColumns}
        FROM ${tableName}
                 ${whereClause}
            ${orderByClause}
        LIMIT ? OFFSET ?
    `;

    const countQuery = `
        SELECT COUNT(*) as total
        FROM ${tableName}
                 ${whereClause}
    `;

    const [data, countResult] = await Promise.all([
        db.all(dataQuery, [...params, pageSize, offset]),
        db.get(countQuery, params)
    ]);

    const total = countResult.total;
    const totalPages = Math.ceil(total / pageSize);

    return {
        data,
        pagination: {
            currentPage: page,
            pageSize,
            total,
            totalPages,
            hasNext: page < totalPages,
            hasPrev: page > 1
        }
    };
}

function getCountQuerySql(whereClause) {
    return `SELECT COUNT(*) as total FROM movies ${whereClause}`;
}

async function getQueryCount(whereClause, params, db) {
    const countQuery = getCountQuerySql(whereClause);
    const result = await db.get(countQuery, params);
    return result.total;
}

let _cachedGenreLookup = null;
function getGenreLookup(genres) {
    if (_cachedGenreLookup) return _cachedGenreLookup;
    const nameToCanonical = new Map();
    const allGenreKeys = genres ? Object.keys(genres) : [];
    for (const key of allGenreKeys) {
        nameToCanonical.set(key.toLowerCase(), key);
        const names = genres[key];
        if (Array.isArray(names)) {
            for (const name of names) {
                if (name && typeof name === 'string') {
                    nameToCanonical.set(name.trim().toLowerCase(), key);
                }
            }
        }
    }
    _cachedGenreLookup = { nameToCanonical, allGenreKeys };
    return _cachedGenreLookup;
}

/**
 * 高级分页查询 - 支持搜索、排序、多标签与资源过滤、1000+标签交叉联动统计
 */
export class PaginationService {
    constructor() {
        this.db = null;
    }

    async init() {
        this.db = await createTable();
    }

    async buildWhereClause(options = {}) {
        const {
            search = '',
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
            year = 0
        } = options;

        let whereConditions = [];
        let params = [];
        const genres = (await getGenres()) || {};

        const appendSingleTagCondition = async (t) => {
            if (!t || typeof t !== 'string' || !t.trim()) return;
            const trimmedTag = t.trim();

            if (trimmedTag.indexOf('=') !== -1) {
                const arr = genres[trimmedTag];
                if (arr && arr.length > 0) {
                    const _wc = [];
                    arr.forEach((elem) => {
                        if (elem && elem.trim()) {
                            _wc.push("INSTR(',' || REPLACE(IFNULL(tags, ''), ', ', ',') || ',', ',' || ? || ',') > 0");
                            params.push(elem.trim());
                        }
                    });
                    _wc.push("INSTR(',' || REPLACE(IFNULL(tags, ''), ', ', ',') || ',', ',' || ? || ',') > 0");
                    params.push(trimmedTag);
                    whereConditions.push(`(${_wc.join(' OR ')})`);
                } else {
                    whereConditions.push("INSTR(',' || REPLACE(IFNULL(tags, ''), ', ', ',') || ',', ',' || ? || ',') > 0");
                    params.push(trimmedTag);
                }
            } else {
                const key = await getGenreKey(trimmedTag);
                const candidates = new Set([trimmedTag]);
                if (key) {
                    candidates.add(key);
                    if (Array.isArray(genres[key])) {
                        genres[key].forEach((n) => n && candidates.add(n.trim()));
                    }
                }
                const _wc = [];
                for (const c of candidates) {
                    _wc.push("INSTR(',' || REPLACE(IFNULL(tags, ''), ', ', ',') || ',', ',' || ? || ',') > 0");
                    params.push(c);
                }
                whereConditions.push(`(${_wc.join(' OR ')})`);
            }
        };

        if (filters && filters !== 'all' && filtersMap[filters]) {
            whereConditions.push('tags LIKE ?');
            params.push(`%${filtersMap[filters]}%`);
        }

        if (suren) {
            whereConditions.push('lower(title) LIKE lower(?)');
            params.push(`%${suren}%`);
        }

        if (director) {
            whereConditions.push('director LIKE ?');
            params.push(`%${director}%`);
        }

        if (maker) {
            whereConditions.push('maker LIKE ?');
            params.push(`%${maker}%`);
        }

        if (publisher) {
            whereConditions.push('publisher = ?');
            params.push(publisher);
        }

        if (tag && tag.trim()) {
            await appendSingleTagCondition(tag);
        }

        if (Array.isArray(tags) && tags.length > 0) {
            for (const t of tags) {
                await appendSingleTagCondition(t);
            }
        }

        if (Array.isArray(resources) && resources.length > 0) {
            for (const rType of resources) {
                switch (rType) {
                    case 'ed2k':
                        whereConditions.push("lower(IFNULL(videolist, '')) LIKE '%ed2k://%'");
                        break;
                    case 'magnet':
                        whereConditions.push("lower(IFNULL(videolist, '')) LIKE '%magnet:?%'");
                        break;
                    case 'subtitle':
                        whereConditions.push("(subtitle_url IS NOT NULL AND subtitle_url != '')");
                        break;
                    case 'downloaded':
                        whereConditions.push(
                            "id IN (SELECT DISTINCT movie_id FROM download_list WHERE movie_id IS NOT NULL)"
                        );
                        break;
                }
            }
        }

        if (actor && actor.trim()) {
            whereConditions.push('actor LIKE ?');
            params.push(`%${actor}%`);
        }

        if (year && year > 0) {
            whereConditions.push('year = ?');
            params.push(`${year}`);
        }

        if (unc_type && uncTypeMap[unc_type]) {
            const type = uncTypeMap[unc_type];
            switch (unc_type) {
                case 'unc':
                    whereConditions.push('tags LIKE ?');
                    params.push(`%${type}%`);
                    break;
                case 'fc2':
                case 'heyzo':
                    whereConditions.push('lower(title) LIKE ?');
                    params.push(`%${type}%`);
                    break;
                case 'tokyo':
                    whereConditions.push('(lower(publisher) LIKE ? OR lower(tags) LIKE ?)');
                    params.push(`%${type}%`, `%${type}%`);
                    break;
            }
        }

        let code = search;
        let codeCondition = "";
        if (code && (code = search.trim())) {
            if (isValidAVCode(code)) {
                let avCode = extractAVCodes(code)[0] || code;
                let arr = avCode.split('-');
                if (arr.length > 0) {
                    codeCondition = arr.map(() => 'lower(num) LIKE lower(?)').join(' AND ');
                    const values = arr.map(k => `%${k}%`);
                    params = params.concat(values);
                }
            }
            whereConditions.push(
                codeCondition
                    ? `((${codeCondition}) OR (title LIKE ? OR actor LIKE ? OR lower(num) LIKE ?))`
                    : "(title LIKE ? OR actor LIKE ? OR lower(num) LIKE ?)"
            );
            params.push(`%${code}%`, `%${code}%`, `%${code}%`);
        }

        const whereClause = whereConditions.length > 0
            ? `WHERE ${whereConditions.join(' AND ')}`
            : '';

        return { whereClause, params, hasFilter: whereConditions.length > 0 };
    }

    async scanRowsForStats(whereClause, params) {
        const [rows, genres] = await Promise.all([
            this.db.all(`SELECT id, tags, publisher, videolist, subtitle_url FROM movies ${whereClause}`, params),
            getGenres()
        ]);

        let downloadedIds = new Set();
        try {
            const dlRows = await this.db.all(`SELECT DISTINCT movie_id FROM download_list WHERE movie_id IS NOT NULL`);
            downloadedIds = new Set(dlRows.map(r => r.movie_id));
        } catch {}

        const { nameToCanonical, allGenreKeys } = getGenreLookup(genres);

        const tagCountMap = new Map();
        const publisherMap = new Map();
        const resourceStats = { ed2k: 0, magnet: 0, subtitle: 0, downloaded: 0 };

        for (const row of rows) {
            if (row.tags) {
                const seen = new Set();
                for (const raw of String(row.tags).split(',')) {
                    const token = raw.trim();
                    if (!token) continue;
                    const canonicalKey = nameToCanonical.get(token.toLowerCase());
                    seen.add(canonicalKey || token);
                }
                for (const t of seen) {
                    tagCountMap.set(t, (tagCountMap.get(t) || 0) + 1);
                }
            }

            if (row.publisher) {
                publisherMap.set(row.publisher, (publisherMap.get(row.publisher) || 0) + 1);
            }

            const vlist = row.videolist ? String(row.videolist).toLowerCase() : '';
            if (vlist.includes('ed2k://')) resourceStats.ed2k++;
            if (vlist.includes('magnet:?')) resourceStats.magnet++;
            if (row.subtitle_url) resourceStats.subtitle++;
            if (downloadedIds.has(row.id)) resourceStats.downloaded++;
        }

        const existingTags = [];
        const tagCounts = {};
        for (const key of allGenreKeys) {
            const cnt = tagCountMap.get(key) || 0;
            tagCounts[key] = cnt;
            if (cnt > 0) existingTags.push({ tag: key, count: cnt });
        }

        const publishers = Array.from(publisherMap.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count);

        return {
            total: rows.length,
            existingTags,
            tagCounts,
            publishers,
            resourceStats
        };
    }

    async getBaseFacets() {
        const cached = getBaseFacetsMemoryCache();
        if (cached) return cached;

        const persisted = await loadBaseFacetsFromDB(this.db);
        if (persisted) {
            setBaseFacetsMemoryCache(persisted);
            return persisted;
        }

        const stats = await this.scanRowsForStats('', []);
        setBaseFacetsMemoryCache(stats);
        await saveBaseFacetsToDB(this.db, stats);
        return stats;
    }

    async computeFacets(options, whereClause, params, hasFilter) {
        const baseStats = await this.getBaseFacets();

        if (!hasFilter) {
            return baseStats;
        }

        const cacheKey = `${whereClause}::${JSON.stringify(params)}`;
        const lastCache = getLastFilterCache();
        if (lastCache.cacheKey === cacheKey && lastCache.stats) {
            return lastCache.stats;
        }

        const mainStats = await this.scanRowsForStats(whereClause, params);

        let publishers = mainStats.publishers;
        let resourceStats = mainStats.resourceStats;

        if (options.publisher) {
            const noPub = await this.buildWhereClause({ ...options, publisher: '' });
            if (!noPub.hasFilter) {
                publishers = baseStats.publishers;
            } else {
                publishers = await this.db.all(
                    `SELECT publisher AS name, COUNT(*) AS count FROM movies ${noPub.whereClause} AND publisher IS NOT NULL AND publisher != '' GROUP BY publisher ORDER BY count DESC`,
                    noPub.params
                );
            }
        }

        if (Array.isArray(options.resources) && options.resources.length > 0) {
            const noRes = await this.buildWhereClause({ ...options, resources: [] });
            if (!noRes.hasFilter) {
                resourceStats = baseStats.resourceStats;
            } else {
                const resStats = await this.scanRowsForStats(noRes.whereClause, noRes.params);
                resourceStats = resStats.resourceStats;
            }
        }

        const stats = {
            total: mainStats.total,
            existingTags: mainStats.existingTags,
            tagCounts: mainStats.tagCounts,
            publishers,
            resourceStats
        };

        setLastFilterCache(cacheKey, stats);
        return stats;
    }

    async getVideos(options = {}) {
        const {
            page = 1,
            pageSize = 20,
            sortBy = 'created_at',
            sortOrder = 'DESC',
            withFacets = true
        } = options;

        const offset = (page - 1) * pageSize;
        const { whereClause, params, hasFilter } = await this.buildWhereClause(options);

        const validSortColumns = ['num', 'title', 'releasedate', 'rating', 'created_at', 'random', 'file_size'];
        let sortColumn = validSortColumns.includes(sortBy) ? sortBy : 'created_at';
        let sortDirection = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

        let orderByClause = '';
        if (sortColumn === 'random') {
            orderByClause = `ORDER BY RANDOM()`;
        } else if (sortColumn === 'created_at') {
            orderByClause = `ORDER BY COALESCE(created_at, '') ${sortDirection}, id ${sortDirection}`;
        } else {
            orderByClause = `ORDER BY ${sortColumn} ${sortDirection}`;
        }

        try {
            const dataQuery = `
                SELECT * FROM movies
                                  ${whereClause}
                    ${orderByClause}
                LIMIT ? OFFSET ?
            `;

            const [rawData, facets] = await Promise.all([
                this.db.all(dataQuery, [...params, pageSize, offset]),
                withFacets
                    ? this.computeFacets(options, whereClause, params, hasFilter)
                    : Promise.resolve(null)
            ]);
            const data = Array.isArray(rawData) ? rawData.map(resolveLocalMoviePaths) : rawData;

            const total = facets ? facets.total : await getQueryCount(whereClause, params, this.db);
            const totalPages = Math.ceil(total / pageSize);

            return {
                success: true,
                data,
                facets,
                pagination: {
                    currentPage: page,
                    pageSize: pageSize,
                    total,
                    totalPages,
                    hasNext: page < totalPages,
                    hasPrev: page > 1
                }
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                data: [],
                facets: null,
                pagination: null
            };
        }
    }

    async close() {
        this.db = null;
    }
}

export async function getMovie(id) {
    const sql = buildOrderedQuery('movies', id);
    const db = await databaseService.connect();
    const row = await db.get(sql);
    return resolveLocalMoviePaths(row);
}

export function buildOrderedQuery(tableName, ids, idColumn = "id") {
    if (!ids || ids.length === 0) {
        throw new Error("ids cannot be empty");
    }

    const values = ids
        .map((id, index) => `(${id}, ${index + 1})`)
        .join(",\n        ");

    return `
        WITH order_list(${idColumn}, ord) AS (
            VALUES
                ${values}
        )
        SELECT *
        FROM ${tableName}
                 JOIN order_list USING(${idColumn})
        ORDER BY ord;
    `;
}
