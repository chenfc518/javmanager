/**
 * 纯 JS 下载链接解析模块（供前端 Vue、Electron 主进程、Node 后端共用，禁止引入 Node 内置模块）
 */

function base32ToHex(base32) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = '';
    for (const ch of base32.toUpperCase()) {
        const val = alphabet.indexOf(ch);
        if (val === -1) return null;
        bits += val.toString(2).padStart(5, '0');
    }
    let hex = '';
    for (let i = 0; i < bits.length; i += 4) {
        hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex.toUpperCase();
}

/**
 * 从 ed2k 链接中提取 fileSize、hash 和 fileName
 * @param {string} link - ed2k 链接（支持长链接、短链接、大小写混用、URL编码）
 * @returns {{ hash: string, fileSize: number, fileName: string } | null} 解析失败返回 null
 */
export function parseEd2k(link) {
    if (typeof link !== 'string') return null;

    let str = link.trim();

    // 如果整个链接被 URL 编码过（如 ed2k%3A%2F%2F...），先解码
    if (/^ed2k%3A%2F%2F/i.test(str)) {
        try {
            str = decodeURIComponent(str);
        } catch {
            return null;
        }
    }

    // 匹配核心部分：ed2k://|file|文件名|文件大小|32位十六进制哈希|...
    const match = str.match(
        /^ed2k:\/\/\|file\|([^|]*)\|(\d+)\|([0-9a-fA-F]{32})(?:\||$)/i
    );
    if (!match) return null;

    const [, rawName, rawSize, rawHash] = match;

    // 转为安全整数（最大支持约 8 PB，覆盖所有正常文件，可直接写入 SQLite INTEGER）
    const fileSize = Number(rawSize);
    if (!Number.isSafeInteger(fileSize)) return null;

    // 统一转为 32 位大写哈希
    const hash = rawHash.toUpperCase();

    // 解码文件名（用于展示，不影响去重）
    let fileName = rawName;
    try {
        fileName = decodeURIComponent(rawName);
    } catch {
        // 遇到非标准百分号编码时保留原字符
    }

    return { hash, fileSize, fileName };
}

/**
 * 提取磁力链接中的标准 40 位 btih 哈希、文件名(dn)和文件大小(xl，可能为 null)
 */
export function parseMagnet(link) {
    if (typeof link !== 'string') return null;

    let str = link.trim();
    if (/^magnet%3A/i.test(str)) {
        try {
            str = decodeURIComponent(str);
        } catch {
            return null;
        }
    }

    // 提取 urn:btih: 后面的 40位Hex 或 32位Base32
    const match = str.match(/xt=urn:btih:([0-9a-fA-F]{40}|[A-Za-z2-7]{32})(?:&|#|$)/i);
    if (!match) return null;

    const rawHash = match[1];
    const hash = rawHash.length === 32 ? base32ToHex(rawHash) : rawHash.toUpperCase();
    if (!hash) return null;

    // 顺便尝试提取可选的 dn（文件名）和 xl（字节数）
    const dnMatch = str.match(/[?&]dn=([^&#]+)/i);
    const xlMatch = str.match(/[?&]xl=(\d+)/i);

    let fileName = null;
    if (dnMatch) {
        try {
            fileName = decodeURIComponent(dnMatch[1].replace(/\+/g, ' '));
        } catch {
            fileName = dnMatch[1];
        }
    }

    const fileSize = xlMatch ? Number(xlMatch[1]) : null;

    return { hash, fileSize, fileName };
}

/**
 * 判断链接是 ed2k 还是 magnet
 * @param {string} link - 待判断的链接
 * @returns {'ed2k' | 'magnet' | null} 返回 'ed2k'、'magnet'，无效链接返回 null
 */
export function getLinkType(link) {
    if (typeof link !== 'string') return null;

    let str = link.trim();
    if (!str) return null;

    // 兼容整条链接被 URL 编码过的情况
    if (/^(ed2k|magnet)%3A/i.test(str)) {
        try {
            str = decodeURIComponent(str);
        } catch {
            return null;
        }
    }

    // 1. 判断 ed2k 文件链接（ed2k://|file|文件名|大小|32位哈希|...）
    if (/^ed2k:\/\/\|file\|[^|]*\|\d+\|[0-9a-fA-F]{32}(?:\||$)/i.test(str)) {
        return 'ed2k';
    }

    // 2. 判断 magnet 磁力链接（支持 40位Hex 或 32位Base32，且允许 xt 不在第一个参数）
    if (
        /^magnet:\?(?:[^#]*&)?xt=urn:btih:([0-9a-fA-F]{40}|[A-Za-z2-7]{32})(?:&|#|$)/i.test(
            str
        )
    ) {
        return 'magnet';
    }

    return null;
}

export function parseLink(link) {
    const type = getLinkType(link);
    if (!type) return null;

    if (type === 'ed2k') {
        return parseEd2k(link);
    }
    return parseMagnet(link);
}
