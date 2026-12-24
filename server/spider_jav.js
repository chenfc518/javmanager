import https from 'node:https';
import http from 'node:http';
import zlib from 'node:zlib';
import fs from 'node:fs';
import * as cheerio from 'cheerio';
import {extractAVCodes} from "./utils/av_utils.js";
import {EXTRAFANART_RULE, MAKER_EXTRA_RULES, MAKER_RULES, MAKER_RULES2, MAKER_RULES_2} from "./utils/av_config.js";
import { setMaxListeners } from 'node:events';
import {convertTagsToGenre, getTagToGenreKeyMap, javdbCookieFilePath} from "./utils/common.js";
import path from 'node:path';

// 延时函数，防止请求过快被封 IP
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 稳健的网页 HTML 请求器（内置模块、支持重定向、自动解压 gzip/br、抗证书异常）
 */
function fetchHtml(url, timeoutMs = 15000, maxRedirects = 3) {
    return new Promise((resolve, reject) => {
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
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,ja;q=0.7',
                    'Accept-Encoding': 'gzip, deflate, br',
                    'Referer': `${urlObj.protocol}//${urlObj.host}/`,
                    // 如果抓需要年龄验证的站点（如 DMM），可按需加上 Cookie：
                    // 'Cookie': 'age_check_done=1',
                    'Connection': 'keep-alive',
                },
                rejectUnauthorized: false,
            };

            const req = client.get(options, (res) => {
                // 处理 301 / 302 重定向
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    res.resume();
                    if (maxRedirects <= 0) return reject(new Error('重定向次数过多'));
                    const nextUrl = new URL(res.headers.location, url).toString();
                    return fetchHtml(nextUrl, timeoutMs, maxRedirects - 1).then(resolve).catch(reject);
                }

                if (res.statusCode !== 200) {
                    res.resume();
                    return reject(new Error(`HTTP 状态码异常: ${res.statusCode}`));
                }

                // 自动处理 gzip / deflate / br 压缩响应，防止乱码
                const encoding = res.headers['content-encoding'];
                let stream = res;
                if (encoding === 'gzip') {
                    stream = res.pipe(zlib.createGunzip());
                } else if (encoding === 'deflate') {
                    stream = res.pipe(zlib.createInflate());
                } else if (encoding === 'br') {
                    stream = res.pipe(zlib.createBrotliDecompress());
                }

                const chunks = [];
                stream.on('data', (chunk) => chunks.push(chunk));
                stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
                stream.on('error', reject);
            });

            req.setTimeout(timeoutMs, () => {
                req.destroy();
                reject(new Error('请求超时'));
            });

            req.on('error', reject);
        } catch (err) {
            reject(err);
        }
    });
}

export function buildFullContentId(rawCode, Rules) {
    if (!rawCode || typeof rawCode !== 'string') {
        throw new Error('请输入有效的番号字符串');
    }

    // 1. 清理空格并转大写，提取：[可选自带数字前缀] + [字母系列] + [数字编号] + [可选尾部字母]
    const cleaned = rawCode.trim().toUpperCase();
    const match = cleaned.match(/^(\d+)?([A-Z]+)[-\s_]*(\d+)([A-Z]*)$/);

    if (!match) {
        throw new Error(`无法解析的番号格式: ${rawCode}`);
    }
    Rules = Rules || MAKER_RULES;
    const [, inlinePrefix = '', series, numberStr, explicitSuffix = ''] = match;

    // 2. 获取对应厂牌的配置规则，未知厂牌使用默认配置
    const rule = Rules[series] || {
        prefix: '',
        padLength: 5,
        defaultSuffix: '',
    };

    // 如果输入自带了数字前缀（如 '118ABW-123' 或 '200GANA-2800'），优先使用自带的；否则查字典
    const finalPrefix = inlinePrefix || rule.prefix;
    const seriesLower = series.toLowerCase();
    const finalSuffix = (explicitSuffix || rule.defaultSuffix).toLowerCase();

    // 3. 数字部分补零（注意：如果数字本身已超过目标长度，如 2800 补 5 位 -> 02800）
    const paddedNumber = numberStr.padStart(rule.padLength, '0');

    // 4. 拼接首选完整 ID
    const primaryId = `${finalPrefix}${seriesLower}${paddedNumber}${finalSuffix}`;

    // 5. 生成高概率备选候选列表（去重），方便你后续直接拿去并发探测
    const candidates = new Set([primaryId]);

    // 备选 A：去掉后缀的版本（应对如 IBW 某些作品没有 'z' 的情况）
    if (finalSuffix) {
        candidates.add(`${finalPrefix}${seriesLower}${paddedNumber}`);
    }
    // 备选 B：不补零（保留原始数字长度，常见于部分老片，如 abp123）
    candidates.add(`${finalPrefix}${seriesLower}${numberStr}${finalSuffix}`);
    // 备选 C：无平台前缀版本（应对厂牌更换发行渠道的情况）
    if (finalPrefix) {
        candidates.add(`${seriesLower}${paddedNumber}${finalSuffix}`);
    }

    return {
        raw: rawCode,
        primaryId,
        candidates: Array.from(candidates),
    };
}

// 单条 URL 底层检测（始终返回 true / false）
const checkSingleValid = (url, maxRedirects = 3, signal) => {
    return new Promise((resolve) => {
        if (signal?.aborted) {
            return resolve(false);
        }

        let req = null;
        let settled = false;

        const finish = (result) => {
            if (settled) return;
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            resolve(result);
        };

        const onAbort = () => {
            if (req) req.destroy();
            finish(false);
        };

        signal?.addEventListener('abort', onAbort, { once: true });

        try {
            const urlObj = new URL(url);
            const isHttp = urlObj.protocol === 'http:';
            const client = isHttp ? http : https;

            req = client.request({
                hostname: urlObj.hostname,
                port: urlObj.port || (isHttp ? 80 : 443),
                path: urlObj.pathname + urlObj.search,
                method: 'HEAD',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                    'Referer': `${urlObj.protocol}//${urlObj.host}/`,
                    'Cookie': 'age_check_done=1',
                    'Connection': 'keep-alive'
                },
                rejectUnauthorized: false
            }, (res) => {
                // console.log(url,res.statusCode);
                if (signal?.aborted || settled) {
                    res.resume();
                    return finish(false);
                }

                // 拦截 301/302 重定向到 now_printing 占位图
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    res.resume();
                    const location = res.headers.location;
                    if (/now_?printing|no_image|dummy/i.test(location) || maxRedirects <= 0) {
                        return finish(false);
                    }
                    const nextUrl = new URL(location, url).toString();
                    signal?.removeEventListener('abort', onAbort);
                    settled = true;
                    return checkSingleValid(nextUrl, maxRedirects - 1, signal).then(resolve);
                }

                if (res.statusCode !== 200) {
                    res.resume();
                    return finish(false);
                }

                // 拦截直接就地返回 200 的空白小图
                const len = parseInt(res.headers['content-length'] || '0', 10);
                res.resume();

                if (len > 0 && len < 20000) {
                    return finish(false);
                }

                finish(true);
            });

            req.setTimeout(4000, () => {
                req.destroy();
                finish(false);
            });

            req.on('error', () => finish(false));
            req.end();
        } catch {
            finish(false);
        }
    });
};

/**
 * 统一检测方法：支持传单个 URL 或 URL 数组
 * - 传单个 URL：返回 Promise<boolean>
 * - 传 URL 数组：等所有 URL 检测完毕后，返回有效的 URL 数组 Promise<string[]>
 */
const checkValid = async (urlOrUrls, maxRedirects = 3, signal) => {
    // 1. 传入数组：去重后并发检测全部，返回通过验证的 URL 列表
    if (Array.isArray(urlOrUrls)) {
        const list = Array.from(new Set(urlOrUrls)).filter(
            (u) => typeof u === 'string' && u.trim()
        );
        if (list.length === 0 || signal?.aborted) return [];

        if (signal) {
            try {
                setMaxListeners(Math.max(100, list.length + 5), signal);
            } catch {}
        }

        const results = await Promise.all(
            list.map(async (targetUrl) => {
                const ok = await checkSingleValid(targetUrl, maxRedirects, signal);
                return ok ? targetUrl : null;
            })
        );

        return results.filter(Boolean);
    }

    // 2. 传入单个 URL：返回 boolean
    if (typeof urlOrUrls === 'string' && urlOrUrls.trim()) {
        return checkSingleValid(urlOrUrls, maxRedirects, signal);
    }

    return false;
};

/**
 * 传入已验证好的番号，直接抓取 Jav321 详情页的所有视频截图（不限图片域名）
 * @param {string} code - 已验证的番号/ID，例如 'ddh021'
 * @returns {Promise<string[]>} - 返回截图 URL 数组
 */
export async function getJav321Screenshots(code) {
    const targetUrl = `https://www.jav321.com/video/${code}`;

    try {
        const html = await fetchHtml(targetUrl);
        const $ = cheerio.load(html);
        const ogImage = ($('meta[property="og:image"]').attr('content') || '').trim();

        const getImgUrl = ($img) => {
            const raw = ($img.attr('data-src') || $img.attr('data-original') || $img.attr('src') || '').trim();
            if (!raw || raw.startsWith('data:')) return '';
            try {
                return new URL(raw, targetUrl).toString();
            } catch {
                return '';
            }
        };

        const isNotScreenshot = (imgUrl) => {
            if (!imgUrl) return true;
            if (ogImage && imgUrl === ogImage) return true;
            // 排除 GIF 动图广告、SVG 图标
            if (/\.(?:gif|svg)(?:\?.*)?$/i.test(imgUrl)) return true;
            // 排除封面图（DMM 的 pl/ps/pt/pr，MGStage 的 pb_e_/pb_t1_）
            if (/(?:pl|ps|pt|pr)\.(?:jpg|jpeg|png|webp)(?:\?.*)?$/i.test(imgUrl)) return true;
            if (/\/pb_[et]\d*_/i.test(imgUrl)) return true;
            // 排除站内图标/logo/横幅
            if (/\/(?:logo|icon|avatar|banner|ad|btn)/i.test(imgUrl)) return true;
            return false;
        };

        // 策略 A：优先提取 /snapshot/ 包裹的剧照
        const snapshotSet = new Set();
        $('a[href*="/snapshot/"] img').each((_, el) => {
            const imgUrl = getImgUrl($(el));
            if (!isNotScreenshot(imgUrl)) {
                snapshotSet.add(imgUrl);
            }
        });

        if (snapshotSet.size > 0) {
            return Array.from(snapshotSet);
        }

        // 策略 B：主体区兜底（排除主封面、广告外链、/video/ 推荐图）
        const fallbackSet = new Set();
        const firstMainCover = getImgUrl($('.panel-body .row .col-md-3 img').first());

        $('.panel-body img').each((_, el) => {
            const $el = $(el);
            const imgUrl = getImgUrl($el);
            if (!imgUrl || imgUrl === firstMainCover || isNotScreenshot(imgUrl)) {
                return;
            }

            const $parentLink = $el.closest('a');
            if ($parentLink.length > 0) {
                const href = ($parentLink.attr('href') || '').trim();
                const isSafeLink =
                    href === '#' ||
                    href.startsWith('javascript:') ||
                    href.includes('/snapshot/') ||
                    /\.(?:jpg|jpeg|png|webp)(?:\?.*)?$/i.test(href);

                if (!isSafeLink) return;
            }

            fallbackSet.add(imgUrl);
        });

        return Array.from(fallbackSet);
    } catch (err) {
        console.warn(`抓取 Jav321 截图失败 [${code}]:`, err.message);
        return [];
    }
}

/**
 * 内部辅助：并发探测一组封面 URL，命中任意一个立刻返回并取消其余请求；全失败返回 null
 */
async function raceValidCoverUrl(urls) {
    const uniqueUrls = Array.from(new Set(urls)).filter(Boolean);
    if (uniqueUrls.length === 0) return null;

    const controller = new AbortController();
    setMaxListeners(Math.max(50, uniqueUrls.length + 5), controller.signal);

    const tasks = uniqueUrls.map(async (targetUrl) => {
        const ok = await checkValid(targetUrl, 3, controller.signal);
        if (!ok) {
            throw new Error('INVALID_URL');
        }
        return targetUrl;
    });

    try {
        const hitUrl = await Promise.any(tasks);
        controller.abort(); // 命中即销毁其它还在等的请求
        return hitUrl;
    } catch {
        controller.abort(); // 全部失败，安全返回 null
        return null;
    }
}

/**
 * 传入番号，并发探测并返回最先命中的高清封面 URL
 * @param {string} code - 番号，例如 'FSDSS-985'
 * @returns {Promise<string|null>} - 找到返回有效图片 URL，找不到返回 null
 */
export async function getDmmCoverUrl(code) {
    if (!code || typeof code !== 'string') return null;
    const codes = extractAVCodes(code);

    if (!codes[0]) {
        return null;
    }

    // 1. 解析番号字母与数字
    const match = codes[0].trim().toUpperCase().match(/^([A-Z]+)[-_]?([0-9]+)$/);
    if (!match) return null;

    const alpha = match[1].toLowerCase();
    const numInt = parseInt(match[2], 10);
    // const lowCodeNo_ = alpha + numInt;

    const obj = buildFullContentId(codes[0]);
    const rule = MAKER_RULES[alpha.toUpperCase()] || { prefix: '', padLength: 3, defaultSuffix: '' };
    const rule2 = MAKER_RULES_2[alpha.toUpperCase()] || { prefix: '', padLength: 3, defaultSuffix: '' };
    const candidateUrls = [];
    const candidateCids = obj.candidates;
    const num3d = String(numInt).padStart(3,'0');
    let temp;
    for (const cid of candidateCids) {
        candidateUrls.push(`https://images.javtrailers.com/digital/video/${cid}/${cid}pl.w800.webp`);
    }

    for (const cid of candidateCids) {
        candidateUrls.push(`https://pics.dmm.co.jp/digital/video/${cid}/${cid}pl.jpg`);
    }

    for (let i = 2; i <= 5; i++) {
        temp = `${rule2.prefix||''}${alpha+String(numInt).padStart(i,'0')}${rule2.defaultSuffix || ''}`;
        candidateUrls.push(`https://pics.dmm.co.jp/mono/movie/adult/${temp}/${temp}pl.jpg`);
    }

    // temp = `${rule2.prefix||''}${alpha+String(numInt).padStart(4,'0')}${rule2.defaultSuffix || ''}`;
    // candidateUrls.push(`https://pics.dmm.co.jp/mono/movie/adult/${temp}/${temp}pl.jpg`);
    // temp = `${rule2.prefix||''}${alpha+String(numInt).padStart(5,'0')}${rule2.defaultSuffix || ''}`;
    // candidateUrls.push(`https://pics.dmm.co.jp/mono/movie/adult/${temp}/${temp}pl.jpg`);

    // console.log(candidateUrls)
    for (const cid of candidateCids) {
        candidateUrls.push(`https://pics.pornfhd.com/mono/movie/adult/${cid}/${cid}pl.jpg`);
    }

    for (const cid of candidateCids) {
        candidateUrls.push(`https://pics.dmm.co.jp/digital/amateur/${cid}/${cid}jp.jpg`);
    }
    candidateUrls.push(`https://pics.dmm.co.jp/digital/amateur/${alpha}${num3d}/${alpha}${num3d}jp.jpg`);
    candidateUrls.push(`https://d.surrit.com/${codes[0].toLowerCase()}/cover-n.jpg`);

    if (MAKER_RULES2[alpha.toUpperCase()]) {
        const arr = MAKER_RULES2[alpha.toUpperCase()];
        for (let i = 0; i < arr.length; i++) {
            const fn = arr[i];
            candidateUrls.push(fn(code, alpha, numInt));
        }
    }
    // console.log(candidateUrls)
    // ================= 第一轮：探测主图库列表 =================
    const hitUrl = await raceValidCoverUrl(candidateUrls);
    if (hitUrl) {
        return hitUrl;
    }

    // ================= 第二轮：第一轮没获取到，清空后查找其它备选地址 =================
    candidateUrls.length = 0;
    candidateUrls.push(`https://cf.javfree.me/HLIC/${rule.prefix}${codes[0]}.jpg`);
    candidateUrls.push(`https://cf.javfree.me/HLIC/${codes[0].toUpperCase()}.jpg`);
    candidateUrls.push(`https://cf.javfree.me/HLIC/${alpha}${numInt}.jpg`);
    candidateUrls.push(`https://cf.javfree.me/HLIC/${codes[0]}_0.jpg`);
    // console.log(candidateUrls);
    return await raceValidCoverUrl(candidateUrls);
}


/**
 * 内部辅助：并发探测候选列表（支持单个 URL 字符串 和 [a, b] URL 数组）
 * 任意一项成功立刻返回并取消其它在途请求
 */
async function raceExtraCandidates(candidates) {
    if (!candidates || candidates.length === 0) return null;

    const controller = new AbortController();
    const totalCount = candidates.reduce(
        (sum, item) => sum + (Array.isArray(item) ? item.length : 1),
        0
    );
    setMaxListeners(Math.max(50, totalCount + 5), controller.signal);

    const tasks = candidates.map(async (item) => {
        const res = await checkValid(item, 3, controller.signal);

        if (Array.isArray(item)) {
            if (!res || res.length === 0) {
                throw new Error('INVALID_GROUP');
            }
            return res;
        } else {
            if (!res) {
                throw new Error('INVALID_URL');
            }
            return item;
        }
    });

    try {
        const winner = await Promise.any(tasks);
        controller.abort();
        return winner;
    } catch {
        controller.abort();
        return null;
    }
}

export async function getExtraFanart(code) {
    if (!code || typeof code !== 'string') return null;

    const codes = extractAVCodes(code);
    // console.log(codes)
    if (!codes[0]) {
        return null;
    }

    const match = codes[0].trim().toUpperCase().match(/^([A-Z]+)[-_]?([0-9]+)$/);
    if (!match) return null;

    const alpha = match[1].toLowerCase();
    const numInt = parseInt(match[2], 10);

    const cleanCode = codes[0].trim();
    const code2 = cleanCode.replace('-', '');
    const code3 = code2.toLowerCase();
    const num2d = String(numInt).padStart(2, '0');

    let tempCode = '';
    const rule = MAKER_RULES[alpha.toUpperCase()];
    if (rule) {
        tempCode = `${rule.prefix}${alpha.toUpperCase()}-${String(numInt).padStart(rule.padLength, '0')}`;
    }

    // console.log(cleanCode)
    // ================= 第一轮：先并发找去码版 (-demosaic) =================
    const demosaicCandidates = [
        buildJavFreeURL(cleanCode,'-demosaic.jpeg'), //ABP-001-demosaic
        buildJavFreeURL((rule?.prefix || '')+cleanCode,'-demosaic.jpeg'), //1ABP-001-demosaic
        buildJavFreeURL(cleanCode,'-demosaic.ltx.jpeg'), //ABP-001-demosaic
        buildJavFreeURL(cleanCode.toLowerCase(),'-demosaic.jpeg'), //abp-001-demosaic
        buildJavFreeURL(code2,'-demosaic.jpeg'),    //ABP001-demosaic
        buildJavFreeURL(code3,'-demosaic.jpeg'),    //abp001-demosaic
        buildJavFreeURL(alpha.toUpperCase() + '-' + num2d,'-1080p.jpeg'),
    ];
    // console.log(demosaicCandidates);
    if (tempCode) {
        demosaicCandidates.unshift(`https://cf.javfree.me/HLIC/${tempCode}-demosaic.jpeg`);
    }

    const demosaicResult = await raceExtraCandidates(Array.from(new Set(demosaicCandidates)));
    if (demosaicResult) {
        return demosaicResult; // 去码版命中，直接返回！
    }

    // ================= 第二轮：去码版没找到，再并发找原版 =================
    const candidateUrls = [];
    let extraRules;
    if((extraRules=EXTRAFANART_RULE[alpha.toUpperCase()])) {
        for (const rl of extraRules) {
            const _arr = rl(codes[0], alpha, numInt);
            // for (let idx = 1; idx <= 20; idx++){
            //     _arr.push(rl(codes[0], alpha, numInt, idx));
            // }
            candidateUrls.push(_arr);
        }
    }

    // console.log(candidateUrls, alpha.toUpperCase())

    const codeA = `${cleanCode}a`;
    const codeB = `${cleanCode}b`;
    const code3A = `${code3}a`;
    const code3B = `${code3}b`;
    const code3C = `${code3}c`;
    const abUrls = [];
    // 大写 ABP-001a.jpeg / ABP-001b.jpeg 组合
    abUrls.push([buildJavFreeURL(codeA), buildJavFreeURL(codeB)]);
    abUrls.push([buildJavFreeURL(codeA,'-720p.jpeg'), buildJavFreeURL(codeB,'-720p.jpeg')]);
    // 小写 abp-001a.jpeg / abp-001b.jpeg 组合
    abUrls.push([buildJavFreeURL(codeA.toLowerCase()), buildJavFreeURL(codeB.toLowerCase())]);
    abUrls.push([buildJavFreeURL(code3A), buildJavFreeURL(code3B), buildJavFreeURL(code3C)]);

    const abResult = await raceExtraCandidates(Array.from(new Set(abUrls)));
    // console.log(abUrls);
    if (abResult) {
        return abResult; // 去码版命中，直接返回！
    }

    //根据av_config中配置的规则来匹配
    if (tempCode) {
        candidateUrls.push(buildJavFreeURL(tempCode, '-1080p.jpeg'));
    }

    candidateUrls.push(buildJavFreeURL(cleanCode,'.jpeg'));                  //ABP-001.jpeg
    candidateUrls.push(buildJavFreeURL(cleanCode.toLowerCase(),'.jpeg'));    //abp-001.jpeg
    candidateUrls.push(buildJavFreeURL(cleanCode,'-1080p.jpeg'));            //ABP-001-1080p.jpeg
    candidateUrls.push(buildJavFreeURL(cleanCode, '-1088p.jpeg'));           //ABP-001-1088p.jpeg



    candidateUrls.push([
        buildJavFreeURL(cleanCode,'a-1080p.jpeg'),
        buildJavFreeURL(cleanCode,'b-1080p.jpeg'),
        buildJavFreeURL(cleanCode,'c-1080p.jpeg'),
        buildJavFreeURL(cleanCode,'d-1080p.jpeg')]);

    candidateUrls.push(buildJavFreeURL(code3));                          //abp001.jpeg
    candidateUrls.push(buildJavFreeURL(code2));                          //ABP001.jpeg
    candidateUrls.push(buildJavFreeURL(cleanCode,'-720p.jpeg'));    //ABP-001-720p.jpeg
    candidateUrls.push(buildJavFreeURL(cleanCode,'-1080p60fps.jpeg'));
    candidateUrls.push(buildJavFreeURL(cleanCode,'-4k.h264.jpeg'));
    candidateUrls.push(buildJavFreeURL(cleanCode,'-4k.jpeg'));
    candidateUrls.push(buildJavFreeURL(cleanCode,'-4k60fps.jpeg'));
    // console.log(candidateUrls);
    // 小写 abp001a.jpeg / abp001b.jpeg 组合
    //https://images.javtrailers.com/digital/video/60xv00986/60xv00986jp-1.b800.webp
    candidateUrls.push(
        [
            buildJavFreeURL(code3,'a.jpg'),
            buildJavFreeURL(code3,'b.jpg'),
            buildJavFreeURL(code3,'c.jpg'),
            buildJavFreeURL(code3,'d.jpg'),
            buildJavFreeURL(code3,'e.jpg'),
            buildJavFreeURL(code3,'f.jpg'),
            buildJavFreeURL(code3,'g.jpg'),
            buildJavFreeURL(code3,'h.jpg')
        ]
    );

    candidateUrls.push(
        [
            buildJavFreeURL(cleanCode,'a.jpg'),
            buildJavFreeURL(cleanCode,'b.jpg'),
            buildJavFreeURL(cleanCode,'c.jpg'),
            buildJavFreeURL(cleanCode,'d.jpg'),
            buildJavFreeURL(cleanCode,'e.jpg'),
            buildJavFreeURL(cleanCode,'f.jpg'),
            buildJavFreeURL(cleanCode,'g.jpg'),
            buildJavFreeURL(cleanCode,'h.jpg')
        ]
    );

    let result = await raceExtraCandidates(candidateUrls);

    if(result) {
        return result;
    }
    let dmmUrls = getImageLinkByType('DMM', codes[0], alpha, numInt);
    result = await raceExtraCandidates([dmmUrls]);

    if(result) {
        return result;
    }

    dmmUrls = getImageLinkByType('DMM', code3, alpha, numInt);
    result = await raceExtraCandidates([dmmUrls]);

    // console.log(dmmUrls);
    if(result) {
        return result;
    }

    const javtrailersUrls = getImageLinkByType('JAVT', codes[0], alpha, numInt);
    result = await raceExtraCandidates([javtrailersUrls]);

    // return result;

    if(result) {
        return result;
    }

    dmmUrls = getImageLinkByType('MFCS', codes[0], alpha, numInt);
    result = await raceExtraCandidates([dmmUrls]);

    // if(result) {
    //     return result;
    // }
    return result;
}

function getImageLinkByType(type, code, alpha, numInt, count = 21) {
    count = count || 21;
    return EXTRAFANART_RULE[type][0](code, alpha, numInt, count);
}

const JAVBUS_BASE_URL = 'https://www.javbus.com';
const JAV321_BASE_URL = 'https://www.jav321.com';

let javdbCooldownUntil = 0;

// ================= 1. 通用 HTTP/HTTPS 请求器 =================
function requestHtml(
    url,
    { method = 'GET', body = null, cookie = '', timeoutMs = 15000, maxRedirects = 5 } = {}
) {
    return new Promise((resolve, reject) => {
        try {
            const urlObj = new URL(url);
            const headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'zh-TW,zh;q=0.9,ja;q=0.8,en;q=0.7',
                'Accept-Encoding': 'gzip, deflate, br',
                'Referer': `${urlObj.protocol}//${urlObj.host}/`,
                'Connection': 'keep-alive',
            };

            if (cookie) headers['Cookie'] = cookie;
            if (method === 'POST' && body) {
                headers['Content-Type'] = 'application/x-www-form-urlencoded';
                headers['Content-Length'] = Buffer.byteLength(body);
            }

            const req = https.request({
                hostname: urlObj.hostname,
                port: 443,
                path: urlObj.pathname + urlObj.search,
                method,
                headers,
                rejectUnauthorized: false,
            }, (res) => {
                // 处理 301/302/303 重定向（POST 遇到跳转后自动切为 GET）
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    res.resume();
                    if (maxRedirects <= 0) return reject(new Error('重定向次数过多'));
                    const nextUrl = new URL(res.headers.location, url).toString();
                    return requestHtml(nextUrl, {
                        method: 'GET',
                        body: null,
                        cookie,
                        timeoutMs,
                        maxRedirects: maxRedirects - 1,
                    }).then(resolve).catch(reject);
                }

                if (res.statusCode !== 200) {
                    res.resume();
                    return reject(new Error(`HTTP ${res.statusCode}`));
                }

                const encoding = res.headers['content-encoding'];
                let stream = res;
                if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
                else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
                else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());

                const chunks = [];
                stream.on('data', (c) => chunks.push(c));
                stream.on('end', () => resolve({
                    finalUrl: url,
                    html: Buffer.concat(chunks).toString('utf-8'),
                }));
                stream.on('error', reject);
            });

            req.setTimeout(timeoutMs, () => {
                req.destroy();
                reject(new Error('TIMEOUT'));
            });
            req.on('error', reject);

            if (method === 'POST' && body) req.write(body);
            req.end();
        } catch (err) {
            reject(err);
        }
    });
}

function createEmptyMovieData() {
    return {
        num: '',
        title: '',
        releasedate: '',
        runtime: 0,
        director: '',
        maker: '',
        publisher: '',
        series: '',
        rating: 0,
        ratingCount: 0,
        tags: '',
        genre: '',
        actor: '',
        webfanart: '',
        webextrafanart: '',
        javdb_url: '',
    };
}

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ================= 3. JavBus 抓取方法（有码 + 无码，免登录） =================
export async function getJavbusMovieData(code) {
    if (!code || typeof code !== 'string') return null;

    const cleanCode = code.trim().toUpperCase();
    const parsed = parseAvCode(cleanCode);

    // 1. 生成直连候选 slug（兼容 AJBD-001 / 1start0001 / h_1997ene-002 / h_086spsp-001z / IBW-519z）
    const slugSet = new Set([cleanCode]);
    if (cleanCode.startsWith('IBW') && !cleanCode.endsWith('Z')) {
        slugSet.add(`${cleanCode}z`);
    }
    if (parsed && parsed.series && parsed.num) {
        const num3 = parsed.num.padStart(3, '0');
        const num4 = parsed.num.padStart(4, '0');
        slugSet.add(`${parsed.series}-${num3}`);
        slugSet.add(`${parsed.series}-${num4}`);
        if (parsed.suffix) {
            slugSet.add(`${parsed.series}-${num3}${parsed.suffix}`);
            slugSet.add(`${parsed.series}-${num3}${parsed.suffix.toLowerCase()}`);
        }
        if (parsed.series === 'IBW') {
            slugSet.add(`${parsed.series}-${num3}z`);
        }
    }

    let pageData = null;
    for (const slug of slugSet) {
        try {
            const url = `${JAVBUS_BASE_URL}/${encodeURIComponent(slug)}`;
            const res = await requestHtml(url, { cookie: 'existmag=all; age=verified' });
            if (res.html.includes('class="bigImage"') || res.html.includes('class="info"')) {
                pageData = res;
                break;
            }
        } catch {
            // 继续尝试下一个候选
        }
    }

    // 2. 直连全未命中时，走 JavBus 搜索并用 getAvCodeMatchScore 精准匹配
    if (!pageData) {
        const searchQueries = new Set([cleanCode]);
        if (parsed && parsed.series && parsed.num) {
            searchQueries.add(`${parsed.series}-${parsed.num.padStart(3, '0')}`);
        }

        for (const q of searchQueries) {
            try {
                const searchUrl = `${JAVBUS_BASE_URL}/search/${encodeURIComponent(q)}`;
                const searchRes = await requestHtml(searchUrl, { cookie: 'existmag=all; age=verified' });
                const $s = cheerio.load(searchRes.html);

                let bestScore = 0;
                let bestHref = '';
                $s('a.movie-box').each((_, el) => {
                    const $box = $s(el);
                    const href = ($box.attr('href') || '').trim();
                    const itemCode = $box.find('.photo-info date').first().text().trim();
                    if (!href || !itemCode) return;

                    const score = getAvCodeMatchScore(cleanCode, itemCode);
                    if (score > bestScore) {
                        bestScore = score;
                        bestHref = href;
                        if (score === 3) return false;
                    }
                });

                if (bestHref) {
                    const detailUrl = new URL(bestHref, JAVBUS_BASE_URL).toString();
                    const detailRes = await requestHtml(detailUrl, { cookie: 'existmag=all; age=verified' });
                    if (detailRes.html.includes('class="bigImage"') || detailRes.html.includes('class="info"')) {
                        pageData = detailRes;
                        break;
                    }
                }
            } catch {
                // 继续尝试下一个搜索词
            }
        }
    }

    if (!pageData) return null;

    const $ = cheerio.load(pageData.html);
    const data = createEmptyMovieData();
    data.javdb_url = pageData.finalUrl;

    // 1. 解析信息栏 (.info p)
    $('.info p').each((_, el) => {
        const $p = $(el);
        const headerText = $p.find('.header').first().text().trim();
        if (!headerText) return;

        const fullText = $p.text().replace(headerText, '').replace(/\s+/g, ' ').trim();
        const linkText = $p.find('a').first().text().trim();

        if (headerText.includes('識別碼') || headerText.includes('识别码') || headerText.includes('ID')) {
            data.num = fullText.toUpperCase();
        } else if (headerText.includes('發行日期') || headerText.includes('发行日期') || headerText.includes('Release')) {
            data.releasedate = fullText.replace(/\//g, '-');
        } else if (headerText.includes('長度') || headerText.includes('长度') || headerText.includes('Length')) {
            const m = fullText.match(/(\d+)/);
            if (m) data.runtime = parseInt(m[1], 10);
        } else if (headerText.includes('導演') || headerText.includes('导演') || headerText.includes('Director')) {
            data.director = linkText || fullText;
        } else if (headerText.includes('製作商') || headerText.includes('制作商') || headerText.includes('Studio')) {
            data.maker = linkText || fullText;
        } else if (headerText.includes('發行商') || headerText.includes('发行商') || headerText.includes('Label')) {
            data.publisher = linkText || fullText;
        } else if (headerText.includes('系列') || headerText.includes('Series')) {
            data.series = linkText || fullText;
        }
    });

    if (!data.num) data.num = cleanCode;
    if (!data.publisher && data.maker) data.publisher = data.maker;

    // 2. 类别 tags 与 genre
    const tagSet = new Set();
    $('.info a[href*="/genre/"]').each((_, el) => {
        const t = $(el).text().trim();
        if (t) tagSet.add(t);
    });
    const tagList = Array.from(tagSet);
    data.tags = tagList.join(',');
    data.genre = convertTagsToGenre(tagList);

    // 3. 演员 actor
    const actorSet = new Set();
    $('#avatar-waterfall .star-name, .info a[href*="/star/"]').each((_, el) => {
        const name = $(el).text().trim();
        if (name) actorSet.add(name);
    });
    data.actor = Array.from(actorSet).join(',');

    // 4. 标题
    const rawTitle = $('.container h3').first().text().trim() || $('a.bigImage img').attr('title') || '';
    data.title = rawTitle
        .replace(new RegExp(`^${escapeRegExp(data.num)}\\s*`, 'i'), '')
        .replace(new RegExp(`^${escapeRegExp(cleanCode)}\\s*`, 'i'), '')
        .trim();

    // 5. 封面大图（仅保留 DMM 图床，若是 ps.jpg 自动转为 pl.jpg）
    const coverSrc = $('a.bigImage img').first().attr('src') || $('a.bigImage').first().attr('href') || '';
    if (coverSrc) {
        const fullCoverUrl = new URL(coverSrc, pageData.finalUrl).toString();
        if (isDmmImageUrl(fullCoverUrl)) {
            data.webfanart = upgradeDmmCoverUrl(fullCoverUrl);
        }
    }

    // 6. 不获取 webextrafanart，保持为空字符串
    data.webextrafanart = '';

    // 6. 预览截图
    // const sampleSet = new Set();
    // $('#sample-waterfall a.sample-box').each((_, el) => {
    //     const href = $(el).attr('href');
    //     if (href) {
    //         sampleSet.add(new URL(href, pageData.finalUrl).toString());
    //     }
    // });
    // data.webextrafanart = Array.from(sampleSet).join('|');

    if (!data.title && !data.webfanart) return null;
    return data;
}

// ================= 4. Jav321 抓取方法（有码 + 素人，免登录、不限日本 IP） =================
export async function getJav321MovieData(code) {
    if (!code || typeof code !== 'string') return null;

    const cleanCode = code.trim();
    const directId = cleanCode.replace(/[-_\s]/g, '').toLowerCase();
    if (!directId) return null;

    let pageData = null;

    // 1. 优先尝试直接访问 /video/{id}（像 ddh021 可一步直达）
    try {
        const res = await requestHtml(`${JAV321_BASE_URL}/video/${encodeURIComponent(directId)}`);
        if (res.finalUrl.includes('/video/') && res.html.includes('panel-heading')) {
            pageData = res;
        }
    } catch {
        // 直连未命中（例如带 1 / 118 前缀的番号），走搜索兜底
    }

    // 2. 直连未命中时，走 POST /search
    if (!pageData) {
        const parsed = parseAvCode(cleanCode);
        const searchTerms = new Set([cleanCode]);
        if (parsed && parsed.series && parsed.num) {
            searchTerms.add(`${parsed.series}-${parsed.num.padStart(3, '0')}`);
        }

        for (const term of searchTerms) {
            try {
                const searchRes = await requestHtml(`${JAV321_BASE_URL}/search`, {
                    method: 'POST',
                    body: `sn=${encodeURIComponent(term)}`,
                });

                if (searchRes.finalUrl.includes('/video/') && searchRes.html.includes('panel-heading')) {
                    pageData = searchRes;
                    break;
                }

                const $s = cheerio.load(searchRes.html);
                let bestScore = 0;
                let bestHref = '';
                $s('a[href*="/video/"]').each((_, el) => {
                    const href = ($s(el).attr('href') || '').trim();
                    const slugMatch = href.match(/\/video\/([^/?#]+)/i);
                    if (!slugMatch) return;

                    const videoSlug = slugMatch[1];
                    const score = getAvCodeMatchScore(cleanCode, videoSlug);
                    if (score > bestScore) {
                        bestScore = score;
                        bestHref = href;
                        if (score === 3) return false; // 完全匹配直接终止
                    }
                });

                if (bestHref) {
                    const detailUrl = new URL(bestHref, JAV321_BASE_URL).toString();
                    pageData = await requestHtml(detailUrl);
                    break;
                }
            } catch (err) {
                console.warn(`Jav321 搜索失败 [${term}]:`, err.message);
            }
        }
    }

    if (!pageData || !pageData.html) return null;

    const $ = cheerio.load(pageData.html);
    const data = createEmptyMovieData();
    data.javdb_url = pageData.finalUrl;

    // 1. 标题（剔除 <small> 里的番号和日期）
    const $h3 = $('.panel-heading h3').first().clone();
    $h3.find('small').remove();
    data.title = $h3.text().trim();

    // 2. 封面大图（若拿到的是 DMM 的 ps.jpg，自动升级为 pl.jpg）
    const ogImage = ($('meta[property="og:image"]').attr('content') || '').trim();
    const panelCover = ($('.panel-body .row .col-md-3 img').first().attr('src') || '').trim();
    const rawCover = ogImage || panelCover;
    if (rawCover && !rawCover.startsWith('data:')) {
        const fullCoverUrl = new URL(rawCover, pageData.finalUrl).toString();
        data.webfanart = upgradeDmmCoverUrl(fullCoverUrl);
    }

    // 3. 解析右侧信息区 (.panel-body .row .col-md-9 里的 <b>Label</b>: Value <br>)
    const $info = $('.panel-body .row .col-md-9').first();
    $info.find('b').each((_, bEl) => {
        const label = $(bEl).text().trim();
        if (!label) return;

        // 收集当前 <b> 后直到下一个 <br> 或 <b> 为止的所有节点
        const links = [];
        const textParts = [];
        let node = bEl.nextSibling;

        while (node) {
            if (node.type === 'tag' && (node.name === 'br' || node.name === 'b')) {
                break;
            }
            if (node.type === 'text') {
                textParts.push(node.data);
            } else if (node.type === 'tag') {
                const $n = $(node);
                if (node.name === 'a') {
                    const t = $n.text().trim();
                    if (t) links.push(t);
                } else {
                    $n.find('a').each((_, aEl) => {
                        const t = $(aEl).text().trim();
                        if (t) links.push(t);
                    });
                    textParts.push($n.text());
                }
            }
            node = node.nextSibling;
        }

        const valText = textParts
            .join(' ')
            .replace(/^[\s:：]+/, '')
            .replace(/\s+/g, ' ')
            .trim();

        if (label.includes('品番')) {
            data.num = (links[0] || valText).toUpperCase();
        } else if (label.includes('配信開始日') || label.includes('発売日') || label.includes('发行日期')) {
            if (!data.releasedate) {
                data.releasedate = valText.replace(/\//g, '-');
            }
        } else if (label.includes('収録時間') || label.includes('时长')) {
            const m = valText.match(/(\d+)/);
            if (m) data.runtime = parseInt(m[1], 10);
        } else if (label.includes('監督') || label.includes('导演')) {
            data.director = links[0] || valText;
        } else if (label.includes('メーカー') || label.includes('制作商')) {
            data.maker = links[0] || valText;
        } else if (label.includes('レーベル') || label.includes('发行商')) {
            data.publisher = links[0] || valText;
        } else if (label.includes('シリーズ') || label.includes('系列')) {
            data.series = links[0] || valText;
        } else if (label.includes('出演者') || label.includes('演员')) {
            data.actor = (links.length > 0 ? links : valText.split(/\s+/).filter(Boolean)).join(',');
        } else if (label.includes('ジャンル') || label.includes('类别')) {
            const tagList = links.length > 0 ? links : valText.split(/[,、\s]+/).filter(Boolean);
            data.tags = tagList.join(',');
            data.genre = convertTagsToGenre(tagList);
        } else if (label.includes('平均評価') || label.includes('评分')) {
            const m = valText.match(/([\d.]+)/);
            if (m) data.rating = parseFloat(m[1]) || 0;
        }
    });

    if (!data.num) data.num = cleanCode.toUpperCase();
    if (!data.publisher && data.maker) data.publisher = data.maker;

    // 4. 预览截图（不限图床域名，排除封面、广告外链、推荐视频和 GIF）
    // const getImgUrl = ($img) => {
    //     const raw = ($img.attr('data-src') || $img.attr('data-original') || $img.attr('src') || '').trim();
    //     if (!raw || raw.startsWith('data:')) return '';
    //     try {
    //         return new URL(raw, pageData.finalUrl).toString();
    //     } catch {
    //         return '';
    //     }
    // };

    // const isNotScreenshot = (imgUrl) => {
    //     if (!imgUrl) return true;
    //     if (data.webfanart && imgUrl === data.webfanart) return true;
    //     if (/\.(?:gif|svg)(?:\?.*)?$/i.test(imgUrl)) return true;
    //     if (/(?:pl|ps|pt|pr)\.(?:jpg|jpeg|png|webp)(?:\?.*)?$/i.test(imgUrl)) return true;
    //     if (/\/pb_[et]\d*_/i.test(imgUrl)) return true;
    //     if (/\/(?:logo|icon|avatar|banner|ad|btn)/i.test(imgUrl)) return true;
    //     return false;
    // };

    // const snapshotSet = new Set();
    // $('a[href*="/snapshot/"] img').each((_, el) => {
    //     const imgUrl = getImgUrl($(el));
    //     if (!isNotScreenshot(imgUrl)) snapshotSet.add(imgUrl);
    // });
    //
    // if (snapshotSet.size > 0) {
    //     data.webextrafanart = Array.from(snapshotSet).join('|');
    // } else {
    //     const fallbackSet = new Set();
    //     $('.panel-body img').each((_, el) => {
    //         const $el = $(el);
    //         const imgUrl = getImgUrl($el);
    //         if (!imgUrl || isNotScreenshot(imgUrl)) return;
    //
    //         const $parentLink = $el.closest('a');
    //         if ($parentLink.length > 0) {
    //             const href = ($parentLink.attr('href') || '').trim();
    //             const isSafeLink =
    //                 href === '#' ||
    //                 href.startsWith('javascript:') ||
    //                 href.includes('/snapshot/') ||
    //                 /\.(?:jpg|jpeg|png|webp)(?:\?.*)?$/i.test(href);
    //             if (!isSafeLink) return;
    //         }
    //         fallbackSet.add(imgUrl);
    //     });
    //     data.webextrafanart = Array.from(fallbackSet).join('|');
    // }

    if (!data.title && !data.webfanart) return null;
    return data;
}

const JAVDB_BASE_URL = 'https://javdb.com';
/**
 * 专用请求器：自动携带 over18=1; locale=zh Cookie、支持重定向与 gzip/br 解压
 */
function fetchJavdbHtml(url, cookie = '', timeoutMs = 15000, maxRedirects = 3) {
    return new Promise((resolve, reject) => {
        try {
            const urlObj = new URL(url);
            const baseCookie = 'over18=1; locale=zh';
            const finalCookie = cookie ? `${baseCookie}; ${cookie}` : baseCookie;

            const req = https.get({
                hostname: urlObj.hostname,
                port: 443,
                path: urlObj.pathname + urlObj.search,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                    'Accept-Language': 'zh-TW,zh;q=0.9,ja;q=0.8,en;q=0.7',
                    'Accept-Encoding': 'gzip, deflate, br',
                    'Referer': `${JAVDB_BASE_URL}/`,
                    'Cookie': finalCookie,
                    'Connection': 'keep-alive',
                },
                rejectUnauthorized: false,
            }, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    res.resume();
                    if (maxRedirects <= 0) return reject(new Error('重定向次数过多'));
                    const nextUrl = new URL(res.headers.location, url).toString();
                    return fetchJavdbHtml(nextUrl, cookie, timeoutMs, maxRedirects - 1).then(resolve).catch(reject);
                }

                if (res.statusCode !== 200) {
                    res.resume();
                    return reject(new Error(`HTTP ${res.statusCode}`));
                }

                const encoding = res.headers['content-encoding'];
                let stream = res;
                if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
                else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
                else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());

                const chunks = [];
                stream.on('data', (c) => chunks.push(c));
                stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
                stream.on('error', reject);
            });

            req.setTimeout(timeoutMs, () => {
                req.destroy();
                reject(new Error('TIMEOUT'));
            });
            req.on('error', reject);
        } catch (err) {
            reject(err);
        }
    });
}

/**
 * 解析 JavDB 详情页 HTML
 */
function parseJavdbDetail(html, detailUrl) {
    const $ = cheerio.load(html);

    const data = {
        num: '',
        title: '',
        releasedate: '',
        runtime: 0,
        director: '',
        maker: '',
        publisher: '',
        series: '',
        rating: 0,
        ratingCount: 0,
        tags: '',
        actor: '',
        genre: '',
        webfanart: '',
        no_watermark_fanart: '',
        webextrafanart: '',
        javdb_url: detailUrl,
    };

    // 1. 标题（优先取 .current-title，不含番号前缀）
    data.title =
        $('.title.is-4 .current-title').text().trim() ||
        $('.title.is-4 strong').last().text().trim() ||
        $('.title.is-4').text().trim();

    // 2. 封面大图
    const coverSrc =
        $('img.video-cover').attr('src') ||
        $('meta[property="og:image"]').attr('content') ||
        '';
    if (coverSrc) {
        data.webfanart = upgradeDmmCoverUrl(new URL(coverSrc, detailUrl).toString());
    }

    // 3. 解析右侧/下方信息面板 (.panel.movie-panel-info .panel-block)
    $('.panel.movie-panel-info .panel-block').each((_, el) => {
        const $block = $(el);
        const label = $block.find('> strong').first().text().trim();
        const $val = $block.find('.value').first();
        const valText = $val.text().replace(/\s+/g, ' ').trim();

        if (!label || !$val.length) return;

        if (label.includes('番號') || label.includes('番号') || label.includes('ID')) {
            // 优先取带点击复制前的纯番号文字（如 HEZ-934）
            const codeText = $val.find('span').first().text().trim() || valText.split(' ')[0];
            data.num = codeText.toUpperCase();
        } else if (label.includes('日期')) {
            data.releasedate = valText;
        } else if (label.includes('時長') || label.includes('时长')) {
            const m = valText.match(/(\d+)/);
            if (m) data.runtime = parseInt(m[1], 10);
        } else if (label.includes('導演') || label.includes('导演')) {
            data.director = $val.find('a').first().text().trim() || valText;
        } else if (label.includes('片商')) {
            data.maker = $val.find('a').first().text().trim() || valText;
        } else if (label.includes('發行') || label.includes('发行')) {
            data.publisher = $val.find('a').first().text().trim() || valText;
        } else if (label.includes('系列')) {
            data.series = $val.find('a').first().text().trim() || valText;
        } else if (label.includes('評分') || label.includes('评分')) {
            // 示例："4.47分, 由46人評價"
            const m = valText.match(/([\d.]+)\s*分(?:.*?(\d+)\s*人)?/);
            if (m) {
                data.rating = parseFloat(m[1]) || 0;
                data.ratingCount = m[2] ? parseInt(m[2], 10) : 0;
            }
        } else if (label.includes('類別') || label.includes('类别')) {
            const tagList = [];
            $val.find('a').each((_, a) => {
                const t = $(a).text().trim();
                if (t) tagList.push(t);
            });
            data.tags = tagList.join(',');
            data.genre = convertTagsToGenre(tagList);
        } else if (label.includes('演員') || label.includes('演员')) {
            // JavDB 女优后面紧跟 <strong class="symbol female">♀</strong>，自动过滤男优
            const femaleActors = [];
            const allActors = [];
            $val.find('a').each((_, a) => {
                const $a = $(a);
                const name = $a.text().trim();
                if (!name) return;
                allActors.push(name);
                if ($a.next('strong.symbol').hasClass('female')) {
                    femaleActors.push(name);
                }
            });
            data.actor = (femaleActors.length > 0 ? femaleActors : allActors).join(',');
        }
    });

    // 若页面没有单独的「發行」字段，默认回填「片商」
    if (!data.publisher && data.maker) {
        data.publisher = data.maker;
    }

    // 4. 预览截图列表（.tile-images .tile-item）
    // const sampleUrls = [];
    // $('.tile-images .tile-item').each((_, el) => {
    //     const href = $(el).attr('href');
    //     if (href && /^https?:\/\//i.test(href)) {
    //         sampleUrls.push(href);
    //     }
    // });
    // if (sampleUrls.length > 0) {
    //     data.webextrafanart = sampleUrls.join('|');
    // }

    return data;
}

/**
 * 根据番号或 JavDB 详情页 URL 抓取影片数据
 * @param {string} codeOrUrl - 番号（如 'HEZ-934'）或详情页地址（如 'https://javdb.com/v/xxxxx'）
 * @param {string} [extraCookie=''] - 可选：若遇到登录墙/CF验证，可传入浏览器里的 cookie（如 cf_clearance=...）
 * @returns {Promise<Object|null>}
 */
export async function getJavdbMovieData(codeOrUrl, extraCookie = '') {
    if (!codeOrUrl || typeof codeOrUrl !== 'string') return null;

    // 👇 处于 429 冷却期时直接跳过，避免继续挨个报错
    if (Date.now() < javdbCooldownUntil) {
        return null;
    }

    const input = codeOrUrl.trim();
    let detailUrl = '';

    try {
        if (/^https?:\/\//i.test(input)) {
            detailUrl = input;
        } else {
            // 按番号搜索
            const targetNorm = input.replace(/[-_\s]/g, '').toUpperCase();
            const searchUrl = `${JAVDB_BASE_URL}/search?q=${encodeURIComponent(input)}&f=all`;
            const searchHtml = await fetchJavdbHtml(searchUrl, extraCookie);

            // 👇 新增：如果被重定向到登录页，抛特定错误让 getMovieDataByCode 自动清 Cookie 并降级
            if (isJavdbLoginPage(searchHtml)) {
                throw new Error('JAVDB_LOGIN_EXPIRED');
            }
            const $ = cheerio.load(searchHtml);

            // 从搜索结果里按匹配得分挑最准确的一条
            let bestScore = 0;
            let bestHref = '';
            $('.movie-list .item a.box').each((_, el) => {
                const $box = $(el);
                const href = ($box.attr('href') || '').trim();
                const itemCode = $box.find('.video-title strong').first().text().trim();
                if (!href || !itemCode) return;

                const score = getAvCodeMatchScore(input, itemCode);
                if (score > bestScore) {
                    bestScore = score;
                    bestHref = href;
                    if (score === 3) return false; // 完全匹配直接终止遍历
                }
            });

            if (bestHref) {
                detailUrl = new URL(bestHref, JAVDB_BASE_URL).toString();
            }

            if (!detailUrl) {
                return null; // 未找到匹配的番号
            }
        }

        const detailHtml = await fetchJavdbHtml(detailUrl, extraCookie);
        return parseJavdbDetail(detailHtml, detailUrl);
    } catch (err) {
        if (err?.message === 'JAVDB_LOGIN_EXPIRED') throw err;
        // 👇 触发 429 时开启 60 秒冷却
        if (err?.message?.includes('429')) {
            javdbCooldownUntil = Date.now() + 10 * 1000;
            console.warn('[JavDB] 触发 429 限流，暂停使用 JavDB 60 秒，自动切换至 JavBus / Jav321');
        } else {
            console.warn(`抓取 JavDB 失败 [${input}]: ${err.message}`);
        }
        return null;
    }
}

/**
 * 与 main.js 便携版 userData 路径 100% 对齐
 */
function getJavdbCookieFilePath() {
    // const baseUserData = process.env.APP_USER_DATA || path.join(path.resolve(), 'userData');
    // return path.join(baseUserData, 'config', 'javdb_cookie.json');
    return javdbCookieFilePath;
}

/**
 * 将番号或 DMM/JavDB CID 拆解为结构化 4 段：{ prefix, series, num, suffix }
 */
/**
 * 将番号或 DMM/JavDB CID 拆解为结构化 4 段：{ prefix, series, num, suffix }
 */
function parseAvCode(code) {
    if (!code) return null;
    const raw = String(code).trim().toUpperCase();
    if (!raw) return null;

    let prefix = '';
    let rest = raw;

    // 1. 通用剥离「任意字母 + _/- + 数字」渠道前缀（如 h_1997、m_086、ab-123 等，不写死 H）
    //    要求剩余部分仍以字母开头且包含数字，避免误切 ABP-001A / IBW-519Z 这类带后缀的正常番号
    const alphaNumPrefixMatch = rest.match(/^([A-Z]+[_-]\d+)[_-]?([A-Z][A-Z0-9_-]*\d[A-Z0-9_-]*)$/);
    if (alphaNumPrefixMatch) {
        prefix = alphaNumPrefixMatch[1].replace('-', '_');
        rest = alphaNumPrefixMatch[2];
    } else {
        // 2. 通用剥离纯数字渠道前缀（如 1start0001、118abp-001、123_abc-001）
        const numPrefixMatch = rest.match(/^(\d+)[_-]?([A-Z][A-Z0-9_-]*\d[A-Z0-9_-]*)$/);
        if (numPrefixMatch) {
            prefix = numPrefixMatch[1];
            rest = numPrefixMatch[2];
        }
    }

    // 3a. 有分隔符格式（如 ENE-002、SPSP-001Z、T28-055、AJBD-0001、FC2-PPV-123456）
    const sepMatch = rest.match(/^(.+?)[-\s_]+0*(\d+)([A-Z]*)$/);
    if (sepMatch) {
        return {
            prefix,
            series: sepMatch[1].replace(/[-\s_]+/g, ''),
            num: sepMatch[2],
            suffix: sepMatch[3],
        };
    }

    // 3b. 无分隔符格式（如 START0001、SPSP001Z、AJBD0001）
    const compact = rest.replace(/[-\s_]+/g, '');
    const noSepMatch = compact.match(/^([A-Z]+)0*(\d+)([A-Z]*)$/);
    if (noSepMatch) {
        return {
            prefix,
            series: noSepMatch[1],
            num: noSepMatch[2],
            suffix: noSepMatch[3],
        };
    }

    return { prefix: '', series: compact, num: '', suffix: '' };
}

/**
 * 计算两个番号的匹配得分（0=不匹配, 1=忽略前缀和单侧后缀, 2=忽略前缀, 3=完全匹配）
 */
function getAvCodeMatchScore(targetCode, candidateCode) {
    const a = parseAvCode(targetCode);
    const b = parseAvCode(candidateCode);
    if (!a || !b) return 0;

    // 核心系列和数字（去前导 0 后）必须完全一致，避免 001 误匹配 0010
    if (a.series !== b.series || a.num !== b.num) {
        return 0;
    }

    // 两边都有前缀但不同（如 200GANA vs 300GANA、h_1997 vs h_086），拒绝误配
    if (a.prefix && b.prefix && a.prefix !== b.prefix) {
        return 0;
    }

    const samePrefix = a.prefix === b.prefix;
    const sameSuffix = a.suffix === b.suffix;

    if (samePrefix && sameSuffix) return 3; // 完全一致（含去前导0：AJBD-001 <-> AJBD-0001）
    if (sameSuffix) return 2;               // 忽略前缀（start-001 <-> 1start0001、ene-002 <-> h_1997ene-002）
    if (!a.suffix || !b.suffix) return 1;   // 忽略前缀 + 单侧后缀（spsp-001 <-> h_086spsp-001z）

    return 0; // 两边都有不同的后缀（如 001a vs 001b），不误配
}

/**
 * 读取本地保存的 JavDB 登录凭证（未登录或文件损坏返回空对象）
 */
export function readJavdbAuth() {
    try {
        const filePath = getJavdbCookieFilePath();
        if (fs.existsSync(filePath)) {
            const obj = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            if (obj?.cookie && typeof obj.cookie === 'string' && obj.cookie.trim()) {
                return {
                    cookie: obj.cookie.trim(),
                    userAgent: obj.userAgent || '',
                };
            }
        }
    } catch {}
    return { cookie: '', userAgent: '' };
}

function isDmmImageUrl(url) {
    if (!url || typeof url !== 'string') return false;
    try {
        const host = new URL(url).hostname.toLowerCase();
        return host.endsWith('dmm.co.jp') || host.endsWith('dmm.com');
    } catch {
        return false;
    }
}

/**
 * 若是 DMM 封面小图 (ps.jpg)，自动转为高清大图 (pl.jpg)
 */
function upgradeDmmCoverUrl(url) {
    if (!isDmmImageUrl(url)) return url;
    return url.replace(/ps(\.(?:jpg|jpeg|webp)(?:\?.*)?)$/i, 'pl$1');
}

/**
 * 清理已失效的 JavDB 登录 Cookie
 */
export function clearJavdbCookie() {
    try {
        const filePath = getJavdbCookieFilePath();
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    } catch {}
}

/**
 * 判断 JavDB 返回的 HTML 是否为登录拦截页
 */
function isJavdbLoginPage(html) {
    if (!html || typeof html !== 'string') return false;
    return (
        html.includes('id="login-form"') ||
        html.includes('action="/user_sessions"') ||
        html.includes('name="user[email]"')
    );
}

/**
 * 统一根据番号获取视频信息：
 * - 若 JavDB 已登录：优先用 JavDB（若发现 Cookie 失效或未命中，自动降级）
 * - 若 JavDB 未登录：依次用 JavBus -> Jav321
 *
 * @param {string} code - 番号，例如 'HEZ-934'、'SIRO-5000'
 * @returns {Promise<Object|null>}
 */
export async function getMovieDataByCode(code) {
    if (!code || typeof code !== 'string') return null;

    const cleanCode = code.trim();
    if (!cleanCode) return null;

    // 1. 检查本地是否存在 JavDB 登录 Cookie
    const javdbAuth = readJavdbAuth();
    if (javdbAuth.cookie) {
        try {
            const data = await getJavdbMovieData(cleanCode, javdbAuth.cookie);
            if (data) {
                return { ...data, source: 'javdb' };
            }
        } catch (err) {
            if (err?.message === 'JAVDB_LOGIN_EXPIRED') {
                console.warn('[JavDB] 登录已失效，已清理本地 Cookie，自动切换至 JavBus / Jav321');
                clearJavdbCookie();
            } else {
                console.warn(`[JavDB] 查询失败 [${cleanCode}]:`, err?.message);
            }
        }
    }

    // 2. 未登录 / JavDB 失效 / 未找到 -> 优先用 JavBus（有码 + 无码全）
    try {
        const busData = await getJavbusMovieData(cleanCode);
        if (busData) {
            if (!busData.webfanart) {
                const dmmCover = await getDmmCoverUrl(cleanCode).catch(() => '');
                if (dmmCover) {
                    busData.webfanart = dmmCover;
                }
            }
            return { ...busData, source: 'javbus' };
        }
    } catch (err) {
        console.warn(`[JavBus] 查询失败 [${cleanCode}]:`, err?.message);
    }

    // 3. JavBus 未找到 -> 用 Jav321 兜底（补素人 / DMM）
    try {
        const j321Data = await getJav321MovieData(cleanCode);
        if (j321Data) {
            if (!j321Data.webfanart) {
                const dmmCover = await getDmmCoverUrl(cleanCode).catch(() => '');
                if (dmmCover) {
                    j321Data.webfanart = dmmCover;
                }
            }
            return { ...j321Data, source: 'jav321' };
        }
    } catch (err) {
        console.warn(`[Jav321] 查询失败 [${cleanCode}]:`, err?.message);
    }

    return null;
}

/**
 * 从 subtitlecat.com 根据番号抓取中文字幕下载链接（优先简体 zh-CN，其次繁体 zh-TW）
 * @param {string} code - 番号，例如 'SSIS-001'
 * @returns {Promise<string>} 字幕 .srt 下载链接，未找到返回空字符串
 */
export async function getSubtitleCatUrl(code) {
    if (!code || typeof code !== 'string') return '';
    const cleanCode = code.trim();
    if (!cleanCode) return '';

    const baseUrl = 'https://www.subtitlecat.com/';
    const searchUrl = `${baseUrl}index.php?search=${encodeURIComponent(cleanCode)}`;

    try {
        const html = await fetchHtml(searchUrl, 15000);
        if (!html) return '';

        const $ = cheerio.load(html);
        const candidates = [];

        $('table tbody tr').each((_, tr) => {
            const $tr = $(tr);
            const $link = $tr.find('a[href]').first();
            const href = $link.attr('href');
            if (!href) return;

            const titleText = $link.text().trim();
            const rowText = $tr.text().replace(/\s+/g, ' ').trim();
            const matchScore = getAvCodeMatchScore(cleanCode, titleText || rowText);
            if (matchScore <= 0) return;

            // 优先选择原语言为中文的条目，其次考虑包含中文字样的条目
            let langBonus = 0;
            if (/translated from chinese/i.test(rowText)) {
                langBonus = 20;
            } else if (/(?:zh|cn|chs|cht|chinese)/i.test(titleText)) {
                langBonus = 10;
            }

            candidates.push({
                href,
                score: matchScore + langBonus,
            });
        });

        if (candidates.length === 0) return '';

        candidates.sort((a, b) => b.score - a.score);

        // 依次检查前 3 个最匹配的结果，直到找到中文 .srt 链接
        for (const item of candidates.slice(0, 3)) {
            const detailUrl = new URL(item.href, baseUrl).toString();
            try {
                const detailHtml = await fetchHtml(detailUrl, 15000);
                if (!detailHtml) continue;

                const $detail = cheerio.load(detailHtml);
                let cnUrl = '';
                let twUrl = '';
                let zhUrl = '';

                $detail('a[href$=".srt"]').each((_, a) => {
                    const srtHref = $detail(a).attr('href');
                    if (!srtHref) return;

                    if (/-zh-CN\.srt$/i.test(srtHref) && !cnUrl) {
                        cnUrl = new URL(srtHref, detailUrl).toString();
                    } else if (/-zh-TW\.srt$/i.test(srtHref) && !twUrl) {
                        twUrl = new URL(srtHref, detailUrl).toString();
                    } else if (/-zh\.srt$/i.test(srtHref) && !zhUrl) {
                        zhUrl = new URL(srtHref, detailUrl).toString();
                    }
                });

                const bestUrl = cnUrl || twUrl || zhUrl;
                if (bestUrl) return bestUrl;
            } catch {}
        }
    } catch (err) {
        console.warn(`[SubtitleCat] 查询失败 [${cleanCode}]:`, err?.message);
    }

    return '';
}

async function test(){
    // const info = await getMovieDataByCode('AJBD-001');
    // console.log(info?.source, info);
    // console.log(getTagToGenreKeyMap())
    // const info = await getJavdbMovieData('XV-356');
    // const info2 = await getJav321MovieData('GTTE-002');
    // const info3 = await getJavbusMovieData('GTTE-002');
    // console.log(info);
    // console.log(info2);
    // console.log(info);

    // const code = 'GTTE-002';
    // //
    // // const arr2 = await getDmmCoverUrl(code);console.log(arr2);return;
    // //
    // const arr = await getExtraFanart(code);
    // // // console.log(String(1123).padStart(3,'0'));
    // console.log("成功",arr);
    //https://pics.pornfhd.com/s/mgs/images/doc/simh/011/pb_e_simh-011.jpg
    // https://images.javtrailers.com/digital/amateur/kiray010/kiray010jp.w800.webp

    // imagetwist
    // pixhost
    // imagenpic
    // imagexport
    // const jsonPaths = [
    //     './server/config/ltx_data/page001.json',
    //     './server/config/ltx_data/page002.json',
    //     './server/config/ltx_data/page003.json',
    //     './server/config/ltx_data/page004.json',
    //     './server/config/ltx_data/page005.json',
    // ];
    //
    // const imgArr = [];
    // for (let task of jsonPaths) {
    //     const arr = getJSONFile(task, null);
    //
    //     for(const item of arr){
    //         // const arr2 = await getDmmCoverUrl(item.code);console.log(item.code, arr2);
    //         if(includeDomain(item.shot)){
    //             imgArr.push(item.shot);
    //         }
    //     }
    // }
    //
    // fs.writeFileSync('./imgs.txt', imgArr.join('\n'));

    // console.log(imgArr);
    // const content = fs.readFileSync('./server/xxx.txt','utf8');
    // const arr = content.split('\n');
    // for(let i = 0; i < arr.length; i++) {
    //     const item = arr[i];
    //     if(item){
    //         const url = await getDmmCoverUrl(item);
    //         console.log(url,item);
    //     }
    // }

}

const imgDomains = ['imagetwist','pixhost','imagenpic','imagexport'];
function includeDomain(url){
    for(const item of imgDomains){
        if(url && url.toLowerCase().includes(item)){
            return true;
        }
    }
    return false;
}

test();

function buildJavFreeURL(code,stuff = '.jpeg'){
    return `https://cf.javfree.me/HLIC/${code}${stuff}`;
}

/**
 * 主抓取流程：分页抓取 + 写入格式化 JSON
 */


function getJSONFile(jsonPath ){

    // console.log(jsonPath)
    if(fs.existsSync(jsonPath)) {
        const content = fs.readFileSync(jsonPath, 'utf8');
        if (content) {
            try {
                return JSON.parse(content);
            }catch (err){
                console.error(err);
                return null;
            }
        }
    }
    return null;
}

export function writeJSON(obj = null, path) {
    fs.writeFileSync(path, JSON.stringify(obj, null, 2), 'utf-8');
}

/**
 * 根据 code 字段对数组去重
 * @param {Array<Object>} list - 原始数据数组
 * @param {Set<string>} [seen] - 可选：外部传入的全局判重 Set（用于跨多个数组一起去重）
 * @returns {Array<Object>} - 去重后的新数组
 */
function uniqueByCode(list, seen = new Set()) {
    if (!Array.isArray(list)) return [];

    return list.filter((item) => {
        if (!item || !item.code) return true; // 没有 code 的项保留（按你原来的逻辑）

        // 统一去除首尾空格并转大写后再判重
        const key = String(item.code).trim().toUpperCase();
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

async function uniqueJSON() {
    const jsonPaths = [
        './server/config/ltx_data/page001.json',
        './server/config/ltx_data/page002.json',
        './server/config/ltx_data/page003.json',
        './server/config/ltx_data/page004.json',
        './server/config/ltx_data/page005.json',
    ];

    // 5 个文件共用这一个 Set，实现全局联合去重
    const globalSeen = new Set();

    let totalBefore = 0;
    let totalAfter = 0;
    let totalCount = 0;
    for (const jsonPath of jsonPaths) {
        const arr = getJSONFile(jsonPath, null);
        if (!Array.isArray(arr)) {
            console.warn(`[跳过] 文件不存在或格式不是数组: ${jsonPath}`);
            continue;
        }
        totalCount += arr.length;
        const newArr = uniqueByCode(arr, globalSeen);
        writeJSON(newArr, jsonPath);

        totalBefore += arr.length;
        totalAfter += newArr.length;
        console.log(`${jsonPath}: 原 ${arr.length} 条 -> 现 ${newArr.length} 条（移除 ${arr.length - newArr.length} 条重复）`);
    }

    console.log(`全部完成！合计：原 ${totalBefore} 条 -> 现 ${totalAfter} 条（共移除 ${totalBefore - totalAfter} 条重复）`);
}
// uniqueJSON();
// 测试用例
// function testExtractAVCodes() {
//     const testCases = [
//         "abp00001", // 应该变成 abp-001
//         "abp000071", // 应该变成 abp-071
//         "abc001", // 应该变成 abc-001
//         "xyz0005", // 应该变成 xyz-005
//         "这个的番号是abp00001，很不错",
//         "编号:abp000071 很好",
//         "有多个番号 abp00001, abc000123, def0005",
//         "测试文本 abp00001 和 xyz000071",
//         "SSNI000123", // 应该变成 SSNI-123
//         "MIDE00001", // 应该变成 MIDE-001
//     ];
//
//     testCases.forEach((test, index) => {
//         console.log(`测试 ${index + 1}: "${test}"`);
//         const results = extractAVCodes(test);
//         console.log(`提取结果: [${results.join(', ')}]`);
//
//         // 单独测试格式化功能
//         if (test.match(/[a-z]00\d+/i)) {
//             const cleanCode = cleanAVCode(test);
//             const formatted = formatAVCode(cleanCode);
//             console.log(`格式化: "${test}" -> "${formatted}"`);
//         }
//         console.log('---');
//     });
// }


// uniqueJSON()

// main();