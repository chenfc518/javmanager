import {spawn} from 'child_process';
import config from "./config.js";

export function listIsoFiles(isoPath){
    return new Promise((resolve, reject) => {
        const child = spawn(config.m7zExePath, ['l', isoPath], {
            windowsHide: true,
            stdio: 'pipe'
        });

        let output = '';

        child.stdout.on('data', (data) => {
            output += data.toString();
        });

        child.stderr.on('data', (data) => {
            console.error('7z error:', data.toString());
        });

        child.on('close', () => {
            resolve(output); // 返回文件结构
        });

        child.on('error', reject);
    });
}

export async function isBluray(isoPath){
    const files = await listIsoFiles(isoPath);
    if(files.includes('BDMV\\STREAM')){
        return true;
    }
    return false;
}