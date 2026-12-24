import {exec} from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const potPath = '/PotPlayer64/PotPlayerMini64.exe'

let video_folder = '/web/public/JAV_output/'



// 当前模块文件路径
const __filename = fileURLToPath(import.meta.url);

// 当前模块所在目录
const __dirname = path.dirname(__filename);


const folder = __dirname.replace(path.sep + "utils","");

// const potplayer_path = folder + potPath;
// video_folder = folder + video_folder;
// const playlist_folder = folder + '/playlist/';
//
// export function play(v_path){
//     const fullPath = video_folder + v_path;
//     // console.log(v_path)
//     exec(`${potplayer_path} /play /current "${fullPath}"`, (err) => {
//         if (err) console.error('启动 PotPlayer 出错：', err)
//         else console.log('PotPlayer 已启动')
//     })
// }

// export function play_all(v_path){
//     const str = decodeURIComponent(v_path);
//     const arr = str.split('|');
//     const videoList = arr.map(elem => video_folder + elem);
//     if(videoList.length > 0){
//         if(videoList.length  === 1){
//             play(arr[0]);
//         }else{
//             const exeArr = ['DAUMPLAYLIST','topindex=0'];
//             for(let i = 0; i < videoList.length; i++){
//                 exeArr.push(`${i+1}*file*${videoList[i]}`);
//             }
//
//             const exeStr = exeArr.join('\n');
//             const dplPath = playlist_folder + 'jav.dpl';
//             // console.log(dplPath)
//             fs.writeFile(dplPath, exeStr, 'utf8', (err) => {
//                 if (err) {
//                     console.error('写文件出错:', err);
//                     return;
//                 }
//                 const cmd = `${potplayer_path} ${dplPath} /autoplay`;
//
//                 exec(cmd, (err) => {
//                     if (err) console.error('启动 PotPlayer 出错：', err)
//                     else console.log('PotPlayer 已启动')
//                 })
//             });
//             // const cmd = `${potplayer_path} /autoplay "${videoList[0]}" ${exeStr}`;
//             // console.log(cmd);
//             // exec(cmd, (err) => {
//             //     if (err) console.error('启动 PotPlayer 出错：', err)
//             //     else console.log('PotPlayer 已启动')
//             // })
//         }
//     }
// }





