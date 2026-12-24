import fs from 'fs';
import https from 'node:https';
import zlib from 'node:zlib';
import * as cheerio from 'cheerio';
import { javdbCookieFilePath } from "../utils/common.js";

/**
 * 供爬虫/修复数据方法调用：读取本地保存的 JavDB Cookie
 */
export function getSavedJavdbCookie() {
    try {
        const filePath = javdbCookieFilePath;
        if (fs.existsSync(filePath)) {
            const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            return data?.cookie || '';
        }
    } catch {}
    return '';
}

/**
 * 内部辅助：检查 JavDB 登录页请求（自动跟随跳转与解压）
 */
export function fetchJavdbCheck(url, cookie, maxRedirects = 3) {
    return new Promise((resolve, reject) => {
        const urlObj = new URL(url);
        const req = https.get({
            hostname: urlObj.hostname,
            port: 443,
            path: urlObj.pathname + urlObj.search,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
                'Accept-Encoding': 'gzip, deflate, br',
                'Cookie': `over18=1; locale=zh; ${cookie}`,
            },
            rejectUnauthorized: false,
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                if (maxRedirects <= 0) return reject(new Error('Too many redirects'));
                const nextUrl = new URL(res.headers.location, url).toString();
                return fetchJavdbCheck(nextUrl, cookie, maxRedirects - 1).then(resolve).catch(reject);
            }

            const encoding = res.headers['content-encoding'];
            let stream = res;
            if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
            else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
            else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());

            const chunks = [];
            stream.on('data', (c) => chunks.push(c));
            stream.on('end', () => resolve({
                statusCode: res.statusCode,
                finalUrl: url,
                html: Buffer.concat(chunks).toString('utf-8'),
            }));
            stream.on('error', reject);
        });

        req.setTimeout(10000, () => {
            req.destroy();
            reject(new Error('TIMEOUT'));
        });
        req.on('error', reject);
    });
}

/**
 * 删除本地失效的 JavDB Cookie（登录过期或退出登录时调用）
 */
export function clearSavedJavdbCookie() {
    try {
        const filePath = javdbCookieFilePath;
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    } catch {}
}

export async function getJavdbStatus() {
    const cookie = getSavedJavdbCookie();
    if (!cookie) {
        return { success: true, isLogin: false, error: '未登录' };
    }

    try {
        const checkRes = await fetchJavdbCheck('https://javdb.com/users/profile', cookie);

        if (
            checkRes.finalUrl.includes('/login') ||
            checkRes.finalUrl.includes('/user_sessions') ||
            checkRes.html.includes('id="login-form"') ||
            checkRes.html.includes('action="/user_sessions"')
        ) {
            clearSavedJavdbCookie();
            return { success: true, isLogin: false, error: '登录已过期' };
        }

        const $ = cheerio.load(checkRes.html);
        const hasLogout = $('a[href*="/logout"]').length > 0;
        if (!hasLogout) {
            return { success: true, isLogin: false, error: '验证失败，请检查网络或重新登录' };
        }

        const username =
            $('.navbar-link strong').first().text().trim() ||
            $('.user-name').first().text().trim() ||
            'JavDB 用户';

        return { success: true, isLogin: true, username };
    } catch {
        return { success: true, isLogin: false, error: '网络超时，暂时无法验证状态' };
    }
}
