# JV 管理器 (Electron + Vue 3 + MPV)

基于 **Electron + Vue 3 + Vite + Express + SQLite + MPV** 构建的桌面端视频资源管理与播放器应用，支持本地视频目录扫描、资源元信息管理、多维度筛选排序以及内嵌 MPV 硬件加速播放。

> **说明**：本项目代码大部分由 AI 辅助生成并经人工调试整理。

## 技术栈

- **桌面主进程**：Electron（`main.js`、`preload.js`）
- **前端界面**：Vue 3、Vite、SCSS、`viewerjs` / `v-viewer`
- **后端服务**：Node.js、Express、SQLite (`sqlite3` + `sqlite`)、Node Worker Threads
- **媒体播放与解析**：MPV (`mpv.exe` / `libmpv-2.dll`)、FFprobe (`ffprobe.exe`)、7-Zip (`7z.exe`)

## 主要功能

- **本地媒体库扫描与盘符自适应**
  - 支持扫描本地目录中的视频与 `.nfo` 文件，提取时长、分辨率、演员、标签、片商等信息入库。
  - 通过磁盘卷序列号（`serialnumber`）记录移动硬盘或盘符位置，盘符变化时自动匹配替换，保证视频与封面截图正常读取。
- **内嵌 MPV 播放器**
  - 支持常见视频格式以及蓝光/DVD ISO 镜像播放，提供播放列表、倍速控制、静音/音量调节、全屏与窗口控制。
- **资源管理与查重**
  - 支持添加视频（自动从 ed2k/磁力链接提取番号并查重）、修改视频信息、重新抓取数据、封面/剧照预览与灯箱大图查看。
  - 支持 JavDB Cookie 本地授权（仅保存在本地运行目录），用于辅助元数据抓取。
- **多维筛选与排序**
  - 支持按入库时间、发行日期、文件大小、番号、评分、随机等方式排序，以及按标签、片商、资源类型（ed2k / 磁力 / 字幕）筛选。
- **个人中心与数据备份**
  - 支持收藏、下载列表管理，以及将数据库影片数据分片导出为 JSON 备份。

## 界面预览

![主界面-资源列表](docs/images/home1.jpg)
![主界面-本地视频](docs/images/home2.jpg)
![MPV 播放器](docs/images/player.jpg)
![添加视频](docs/images/add_video.jpg)
![修改视频](docs/images/edit_video.jpg)

## 项目目录结构

```text
├── build/          # Webpack / esbuild 构建脚本
├── common/         # 前后端共用的番号提取、链接解析与系统工具
├── electron/       # Electron 配置、MPV 控制器、ISO 读取及内置工具（mpv / ffmpeg / 7z）
├── public/         # 静态占位图片等公共资源
├── server/         # Express API、SQLite 数据库操作、扫描 Worker 与后台服务
├── src/            # Vue 3 前端源码（页面、弹窗组件、播放器界面、样式与工具）
├── main.js         # Electron 主进程入口
├── preload.js      # Electron 预加载脚本
└── package.json    # 项目依赖与构建脚本
```

## 快速开始

### 1. 环境准备

- **Node.js**（建议 18+）与 **npm**
- **Git LFS**（仓库中的 `mpv.exe`、`libmpv-2.dll`、`ffprobe.exe` 通过 Git LFS 托管）

### 2. 克隆仓库与安装依赖

```bash
# 确保已启用 Git LFS，再克隆仓库以拉取内置播放器二进制文件
git lfs install
git clone <你的仓库地址>
cd electron-app

# 安装 npm 依赖
npm install
```

### 3. 开发模式运行

```bash
npm run dev
```

该命令会同时启动 Express 后端服务、Vite 前端开发服务器和 Electron 桌面窗口。

### 4. 构建与打包

```bash
# 仅构建前端、主进程与服务端产物
npm run build

# 打包为免安装目录（输出至 release/win-unpacked）
npm run pack

# 打包为安装包（输出至 release/）
npm run dist
```

## 数据存储说明

- 打包后的便携版会将配置、SQLite 数据库（`jav.db`）和本地缓存图片保存在运行目录下的 `userData/` 中，不会随源码仓库分发个人数据。
- `server/config/ltx_data/` 在仓库中仅保留 `genres.json`、`genres.type.json` 和 `sample.json` 作为基础配置示例。
