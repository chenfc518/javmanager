import {exec} from "child_process";
import config from "./config.js";
import {screen, BrowserWindow} from "electron";
import fs from "fs";

export function getVideoDuration(filePath) {
    return new Promise((resolve, reject) => {
        exec(`${config.getMPVExePath()} --no-video --frames=0 --quiet --term-playing-msg='\${duration}' "${filePath}"`, (err, stdout) => {
            if (err) return reject(err);
            // console.log(`Video duration: ${stdout}`);
            const duration = parseFloat(stdout.trim());
            resolve(duration || 0);
        });
    });
}

/**
 * 安全地设置窗口位置与大小（防止超出屏幕）
 * @param {BrowserWindow} win - 要设置的窗口
 * @param {Object} bounds - { x, y, width, height }
 * @param animate
 */
export function safeSetBounds(win, bounds,animate = false) {
    const displays = screen.getAllDisplays();

    // 找到窗口当前应显示的屏幕（按中心点判断）
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    let display = screen.getDisplayNearestPoint({ x: centerX, y: centerY });

    if (!display) display = screen.getPrimaryDisplay();

    const workArea = display.workArea; // 可用区域（不含任务栏）

    // 修正 x/y，确保窗口完全可见
    let x = bounds.x;
    let y = bounds.y;

    // 确保右边界不超出
    if (x + bounds.width > workArea.x + workArea.width)
        x = workArea.x + workArea.width - bounds.width;

    // 确保下边界不超出
    if (y + bounds.height > workArea.y + workArea.height)
        y = workArea.y + workArea.height - bounds.height;

    // 确保左/上边界不小于屏幕
    if (x < workArea.x) x = workArea.x;
    if (y < workArea.y) y = workArea.y;

    win.setBounds({ x, y, width: bounds.width, height: bounds.height },animate);
}

export const headerFooterHeight = 92;

export function getLogicalWH(physicalWidth, physicalHeight) {
    physicalWidth = physicalWidth || 1280;
    physicalHeight = physicalHeight || 720;
    if(physicalHeight > 2000){
        physicalWidth = physicalWidth * 0.85;
        physicalHeight = physicalHeight * 0.85;
    }
    // else if(physicalHeight > 1080){
    //     physicalWidth = physicalWidth * 0.9;
    //     physicalHeight = physicalHeight * 0.9;
    // }

    const scaleFactor = screen.getPrimaryDisplay().scaleFactor;
    const logicalWidth = Math.round(physicalWidth / scaleFactor);
    const logicalHeight = Math.round(physicalHeight / scaleFactor) + 90;
    return [logicalWidth,logicalHeight];
}

export function isFullScreen(window) {
    const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
    const { width: w, height: h } = window.getBounds();
    return w > sw - 20 && h > sh - 60;
}

export async function loadLargeJson(fileTreeJsonFile){
    return new Promise((resolve, reject) => {
        fs.readFile(fileTreeJsonFile, 'utf8', (err, content) => {
            if (err) {
                reject(err);
                return;
            }

            try {
                // 使用setTimeout避免阻塞事件循环
                setTimeout(() => {
                    try {
                        const fileTree = JSON.parse(content);
                        resolve(fileTree.Content);
                    } catch (parseError) {
                        reject(parseError);
                    }
                }, 0);
            } catch (error) {
                reject(error);
            }
        });
    });
}