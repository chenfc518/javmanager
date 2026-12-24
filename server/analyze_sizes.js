import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 从二进制 Buffer 头部直接解析图片宽高（支持 JPG / PNG / WebP / GIF）
 * 解析不到返回 null（说明数据包还没收全）
 */
export function parseImageSize(buf) {
    if (!buf || buf.length < 12) return null;

    // 1. PNG: 89 50 4E 47
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
        if (buf.length < 24) return null;
        return {
            width: buf.readUInt32BE(16),
            height: buf.readUInt32BE(20),
            type: 'png',
        };
    }

    // 2. GIF: GIF87a / GIF89a
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
        if (buf.length < 10) return null;
        return {
            width: buf.readUInt16LE(6),
            height: buf.readUInt16LE(8),
            type: 'gif',
        };
    }

    // 3. WebP: RIFF....WEBP
    if (
        buf.toString('ascii', 0, 4) === 'RIFF' &&
        buf.toString('ascii', 8, 12) === 'WEBP'
    ) {
        if (buf.length < 30) return null;
        const chunk = buf.toString('ascii', 12, 16);
        if (chunk === 'VP8 ' && buf[23] === 0x9D && buf[24] === 0x01 && buf[25] === 0x2A) {
            return {
                width: buf.readUInt16LE(26) & 0x3FFF,
                height: buf.readUInt16LE(28) & 0x3FFF,
                type: 'webp',
            };
        }
        if (chunk === 'VP8L' && buf[20] === 0x2F) {
            const bits = buf.readUInt32LE(21);
            return {
                width: (bits & 0x3FFF) + 1,
                height: ((bits >> 14) & 0x3FFF) + 1,
                type: 'webp',
            };
        }
        if (chunk === 'VP8X') {
            return {
                width: 1 + buf.readUIntLE(24, 3),
                height: 1 + buf.readUIntLE(27, 3),
                type: 'webp',
            };
        }
        return null;
    }

    // 4. JPEG: FF D8
    if (buf[0] === 0xFF && buf[1] === 0xD8) {
        let i = 2;
        while (i < buf.length) {
            if (buf[i] !== 0xFF) return null;
            while (i < buf.length && buf[i] === 0xFF) i++;
            if (i >= buf.length) return null;

            const marker = buf[i++];
            if (marker === 0x00 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD9)) {
                if (marker === 0xD9) return null; // EOI
                continue;
            }
            if (marker === 0xDA) return null; // SOS 图像正文开始

            if (i + 2 > buf.length) return null;
            const segLen = buf.readUInt16BE(i);
            if (segLen < 2 || i + segLen > buf.length) return null;

            // SOF0 ~ SOF15 (排除 C4, C8, CC)
            if (
                marker >= 0xC0 &&
                marker <= 0xCF &&
                marker !== 0xC4 &&
                marker !== 0xC8 &&
                marker !== 0xCC
            ) {
                if (i + 7 > buf.length) return null;
                return {
                    height: buf.readUInt16BE(i + 3),
                    width: buf.readUInt16BE(i + 5),
                    type: 'jpg',
                };
            }
            i += segLen;
        }
    }

    return null;
}

/**
 * 读取本地图片文件宽高（只读前 64KB，极快）
 */
function getLocalImageSize(filePath) {
    try {
        const fd = fs.openSync(filePath, 'r');
        const buf = Buffer.alloc(65536);
        const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
        fs.closeSync(fd);
        return parseImageSize(buf.subarray(0, bytesRead));
    } catch {
        return null;
    }
}

/**
 * 流式获取网络图片宽高（拿到宽高立刻销毁连接，不下整张图）
 */
function getRemoteImageSize(url, timeoutMs = 8000, maxRedirects = 3) {
    return new Promise((resolve) => {
        let req = null;
        let settled = false;

        const done = (val) => {
            if (settled) return;
            settled = true;
            resolve(val);
        };

        try {
            const urlObj = new URL(url);
            const isHttp = urlObj.protocol === 'http:';
            const client = isHttp ? http : https;

            req = client.get({
                hostname: urlObj.hostname,
                port: urlObj.port || (isHttp ? 80 : 443),
                path: urlObj.pathname + urlObj.search,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                    'Referer': `${urlObj.protocol}//${urlObj.host}/`,
                    'Connection': 'keep-alive',
                },
                rejectUnauthorized: false,
            }, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    res.resume();
                    if (maxRedirects <= 0) return done(null);
                    const nextUrl = new URL(res.headers.location, url).toString();
                    settled = true;
                    return getRemoteImageSize(nextUrl, timeoutMs, maxRedirects - 1).then(resolve);
                }

                if (res.statusCode !== 200) {
                    res.resume();
                    return done(null);
                }

                const chunks = [];
                let totalLen = 0;

                res.on('data', (chunk) => {
                    chunks.push(chunk);
                    totalLen += chunk.length;

                    const info = parseImageSize(Buffer.concat(chunks, totalLen));
                    if (info) {
                        req.destroy(); // 👈 拿到宽高，立即断开！
                        return done(info);
                    }

                    // 超过 512KB 还没解析出头部就放弃
                    if (totalLen > 512 * 1024) {
                        req.destroy();
                        done(null);
                    }
                });

                res.on('end', () => done(parseImageSize(Buffer.concat(chunks, totalLen))));
                res.on('error', () => done(null));
            });

            req.setTimeout(timeoutMs, () => {
                req.destroy();
                done(null);
            });
            req.on('error', () => done(null));
        } catch {
            done(null);
        }
    });
}

/**
 * 批量分析并打印汇总统计
 */
async function analyzeImages(targets, concurrency = 8) {
    const results = [];
    let index = 0;

    const worker = async () => {
        while (index < targets.length) {
            const target = targets[index++];
            const isUrl = /^https?:\/\//i.test(target);
            const info = isUrl ? await getRemoteImageSize(target) : getLocalImageSize(target);

            if (info) {
                const ratio = (info.width / info.height).toFixed(3);
                results.push({ target, ...info, ratio });
                console.log(`[OK] ${info.width} x ${info.height} (比例 ${ratio}, ${info.type}) <- ${target}`);
            } else {
                console.log(`[FAIL] 无法解析 <- ${target}`);
            }
        }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));

    // 按 "宽 x 高" 分组统计数量
    const groupMap = new Map();
    for (const item of results) {
        const key = `${item.width} x ${item.height} (w/h=${item.ratio})`;
        if (!groupMap.has(key)) {
            groupMap.set(key, { key, count: 0, sample: item.target });
        }
        groupMap.get(key).count++;
    }

    const summary = Array.from(groupMap.values()).sort((a, b) => b.count - a.count);
    console.log('\n================ 尺寸分布统计汇总 ================');
    for (const g of summary) {
        console.log(`${g.key.padEnd(30)} | 数量: ${String(g.count).padEnd(5)} | 示例: ${g.sample}`);
    }
}

// ================= 使用方式（二选一） =================

// 方式 1：直接把你的网络图片链接放进数组测试
// const content = fs.readFileSync('./imgs.txt', 'utf8');
// const testUrls = content.split('\n');

// 方式 2（可选）：也可以直接扫描你本地的 cache_images 目录里所有的 extra 图
// function collectLocalExtras(dir) {
//     const list = [];
//     for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
//         const full = path.join(dir, entry.name);
//         if (entry.isDirectory()) list.push(...collectLocalExtras(full));
//         else if (entry.name.startsWith('extra_')) list.push(full);
//     }
//     return list;
// }
// const localFiles = collectLocalExtras('./cache_images');

// analyzeImages(testUrls);