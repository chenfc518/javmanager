import { getDriveBySerial } from "../../common/Tools.js";

/**
 * 将路径（支持以 | 分隔的多路径）中的盘符替换为指定盘符
 * @param {string} pathStr
 * @param {string} driveLetter 例如 "L:" 或 "L"
 */
export function replaceDriveLetter(pathStr, driveLetter) {
    if (!pathStr || typeof pathStr !== 'string' || !driveLetter) return pathStr;
    const cleanDrive = String(driveLetter).replace(':', '').trim().toUpperCase();
    if (!cleanDrive) return pathStr;

    return pathStr
        .split('|')
        .map((part) => {
            const p = part.trim();
            if (!p) return p;
            if (/^[A-Za-z]:/.test(p)) {
                return cleanDrive + p.slice(1);
            }
            return p;
        })
        .join('|');
}

/**
 * 当电影为 vtype === 'local' 且存在 serialnumber 时，根据 serialnumber 获取当前盘符并替换路径盘符
 * @param {object} movie
 */
export function resolveLocalMoviePaths(movie) {
    if (!movie || movie.vtype !== 'local' || !movie.serialnumber) return movie;
    const drive = getDriveBySerial(movie.serialnumber);
    if (!drive) return movie;

    return {
        ...movie,
        videolist: replaceDriveLetter(movie.videolist, drive),
        webfanart: replaceDriveLetter(movie.webfanart, drive),
        webextrafanart: replaceDriveLetter(movie.webextrafanart, drive),
    };
}
