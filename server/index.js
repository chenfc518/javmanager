import sqlite3 from "sqlite3";
import {open} from 'sqlite'

import express from 'express';
import cors from 'cors';
import api from './api.js';
import { fileURLToPath } from 'url';
import path from 'path';
import {getVolumeSerial, getDriveBySerial, getVideoInfo} from "../common/Tools.js";
import {databaseService} from "./database.js";
import {insertNFOToDB, scanFolder} from "./DBUtils.js";
import klaw from "klaw";
import fs from "fs";


import {getDmmCoverUrl} from "./spider_jav.js";


const app = express();
const port = 1101;

//打开数据库连接
// await databaseService.connect();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(cors());
app.use(express.urlencoded({extended:true}));
app.use(express.text());
app.use(express.json());
app.use('/', express.static('web'));

api.setupExpressRoutes(app);

// const dmm = await getDmmCoverUrl('MIST-539')
// console.log('dmm地址，', dmm)

// 启动服务器
async function startServer() {
    // 初始化数据库
    // await initDatabase();

    const PORT = process.env.PORT || port;
    app.listen(PORT, () => {
        console.log(`服务器运行在 http://127.0.0.1:${PORT}`);

    });
}

// const selectFolder = 'G:\\pic_backup\\single\\uploaded\\0401-0600\\convert\\JAV_output';
// let testFolder = 'G:\\pic_backup\\single\\uploaded\\0401-0600\\convert\\JAV_output';
// scanFolder(selectFolder)
// await insertNFOToDB(selectFolder);

// console.log('existsSync:', fs.existsSync(testFolder));
// let date = Date.now();
// const result = await getVideoInfo('G:\\pic_backup\\single\\uploaded\\0401-0600\\convert\\JAV_output\\結菜えま\\ABP-433 結菜えま\\ABP-433-cd1.vob')
// console.log(Date.now() - date);
// const result = getVolumeSerial('D');
// console.log('序列号是',result)
// console.log("盘符是",getDriveBySerial(result))

startServer().catch(console.error);