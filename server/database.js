import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import fs from 'fs';
import config from "../electron/config.js";

// 数据库连接类
class DatabaseService {
    constructor() {
        this.db = null;
    }

    // 连接数据库
    async connect() {
        // console.log('Connected!.........................................................');
        if(this.db) return this.db;

        if (!fs.existsSync(config.dbDir)) {
            fs.mkdirSync(config.dbDir, { recursive: true });
        }

        this.db = await open({
            filename: config.databasePath,
            driver: sqlite3.Database
        });
        await this.db.exec(`
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
        `);
        return this.db;
    }

    // 初始化数据库
    async init() {
        await this.connect();

        return this;
    }

    // 关闭连接
    async close() {
        if (this.db) {
            await this.db.close();
            this.db = null;
        }
    }
}

// 创建单例实例
export const databaseService = new DatabaseService();