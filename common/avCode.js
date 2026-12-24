/**
 * 纯 JS 番号提取与校验模块（供前端 Vue 与 Node 后端共用）
 */

export function extractAVCodes(text) {
    if (!text || typeof text !== 'string') {
        return [];
    }

    // 过滤 magnet btih / ed2k 哈希等长十六进制串，避免从哈希中误提取出类似 AE-64598 的伪番号
    const sanitizedText = text
        .replace(/urn:btih:[A-Za-z0-9]+/gi, ' ')
        .replace(/[0-9a-fA-F]{16,}/g, ' ');

    const patterns = [
        /[A-Za-z]{2,6}[-_\s]?[0-9]{2,6}/gi,
        /[0-9]{2,6}[-_\s]?[A-Za-z]{2,6}/gi,
        /FC2[-_\s]?(?:PPV[-_\s]?)?[0-9]{6,8}/gi,
        /(?:^|\s)([0-9]{6,8})(?:$|\s)/g,
        /(?:番号|编号|code)[:：\s]*([A-Za-z]{2,6}[-_\s]?[0-9]{2,6})/gi,
        /(?:HEYZO|Heyzo)[-\s]?[0-9]+/gi,
        /(?:CARIB|Carib)[-\s]?[0-9]+/gi,
        /(?:1PONDRO|1pondro)[-\s]?[0-9]+/gi,
        /(?:10MU|10mu)[-\s]?[0-9]+/gi,
    ];

    const results = new Set();

    patterns.forEach(pattern => {
        let match;
        while ((match = pattern.exec(sanitizedText)) !== null) {
            let code = match[0].trim();
            code = cleanAVCode(code);

            if (isValidAVCode(code)) {
                const formattedCode = formatAVCode(code);
                results.add(formattedCode);
            }
        }
    });

    return Array.from(results);
}

function cleanAVCode(code) {
    return code
        .replace(/[\[\]()【】（）]/g, '')
        .replace(/\s+/g, '')
        .replace(/[：:]/g, '')
        .replace(/^.*?(番号|编号|code)/i, '')
        .replace(/(?:第|期|集|話).*$/, '')
        .replace(/^[-_\s]+|[-_\s]+$/g, '');
}

export function isValidAVCode(code) {
    if (!code || code.length < 4 || code.length > 20) {
        return false;
    }

    if (!/[A-Za-z]/.test(code) || !/[0-9]/.test(code)) {
        return false;
    }

    const invalidPatterns = [
        /^[0-9]{1,3}$/,
        /^[A-Z]{1,2}$/,
        /^(HTTP|WWW|COM|NET|ORG)/i,
        /^[0-9]{9,}$/,
    ];

    return !invalidPatterns.some(pattern => pattern.test(code));
}

function formatAVCode(code) {
    if (!code) return '';

    code = code.toUpperCase().replace(/[-\s_]/g, '');

    const letterNumberMatch = code.match(/^([A-Z]{2,6})([0-9]{2,6})$/);
    if (letterNumberMatch) {
        const letters = letterNumberMatch[1];
        let numbers = letterNumberMatch[2];

        numbers = numbers.replace(/^0+/, '');
        if (numbers.length < 3) {
            numbers = numbers.padStart(3, '0');
        }

        return `${letters}-${numbers}`;
    }

    const numberLetterMatch = code.match(/^([0-9]{2,6})([A-Z]{2,6})$/);
    if (numberLetterMatch) {
        let numbers = numberLetterMatch[1];
        const letters = numberLetterMatch[2];

        numbers = numbers.replace(/^0+/, '');
        if (numbers.length < 3) {
            numbers = numbers.padStart(3, '0');
        }

        return `${numbers}-${letters}`;
    }

    if (/^[A-Z]{2,6}[0-9]{2,6}$/.test(code)) {
        const match = code.match(/^([A-Z]{2,6})([0-9]{2,6})$/);
        return match ? `${match[1]}-${match[2]}` : code;
    } else if (/^[0-9]{2,6}[A-Z]{2,6}$/.test(code)) {
        const match = code.match(/^([0-9]{2,6})([A-Z]{2,6})$/);
        return match ? `${match[1]}-${match[2]}` : code;
    }

    return code;
}
