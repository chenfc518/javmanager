<script setup>
import { computed, h, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  checkGenres,
  formatFileSize,
  getElectronConfig,
  getFolderBySerialNumber,
  getImageUrl,
  getImageUrl2,
  getMPV,
  isFilterTag,
  isNullNfoValue,
} from '../utils/index.js';
import ImageLightbox from './ImageLightbox.vue';
import CopyBadge from './CopyBadge.vue';

const props = defineProps({
  movie_data: {
    type: Object,
    default: () => ({}),
  },
  modelValue: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['close-click', 'search-click', 'update:modelValue']);
const visible = computed(() => props.modelValue);
const lightboxRef = ref(null);
const scrollContainer = ref(null);

let genresMap = {};
onMounted(async () => {
  const config = await getElectronConfig();
  genresMap = config?.genres || {};
  window.addEventListener('keydown', onModalKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onModalKeydown);
});

// 按 Esc 关闭详情弹窗（如果图片灯箱正开着，则不在这里抢先关闭）
function onModalKeydown(e) {
  if (!visible.value || e.key !== 'Escape') return;
  const lbEl = document.querySelector('.lightbox');
  if (lbEl && getComputedStyle(lbEl).display !== 'none') return;
  closeModal();
}

let targetScrollLeft = 0;
let animating = false;
const smoothScroll = () => {
  animating = true;
  const el = scrollContainer.value;
  if (!el) {
    animating = false;
    return;
  }
  el.scrollLeft += (targetScrollLeft - el.scrollLeft) * 0.2;
  if (Math.abs(targetScrollLeft - el.scrollLeft) > 0.5) {
    requestAnimationFrame(smoothScroll);
  } else {
    el.scrollLeft = targetScrollLeft;
    animating = false;
  }
};

const handleWheel = (e) => {
  e.preventDefault();
  const el = scrollContainer.value;
  if (!el) return;
  targetScrollLeft += e.deltaY;
  targetScrollLeft = Math.max(0, Math.min(targetScrollLeft, el.scrollWidth - el.clientWidth));
  if (!animating) smoothScroll();
};

const createTags = computed(() => {
  const tagStr = props.movie_data?.tags;
  if (tagStr) {
    const arr = tagStr.split(',');
    if (arr.length > 0) {
      return arr.filter((item) => {
        if (item && item.indexOf('=') !== -1) {
          return checkGenres(item, genresMap);
        }
        return !isFilterTag(item);
      });
    }
  }
  return [];
});

// 1. 解析所有预览图（精准拆分 web 与 local，一一对应）
const _getFanarts = () => {
  const data = props.movie_data || {};
  const webStr = (data.webextrafanart || '').trim();
  const localStr = (data.local_extrafanart || '').trim();

  const webList = webStr ? webStr.split('|').map(s => s.trim()).filter(Boolean) : [];
  const localList = localStr ? localStr.split('|').map(s => s.trim()).filter(Boolean) : [];

  const maxLen = Math.max(webList.length, localList.length);
  if (maxLen === 0) return [];

  const list = [];
  for (let i = 0; i < maxLen; i++) {
    const web = webList[i] || '';
    const local = localList[i] || '';
    list.push({ web, local, index: i });
  }
  return list;
};

// 情况 1：图片没有，直接隐藏整个预览区域
const hasFanarts = computed(() => _getFanarts().length > 0);
const hasPlot = computed(() => Boolean(props.movie_data?.originalplot));

const createVideoList = computed(() => {
  const data = props.movie_data || {};
  if (data.vtype !== 'local') {
    if (data.resources && data.resources.length > 0) {
      return data.resources;
    }
    return data.videolist ? [data.videolist] : [];
  } else {
    const str = data.videolist;
    return str ? str.split('|').filter(Boolean) : [];
  }
});

function createCom(type) {
  const data = props.movie_data || {};
  let _value = '';
  switch (type) {
    case 'director':
      _value = data.director;
      break;
    case 'maker':
      _value = data.maker;
      break;
    case 'publisher':
      _value = data.publisher;
      break;
    case 'actor':
      _value = data.actor;
      break;
  }

  if (isNullNfoValue(_value)) {
    return h('span', { class: 'meta-empty' }, '未知');
  }

  return h(
      'a',
      {
        class: 'tag-label',
        href: 'javascript:void(0)',
        onClick: (e) => {
          e.preventDefault();
          emit('search-click', type, _value);
        },
      },
      _value
  );
}

const actors = computed(() => {
  if (props.movie_data?.actor) {
    return props.movie_data.actor.split(',').filter(Boolean);
  }
  return [];
});

function clickActorLabel(act) {
  emit('search-click', 'actor', act);
}

function clickTag(tag) {
  emit('search-click', 'tag', tag);
}

watch(visible, (val) => {
  if (val) {
    targetScrollLeft = 0;
    const el = scrollContainer.value;
    if (el) el.scrollLeft = 0;
  }
});

async function playMovie(videoPath) {
  let path = `${getFolderBySerialNumber(props.movie_data?.serialnumber)}\\${videoPath}`;
  path = path.replaceAll(/\//g, '\\');
  await getMPV().createWindow({
    videoPaths: [path],
  });
}

const displayTiles = ref([]);
const isTilesLoading = ref(false); //加载中状态
const pendingImagesCount = ref(0); // 记录还有几张图正在加载中
let taskVersion = 0;

// 提取当前所有完整大图原图（去重且保持顺序，用于灯箱完整长图多图拼接）
const fullImagesList = computed(() => {
  const seen = new Set();
  const list = [];
  for (const item of displayTiles.value) {
    const s = item.fullSrc || item.src;
    if (s && !seen.has(s)) {
      seen.add(s);
      list.push(s);
    }
  }
  return list;
});

// 组装图片加载任务（优先本地缓存，网络地址作为回退兜底）
const createPreviewImages = computed(() => {
  const arr = _getFanarts();
  if (arr.length === 0) return [];

  return arr.map((item) => {
    let localUrl = '';
    if (item.local) {
      localUrl = window.get_cache_img_url ? window.get_cache_img_url(item.local) : item.local;
    }
    const webUrl = item.web || '';
    return {
      src: localUrl || webUrl,
      fallbackSrc: webUrl,
      index: item.index,
    };
  });
});

watch(
    [visible, createPreviewImages],
    async ([isOpen, list]) => {
      const version = ++taskVersion;
      displayTiles.value = [];

      if (!isOpen || !list || list.length === 0) {
        isTilesLoading.value = false;
        pendingImagesCount.value = 0;
        return;
      }

      isTilesLoading.value = true;
      pendingImagesCount.value = list.length;

      // 并发加载所有图，哪张先加载完就立刻 push 进 displayTiles 渲染出来
      await Promise.all(
          list.map(async (item) => {
            try {
              const size = await getImageSize(item.src, item.fallbackSrc);
              if (version !== taskVersion) return;

              // 加载完全失败的图直接跳过，不渲染裂图
              if (!size) return;

              const effectiveSrc = size.src;
              const isLocalVideo = props.movie_data?.vtype === 'local';
              const grid = isLocalVideo ? null : (size.pixelGrid || calcGridTiles(size.w, size.h));

              if (!grid) {
                displayTiles.value.push({
                  isTile: false,
                  src: effectiveSrc,
                  fullSrc: effectiveSrc,
                  fallbackSrc: item.fallbackSrc,
                  _retried: false,
                  _failed: false,
                });
              } else {
                const newTiles = grid.tiles.map((tile) => ({
                  isTile: true,
                  src: effectiveSrc,
                  fullSrc: effectiveSrc,
                  fallbackSrc: item.fallbackSrc,
                  _retried: false,
                  _failed: false,
                  ar: tile.ar,
                  style: {
                    width: `${(1 / tile.w) * 100}%`,
                    height: 'auto',
                    transform: `translate3d(${-tile.x * 100}%, ${-tile.y * 100}%, 0)`,
                  },
                }));
                displayTiles.value.push(...newTiles);
              }
            } finally {
              if (version === taskVersion) {
                pendingImagesCount.value = Math.max(0, pendingImagesCount.value - 1);
              }
            }
          })
      );

      if (version === taskVersion) {
        isTilesLoading.value = false;
        pendingImagesCount.value = 0;
      }
    },
    { immediate: true }
);

function closeModal() {
  emit('update:modelValue', false);
  emit('close-click');
  // taskVersion++; // 中断所有后台计算
  // displayTiles.value = [];
  // isTilesLoading.value = false;
}

/**
 * 终极自适应切片算法（补全 2列 4:3 与 7行高顶栏支持）
 */
function calcGridTiles(imgWidth, imgHeight, knownHeaderPx = null) {
  if (imgWidth <= 0 || imgHeight <= 0) return null;
  const ratio = imgWidth / imgHeight;
  if (ratio >= 0.80 || imgHeight < 700) return null;

  // 若 Canvas 已经测出了精确顶栏高度，直接反推最吻合的列数和行数
  if (knownHeaderPx !== null && knownHeaderPx >= 0) {
    const gridH = imgHeight - knownHeaderPx;
    const fastPresets = [
      { cols: 2, rows: 10, ar: 16 / 9 }, { cols: 2, rows: 20, ar: 16 / 9 },
      { cols: 2, rows: 20, ar: 4 / 3 },  { cols: 2, rows: 10, ar: 4 / 3 },
      { cols: 3, rows: 10, ar: 16 / 9 }, { cols: 3, rows: 12, ar: 16 / 9 },
      { cols: 3, rows: 10, ar: 4 / 3 },  { cols: 3, rows: 12, ar: 4 / 3 },
      { cols: 4, rows: 10, ar: 16 / 9 }, { cols: 4, rows: 12, ar: 16 / 9 },
      { cols: 4, rows: 13, ar: 1.42 },   { cols: 4, rows: 14, ar: 16 / 9 },
      { cols: 4, rows: 10, ar: 4 / 3 },
    ];
    let matched = null;
    let minDiff = Infinity;
    for (const p of fastPresets) {
      const cellW = imgWidth / p.cols;
      const rowPitch = gridH / p.rows;
      const diff = Math.abs(cellW / rowPitch - p.ar);
      if (diff < minDiff && diff < 0.12) {
        minDiff = diff;
        matched = { cols: p.cols, rows: p.rows, headerPx: knownHeaderPx, cellW, rowPitch };
      }
    }
    if (matched) {
      const { cols, rows, headerPx, cellW, rowPitch } = matched;
      const effectiveShotH = rowPitch * 0.94;
      const finalAR = Number((cellW / effectiveShotH).toFixed(4));
      const tiles = [];
      for (let r = 0; r < rows; r++) {
        const yRatio = (headerPx + r * rowPitch + 1) / imgHeight;
        for (let c = 0; c < cols; c++) {
          tiles.push({ x: c / cols, y: yRatio, w: 1 / cols, h: effectiveShotH / imgHeight, ar: finalAR });
        }
      }
      return { tiles, cols, rows, ar: finalAR };
    }
  }

  const CANDIDATES = [
    // 2 列系列（同时覆盖 16:9 和 4:3）
    { cols: 2, rows: 10, ar: 16 / 9 },
    { cols: 2, rows: 12, ar: 16 / 9 },
    { cols: 2, rows: 15, ar: 16 / 9 },
    { cols: 2, rows: 20, ar: 16 / 9 },
    { cols: 2, rows: 10, ar: 4 / 3 },
    { cols: 2, rows: 12, ar: 4 / 3 },
    { cols: 2, rows: 15, ar: 4 / 3 },
    { cols: 2, rows: 20, ar: 4 / 3 }, // 👈 补全：SOE-024 (1440x1080 2列20行)

    // 3 列系列
    { cols: 3, rows: 10, ar: 16 / 9 },
    { cols: 3, rows: 12, ar: 16 / 9 },
    { cols: 3, rows: 10, ar: 4 / 3 },
    { cols: 3, rows: 12, ar: 4 / 3 },
    { cols: 3, rows: 14, ar: 16 / 9 },

    // 4 列系列
    { cols: 4, rows: 10, ar: 16 / 9 },
    { cols: 4, rows: 12, ar: 16 / 9 },
    { cols: 4, rows: 13, ar: 1.42 },
    { cols: 4, rows: 13, ar: 16 / 9 },
    { cols: 4, rows: 14, ar: 16 / 9 },
    { cols: 4, rows: 10, ar: 4 / 3 },
    { cols: 4, rows: 12, ar: 4 / 3 },
  ];

  let best = null;
  let minScore = Infinity;

  for (const item of CANDIDATES) {
    const cellW = imgWidth / item.cols;
    const shotH = cellW / item.ar;
    const totalGridH = shotH * item.rows;
    const headerPx = imgHeight - totalGridH;

    // 放宽上限至 210px（兼容 6~7 行文字的较厚顶栏），下限 -30px 兼容无顶栏图
    if (headerPx >= -30 && headerPx <= 210) {
      // 真实顶栏一般不会超过图片宽度的 6.2%；多行场景下多余的高度是行间白缝，平摊进 rowPitch 里
      const maxRealHeader = Math.round(imgWidth * 0.062);
      const safeHeader = item.rows >= 15 && headerPx > maxRealHeader
          ? maxRealHeader
          : Math.max(0, headerPx);
      const actualRowPitch = (imgHeight - safeHeader) / item.rows;

      const arDiff = Math.abs(actualAR - item.ar);
      const negPenalty = headerPx < 0 ? Math.abs(headerPx) * 0.002 : 0;
      const score = arDiff + negPenalty;

      if (score < minScore) {
        minScore = score;
        best = {
          cols: item.cols,
          rows: item.rows,
          headerPx: safeHeader,
          cellW,
          rowPitch: actualRowPitch,
        };
      }
    }
  }

  // 兜底方案：同时测试“无顶栏(0px)”和“常见顶栏(90px)”，不再写死 0px
  if (!best) {
    for (const c of [2, 3, 4]) {
      const cellW = imgWidth / c;
      for (const estHeader of [90, 0]) {
        for (let r = 8; r <= 24; r++) {
          const rowPitch = (imgHeight - estHeader) / r;
          const currentAR = cellW / rowPitch;
          if (currentAR >= 1.25 && currentAR <= 1.88) {
            const arDiff = Math.min(
                Math.abs(currentAR - 16 / 9),
                Math.abs(currentAR - 4 / 3)
            );
            if (arDiff < minScore) {
              minScore = arDiff;
              best = {
                cols: c,
                rows: r,
                headerPx: estHeader,
                cellW,
                rowPitch,
              };
            }
          }
        }
      }
    }
  }

  if (!best) return null;

  const { cols, rows, headerPx, cellW, rowPitch } = best;

  // 底部收拢 6% 缓冲，彻底压掉下一行杂色和底边白线
  const effectiveShotH = rowPitch * 0.94;
  const finalAR = Number((cellW / effectiveShotH).toFixed(4));

  const wRatio = 1 / cols;
  const hRatio = effectiveShotH / imgHeight;

  const tiles = [];
  for (let r = 0; r < rows; r++) {
    const yPx = headerPx + r * rowPitch + 1;
    const yRatio = yPx / imgHeight;

    for (let c = 0; c < cols; c++) {
      const xPx = c * cellW;
      const xRatio = xPx / imgWidth;

      tiles.push({
        x: xRatio,
        y: yRatio,
        w: wRatio,
        h: hRatio,
        ar: finalAR,
      });
    }
  }

  return { tiles, cols, rows, ar: finalAR };
}

/**
 * 通过 Canvas 扫描真实像素，精确抠除顶部信息栏、左右白边及行间白缝/投影阴影
 * 若图片跨域无法读取像素或无明显分割缝，自动返回 null 或仅返回探测到的顶栏高度交给公式计算
 */
function detectGridByCanvas(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w <= 0 || h <= 0 || w / h >= 0.80 || h < 700) return null;

  try {
    const scale = Math.min(1, 1000 / w);
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);

    const data = ctx.getImageData(0, 0, cw, ch).data;
    canvas.width = 0;
    canvas.height = 0;

    const isPureWhite = (r, g, b) => r >= 242 && g >= 242 && b >= 242;
    const isPureBlack = (r, g, b) => r <= 16 && g <= 16 && b <= 16;
    const isWhiteOrShadow = (r, g, b) => {
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      return min > 210 && (max - min) < 20;
    };

    // 1. 判断顶部底色（纯白 / 纯黑）
    let topWhite = 0, topBlack = 0, topTotal = 0;
    for (let x = 0; x < cw; x += 2) {
      const i = (1 * cw + x) * 4;
      if (isPureWhite(data[i], data[i + 1], data[i + 2])) topWhite++;
      else if (isPureBlack(data[i], data[i + 1], data[i + 2])) topBlack++;
      topTotal++;
    }
    const isWhiteBg = topWhite / topTotal >= 0.65;
    const isBlackBg = topBlack / topTotal >= 0.65;

    // 2. 全宽扫描寻找顶栏精确结束行（连续 8 行非顶栏底色才确认进入第 1 行）
    let headerEndY = 0;
    if (isWhiteBg || isBlackBg) {
      const checkPure = isWhiteBg ? isPureWhite : isPureBlack;
      const maxHeaderScan = Math.min(Math.floor(ch * 0.14), Math.round(210 * scale));
      let nonBgStreak = 0;

      for (let y = 0; y < maxHeaderScan; y++) {
        let match = 0, total = 0;
        for (let x = 0; x < cw; x += 2) {
          const i = (y * cw + x) * 4;
          if (checkPure(data[i], data[i + 1], data[i + 2])) match++;
          total++;
        }
        if (match / total < 0.62) {
          nonBgStreak++;
          if (nonBgStreak >= 8) {
            headerEndY = Math.max(0, y - 7);
            break;
          }
        } else {
          nonBgStreak = 0;
        }
      }
    }

    // 3. 优先检测是否有明显白边/黑边间隙（如 HTMS-111 这种带白框投影的 VTM 图）
    const checkGap = isWhiteBg ? isWhiteOrShadow : isPureBlack;
    const sampleYList = [];
    for (let k = 0; k < 50; k++) {
      sampleYList.push(Math.min(ch - 1, Math.floor(headerEndY + ((ch - headerEndY) * (k + 0.5)) / 50)));
    }

    const colIsGap = new Uint8Array(cw);
    for (let x = 0; x < cw; x++) {
      let gapHits = 0;
      for (const y of sampleYList) {
        const i = (y * cw + x) * 4;
        if (checkGap(data[i], data[i + 1], data[i + 2])) gapHits++;
      }
      if (gapHits / sampleYList.length > 0.86) colIsGap[x] = 1;
    }

    const colBands = [];
    let inBand = false, bandStart = 0;
    for (let x = 0; x < cw; x++) {
      if (!colIsGap[x] && !inBand) {
        inBand = true;
        bandStart = x;
      } else if (colIsGap[x] && inBand) {
        inBand = false;
        if (x - bandStart >= cw * 0.14) colBands.push([bandStart, x]);
      }
    }
    if (inBand && cw - bandStart >= cw * 0.14) colBands.push([bandStart, cw]);

    const rowBands = [];
    if (colBands.length >= 2) {
      const rowIsGap = new Uint8Array(ch);
      for (let y = headerEndY; y < ch; y++) {
        let gapHits = 0, total = 0;
        for (const [cx1, cx2] of colBands) {
          for (let x = cx1; x < cx2; x += 3) {
            const i = (y * cw + x) * 4;
            if (checkGap(data[i], data[i + 1], data[i + 2])) gapHits++;
            total++;
          }
        }
        if (total > 0 && gapHits / total > 0.90) rowIsGap[y] = 1;
      }

      let rIn = false, rStart = headerEndY;
      for (let y = headerEndY; y < ch; y++) {
        if (!rowIsGap[y] && !rIn) {
          rIn = true;
          rStart = y;
        } else if (rowIsGap[y] && rIn) {
          rIn = false;
          if (y - rStart >= Math.round(60 * scale)) rowBands.push([rStart, y]);
        }
      }
      if (rIn && ch - rStart >= Math.round(60 * scale)) rowBands.push([rStart, ch]);
    }

    // 情况 A：带明显间隙框的 VTM 图，直接返回精确框选坐标
    if (colBands.length >= 2 && rowBands.length >= 6) {
      const tiles = [];
      let avgAR = 16 / 9;
      for (const [ry1, ry2] of rowBands) {
        for (const [cx1, cx2] of colBands) {
          const padX = Math.max(1, (cx2 - cx1) * 0.015);
          const padY = Math.max(1, (ry2 - ry1) * 0.015);
          const x = (cx1 + padX) / cw;
          const y = (ry1 + padY) / ch;
          const tw = (cx2 - cx1 - padX * 2) / cw;
          const th = (ry2 - ry1 - padY * 2) / ch;
          const ar = Number(((tw * w) / (th * h)).toFixed(4));
          avgAR = ar;
          tiles.push({ x, y, w: tw, h: th, ar });
        }
      }
      return { tiles, cols: colBands.length, rows: rowBands.length, ar: avgAR };
    }

    // 4. 情况 B：无间隙紧密图（如 Javarchive / MTN），通过接缝像素跳变直接测出真实列数 (2/3/4) 和行数！
    const colDiff = new Float32Array(cw);
    const seamYCount = 70;
    const seamYs = [];
    for (let k = 0; k < seamYCount; k++) {
      seamYs.push(Math.min(ch - 2, Math.floor(headerEndY + ((ch - headerEndY) * (k + 0.5)) / seamYCount)));
    }

    for (let x = 2; x < cw - 2; x++) {
      let sum = 0;
      for (const y of seamYs) {
        const iL = (y * cw + (x - 2)) * 4;
        const iR = (y * cw + (x + 2)) * 4;
        sum += Math.abs(data[iL] - data[iR]) + Math.abs(data[iL + 1] - data[iR + 1]) + Math.abs(data[iL + 2] - data[iR + 2]);
      }
      colDiff[x] = sum / seamYCount;
    }

    const getColSpike = (targetX) => {
      let peak = 0;
      for (let dx = -3; dx <= 3; dx++) {
        const x = targetX + dx;
        if (x < 12 || x >= cw - 12) continue;
        let bgSum = 0, bgCnt = 0;
        for (let off = 6; off <= 11; off++) {
          bgSum += colDiff[x - off] + colDiff[x + off];
          bgCnt += 2;
        }
        const spike = colDiff[x] - bgSum / bgCnt;
        if (spike > peak) peak = spike;
      }
      return peak;
    };

    const p2 = getColSpike(Math.round(cw * 0.5));
    const p3 = Math.min(getColSpike(Math.round(cw / 3)), getColSpike(Math.round((cw * 2) / 3)));
    const p4 = Math.min(getColSpike(Math.round(cw * 0.25)), p2, getColSpike(Math.round(cw * 0.75)));

    let detectedCols = 3;
    // 4列要求 1/4, 1/2, 3/4 三条线同时都很强；3列要求 1/3 和 2/3 都强；否则若 1/2 很强则为 2 列
    if (p4 > 25 && p4 > p3 * 1.2 && p4 > p2 * 0.4) {
      detectedCols = 4;
    } else if (p3 > 20 && p3 >= p2 * 0.5) {
      detectedCols = 3;
    } else if (p2 > 20) {
      detectedCols = 2;
    } else {
      return null;
    }

    // 5. 确定列数后，再用同样的水平接缝跳变法直接测出真实行数！
    const gridHCanvas = ch - headerEndY;
    const rowDiff = new Float32Array(ch);
    const seamXs = [];
    for (let k = 0; k < 45; k++) {
      seamXs.push(Math.min(cw - 1, Math.floor((cw * (k + 0.5)) / 45)));
    }

    for (let y = headerEndY + 2; y < ch - 2; y++) {
      let sum = 0;
      for (const x of seamXs) {
        const iT = ((y - 2) * cw + x) * 4;
        const iB = ((y + 2) * cw + x) * 4;
        sum += Math.abs(data[iT] - data[iB]) + Math.abs(data[iT + 1] - data[iB + 1]) + Math.abs(data[iT + 2] - data[iB + 2]);
      }
      rowDiff[y] = sum / seamXs.length;
    }

    const getRowSpike = (targetY) => {
      let peak = 0;
      for (let dy = -3; dy <= 3; dy++) {
        const y = targetY + dy;
        if (y < headerEndY + 12 || y >= ch - 12) continue;
        let bgSum = 0, bgCnt = 0;
        for (let off = 6; off <= 11; off++) {
          bgSum += rowDiff[y - off] + rowDiff[y + off];
          bgCnt += 2;
        }
        const spike = rowDiff[y] - bgSum / bgCnt;
        if (spike > peak) peak = spike;
      }
      return peak;
    };

    const cellWOrig = w / detectedCols;
    const gridHOrig = h - Math.round(headerEndY / scale);
    let bestRows = 10;
    let bestRowScore = -Infinity;

    for (let r = 6; r <= 24; r++) {
      const pitchOrig = gridHOrig / r;
      const ar = cellWOrig / pitchOrig;
      // 只在合理的单格长宽比范围 [1.20, 1.92] 内比较接缝强度
      if (ar < 1.20 || ar > 1.92) continue;

      let totalSpike = 0;
      for (let k = 1; k < r; k++) {
        const seamY = Math.round(headerEndY + (k / r) * gridHCanvas);
        totalSpike += getRowSpike(seamY);
      }
      const avgSpike = totalSpike / (r - 1);
      if (avgSpike > bestRowScore) {
        bestRowScore = avgSpike;
        bestRows = r;
      }
    }

    if (bestRowScore <= 15) return null;

    // 直接用精确测出来的 (headerPx, detectedCols, bestRows) 切片！
    const headerPx = Math.round(headerEndY / scale);
    const rowPitch = (h - headerPx) / bestRows;
    const effectiveShotH = rowPitch * 0.94;
    const finalAR = Number((cellWOrig / effectiveShotH).toFixed(4));

    const tiles = [];
    for (let r = 0; r < bestRows; r++) {
      const yRatio = (headerPx + r * rowPitch + 1) / h;
      for (let c = 0; c < detectedCols; c++) {
        tiles.push({
          x: c / detectedCols,
          y: yRatio,
          w: 1 / detectedCols,
          h: effectiveShotH / h,
          ar: finalAR,
        });
      }
    }

    return { tiles, cols: detectedCols, rows: bestRows, ar: finalAR };
  } catch {
    return null;
  }
}

/**
 * 稳健读取单张图片尺寸并尝试像素级识别网格（支持本地优先、代理转发与兜底）
 */
function getImageSize(src, fallbackSrc, timeoutMs = 12000) {
  if (!src) return Promise.resolve(null);

  // 判断是否为本地同源/Express服务图片（可安全开启 crossOrigin 给 canvas 读像素）
  const isLocalService = src.includes('/cache_images/') || src.includes('localhost') || src.includes('127.0.0.1');
  // 如果是纯外链且你配置了 /api/proxy_img，可优先通过本地转发以便 canvas 读取像素
  const loadSrc = isLocalService
      ? src
      : (window.get_api_url
          ? window.get_api_url(`api/proxy_img?url=${encodeURIComponent(src)}&serialnumber=${encodeURIComponent(props.movie_data?.serialnumber || '')}`)
          : src);

  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    // 只有走本地服务时才加 anonymous，避免纯外链缺少 CORS 头导致图片裂开
    if (isLocalService || loadSrc.includes('/api/proxy_img')) {
      img.crossOrigin = 'anonymous';
    }

    let step = 0; // 0: 主地址/代理, 1: 原始直连兜底, 2: fallbackSrc兜底
    let settled = false;

    const done = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };

    const timer = setTimeout(() => {
      img.src = '';
      done(null);
    }, timeoutMs);

    img.onload = async () => {
      try {
        // 关键：强制在后台提前把几兆的大图解码成像素，避免挂载后“瞬间蹦出来”闪屏
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {}

      if (settled) return;
      const pixelGrid = detectGridByCanvas(img);
      done({
        w: img.naturalWidth,
        h: img.naturalHeight,
        src: img.src,
        pixelGrid,
      });
    };

    img.onerror = () => {
      if (step === 0 && loadSrc !== src) {
        // 如果本地 /api/proxy_img 失败，退回直连（不加 crossOrigin）
        step = 1;
        img.removeAttribute('crossorigin');
        img.src = src;
        return;
      }
      if (step <= 1 && fallbackSrc && fallbackSrc !== src) {
        step = 2;
        img.removeAttribute('crossorigin');
        img.src = fallbackSrc;
        return;
      }
      done(null);
    };

    img.src = loadSrc;
  });
}

// 缩略图渲染后发生意外加载失败时的兜底（防死循环）
function onTileImgError(e, item) {
  const img = e.target;
  const currentSrc = img.getAttribute('src') || '';

  if (
      !item._retried &&
      item.fallbackSrc &&
      item.fallbackSrc.startsWith('http') &&
      item.fallbackSrc !== currentSrc
  ) {
    item._retried = true;
    img.src = item.fallbackSrc;
    return;
  }

  item._failed = true;
}

function getTag(tag) {
  if (tag && tag.indexOf('=') !== -1) {
    if (genresMap && genresMap[tag]) {
      return genresMap[tag][0];
    }
    return '';
  }
  return tag;
}

function getCopyLinkObj(link) {
  let size = props.movie_data?.file_size;
  if (!link) return {};
  let _link = link;
  if (typeof _link === 'object') {
    _link = link.link || link.url;
    size = link.size || size;
  }
  return { link: _link, size };
}

function getCopyLink(link) {
  return getCopyLinkObj(link).link || '';
}

function getCopyStr(link) {
  const obj = getCopyLinkObj(link);
  let str = '';
  const size = obj.size;
  const _link = obj.link;

  if (size > 0) {
    str = formatFileSize(size, 2);
  }

  if (_link?.indexOf('ed2k') !== -1) {
    return 'ed2k ' + str;
  } else if (_link?.indexOf('magnet') !== -1) {
    return '磁力 ' + str;
  }
  return '链接';
}

const posterRetried = ref(false);
const posterFailed = ref(false);

const posterSrc = computed(() => {
  const d = props.movie_data || {};
  return getImageUrl(d.webfanart, d.serialnumber, d.local_fanart) || '';
});

// 切换视频或重新打开详情框时重置封面加载状态
watch([visible, () => props.movie_data?.id, posterSrc], () => {
  posterRetried.value = false;
  posterFailed.value = false;
});

function onImgError(e) {
  const img = e.target;
  const fallbackUrl = props.movie_data?.webfanart;

  // 若本地缓存图加载失败且存在不同的网络地址，回退重试一次
  if (
      !posterRetried.value &&
      fallbackUrl &&
      fallbackUrl.startsWith('http') &&
      fallbackUrl !== img.getAttribute('src')
  ) {
    posterRetried.value = true;
    img.src = fallbackUrl;
    return;
  }

  // 无兜底或兜底也失败 -> 切换为占位视图
  posterFailed.value = true;
}

const skeletonCount = computed(() => {
  if (!isTilesLoading.value) return 0;
  // 还没有任何图加载出来时，默认显示 6 个骨架卡铺满横向条
  if (displayTiles.value.length === 0) return 6;
  // 已经有先加载好的图显示时，末尾按剩余数量显示（最多 4 个）
  return Math.min(4, Math.max(1, pendingImagesCount.value));
});
</script>

<template>
  <Teleport to="body">
    <Transition name="detail-fade">
      <div v-if="visible" class="md-backdrop" @click.self="closeModal">
        <div class="md-window" role="dialog" aria-modal="true">
          <!-- 顶部标题栏（统一暗黑风格） -->
          <div class="md-header">
            <div class="md-header-left">
              <span v-if="props.movie_data?.num" class="md-header-num">
                {{ props.movie_data.num }}
              </span>
              <h2 class="md-header-title" :title="props.movie_data?.title">
                {{ props.movie_data?.title || '影片详情' }}
              </h2>
            </div>

            <button
                type="button"
                class="md-close-btn"
                title="关闭 (Esc)"
                aria-label="关闭"
                @click="closeModal"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          <!-- 内容滚动区 -->
          <div class="md-c-details">
            <!-- 上半部分：封面 + 详情信息面板 -->
            <div class="md-c-details-1">
              <div class="d-poster-wrap">
                <img
                    v-if="posterSrc && !posterFailed"
                    class="d-movie-poster"
                    :src="posterSrc"
                    :alt="props.movie_data?.num"
                    @error="onImgError"
                    referrerpolicy="no-referrer"
                />
                <div v-else class="d-poster-placeholder">
                  <svg class="d-placeholder-icon" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="8" y="14" width="48" height="36" rx="5" stroke="currentColor" stroke-width="2" />
                    <circle cx="23" cy="27" r="4" stroke="currentColor" stroke-width="2" />
                    <path d="M12 44L25 32L34 40L42 33L52 44" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span class="d-placeholder-text">暂无封面</span>
                </div>
              </div>

              <div class="d-movie-info">
                <div class="info-row">
                  <div class="info-label">番号</div>
                  <div class="info-value">
                    <CopyBadge
                        class="copy-btn-style2 num-copy-btn"
                        :text="props.movie_data?.num || ''"
                    />
                  </div>
                </div>

                <div class="info-row">
                  <div class="info-label">发行日期</div>
                  <div class="info-value num-text">
                    {{ props.movie_data?.releasedate || '未知' }}
                  </div>
                </div>

                <div v-if="props.movie_data?.runtime > 0" class="info-row">
                  <div class="info-label">时长</div>
                  <div class="info-value num-text">
                    {{ props.movie_data.runtime }} 分钟
                  </div>
                </div>

                <div class="info-row">
                  <div class="info-label">导演</div>
                  <div class="info-value">
                    <component :is="createCom('director')" />
                  </div>
                </div>

                <div class="info-row">
                  <div class="info-label">制作商</div>
                  <div class="info-value">
                    <component :is="createCom('maker')" />
                  </div>
                </div>

                <div class="info-row">
                  <div class="info-label">发行商</div>
                  <div class="info-value">
                    <component :is="createCom('publisher')" />
                  </div>
                </div>

                <div v-if="createTags.length > 0" class="info-row">
                  <div class="info-label">类别</div>
                  <div class="tag-label-container">
                    <a
                        v-for="(tag, idx) in createTags"
                        :key="idx"
                        href="javascript:void(0)"
                        class="tag-label"
                        @click.prevent="clickTag(tag)"
                    >
                      {{ getTag(tag) }}
                    </a>
                  </div>
                </div>

                <div v-if="actors.length > 0" class="info-row">
                  <div class="info-label">演员</div>
                  <div class="tag-label-container">
                    <a
                        v-for="(act, idx) in actors"
                        :key="idx"
                        href="javascript:void(0)"
                        class="tag-label actor-tag"
                        @click.prevent="clickActorLabel(act)"
                    >
                      {{ act }}
                    </a>
                  </div>
                </div>

                <div v-if="createVideoList.length > 0" class="info-row">
                  <div class="info-label">
                    {{ props.movie_data?.vtype === 'local' ? '播放' : '下载链接' }}
                  </div>
                  <div class="tag-label-container">
                    <template v-for="(video, idx) in createVideoList" :key="idx">
                      <!-- 本地播放按钮 (CD1, CD2...) -->
                      <button
                          v-if="props.movie_data?.vtype === 'local'"
                          type="button"
                          class="video-play-btn"
                          @click.prevent="playMovie(video)"
                      >
                        <svg class="play-svg" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                        </svg>
                        <span>CD{{ idx + 1 }}</span>
                      </button>

                      <!-- 磁力 / ed2k 复制按钮 -->
                      <CopyBadge
                          v-else
                          class="copy-link-btn"
                          :text="'复制 ' + getCopyStr(video)"
                          :copy-text="getCopyLink(video)"
                      />
                    </template>
                  </div>
                </div>
              </div>
            </div>

            <!-- 中间部分：缩略图预览横向条 -->
            <!-- 中间部分：缩略图预览横向条 -->
            <div v-show="isTilesLoading || displayTiles.length > 0" class="thumb-section">
              <div
                  ref="scrollContainer"
                  v-wheel-listener="handleWheel"
                  class="image-list thumb-container"
              >
                <!-- 1. 已解码就绪的图片（平滑淡入） -->
                <template v-for="(item, i) in displayTiles" :key="i">
                  <div v-if="item._failed" class="preview-img tile-error-box">
                    <span>加载失败</span>
                  </div>

                  <div
                      v-else-if="item.isTile"
                      class="preview-img preview-tile-box tile-fade-enter"
                      :style="{ aspectRatio: item.ar }"
                      @click="lightboxRef?.open(i)"
                  >
                    <img
                        :src="item.src"
                        alt=""
                        referrerpolicy="no-referrer"
                        class="preview-tile-img"
                        :style="item.style"
                        @error="(e) => onTileImgError(e, item)"
                    />
                  </div>

                  <img
                      v-else
                      class="preview-img tile-fade-enter"
                      :src="item.src"
                      referrerpolicy="no-referrer"
                      @click="lightboxRef?.open(i)"
                      @error="(e) => onTileImgError(e, item)"
                  />
                </template>

                <!-- 2. 多图场景：部分图已先出来时，末尾追加剩余数量的骨架卡 -->
                <template v-if="isTilesLoading && displayTiles.length > 0">
                  <div
                      v-for="n in Math.min(4, Math.max(1, pendingImagesCount))"
                      :key="`sk-tail-${n}`"
                      class="preview-img tile-skeleton"
                  ></div>
                </template>
              </div>

              <!-- 3. 初始骨架覆盖层：出图瞬间平滑淡出，和下方淡入的图片无缝交融 -->
              <Transition name="sk-crossfade">
                <div v-if="isTilesLoading && displayTiles.length === 0" class="skeleton-overlay">
                  <div
                      v-for="n in 6"
                      :key="`sk-${n}`"
                      class="preview-img tile-skeleton"
                  ></div>
                </div>
              </Transition>
            </div>

            <!-- 底部：简介卡片 -->
            <div v-if="hasPlot" class="plot-c">
              <span class="s-plot">简介</span>
              <p class="plot-text">{{ props.movie_data?.originalplot || '' }}</p>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>

  <!-- 预览大图灯箱 -->
  <ImageLightbox
      ref="lightboxRef"
      :items="displayTiles"
      :full-images="fullImagesList"
      :code="props.movie_data?.num || ''"
      :title="props.movie_data?.title || ''"
      :top-offset="30"
  />
</template>

<style scoped>
/* 遮罩层：避开 Electron 30px 顶部标题栏，z-index 低于灯箱(2000) */
.md-backdrop {
  position: fixed;
  top: 30px;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2200;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

/* 弹窗主体：与主界面、ResourceModal 完全统一的深炭灰玻璃卡片 */
.md-window {
  width: min(94vw, 1120px);
  max-height: calc(100vh - 76px);
  background: #14161c;
  border: 1px solid #282b36;
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: #e5e7eb;
}

/* 顶部标题栏 */
.md-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 20px;
  background: #181a22;
  border-bottom: 1px solid #252834;
  flex-shrink: 0;
}

.md-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.md-header-num {
  padding: 2px 9px;
  border-radius: 6px;
  background: #101217;
  border: 1px solid #2e3240;
  color: #f45873;
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

.md-header-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #f3f4f6;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.md-close-btn {
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid #2d313f;
  border-radius: 8px;
  background: #20232d;
  color: #9ca3af;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.15s ease;
}

.md-close-btn svg {
  width: 15px;
  height: 15px;
}

.md-close-btn:hover {
  background: rgba(244, 88, 115, 0.16);
  border-color: rgba(244, 88, 115, 0.6);
  color: #f45873;
}

/* 内部主滚动区 */
.md-c-details {
  padding: 18px 20px 22px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.md-c-details::-webkit-scrollbar {
  width: 6px;
}
.md-c-details::-webkit-scrollbar-track {
  background: transparent;
}
.md-c-details::-webkit-scrollbar-thumb {
  background: #2c2f3a;
  border-radius: 9999px;
}
.md-c-details::-webkit-scrollbar-thumb:hover {
  background: #404556;
}

/* 上半区：左侧封面 + 右侧详情 */
.md-c-details-1 {
  display: flex;
  align-items: flex-start;
  gap: 18px;
}

.d-poster-wrap {
  width: 56%;
  max-width: 610px;
  flex-shrink: 0;
  aspect-ratio: 1.48 / 1;
  border-radius: 10px;
  overflow: hidden;
  background: #0e0f12;
  border: 1px solid #262934;
}

.d-movie-poster {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 右侧信息面板 */
.d-movie-info {
  flex: 1;
  min-width: 0;
  padding: 14px 16px;
  border-radius: 12px;
  background: #181a22;
  border: 1px solid #242732;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.info-row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  font-size: 13px;
  line-height: 1.5;
}

.info-label {
  width: 64px;
  flex-shrink: 0;
  color: #787d8a;
  font-size: 12.5px;
  text-align: right;
}

.info-value {
  flex: 1;
  min-width: 0;
  color: #e5e7eb;
}

.num-text {
  font-variant-numeric: tabular-nums;
}

.d-movie-info :deep(.meta-empty) {
  color: #5b606e;
  font-size: 12.5px;
}

/* 标签与点击项容器 */
.tag-label-container {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* 使用 :deep 让 h() 动态渲染出来的 tag-label 也能吃到样式 */
.d-movie-info :deep(.tag-label) {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 9999px;
  background: #222530;
  border: 1px solid #2f3342;
  color: #cbd5e1;
  font-size: 12px;
  line-height: 1.35;
  text-decoration: none;
  cursor: pointer;
  transition: all 0.15s ease;
}

.d-movie-info :deep(.tag-label:hover) {
  background: rgba(244, 88, 115, 0.14);
  border-color: rgba(244, 88, 115, 0.6);
  color: #f45873;
}

.d-movie-info :deep(.actor-tag) {
  background: rgba(255, 255, 255, 0.06);
}

/* 美化 CopyBadge 在深色信息面板里的表现 */
.d-movie-info :deep(.num-copy-btn) {
  background: #222530;
  border: 1px solid #323646;
  color: #f3f4f6;
  padding: 3px 10px;
}

.d-movie-info :deep(.copy-link-btn) {
  background: rgba(59, 130, 246, 0.1);
  border: 1px solid rgba(59, 130, 246, 0.42);
  color: #60a5fa;
  font-weight: 500;
  padding: 4px 12px;
}
.d-movie-info :deep(.copy-link-btn:hover) {
  background: rgba(59, 130, 246, 0.2);
  border-color: rgba(59, 130, 246, 0.75);
  color: #93c5fd;
}

/* 本地 CD1 / CD2 播放按钮 */
.video-play-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  border-radius: 7px;
  background: #1f2430;
  border: 1px solid #32394a;
  color: #e5e7eb;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.video-play-btn:hover {
  background: rgba(59, 130, 246, 0.16);
  border-color: rgba(59, 130, 246, 0.65);
  color: #93c5fd;
}

.play-svg {
  width: 12px;
  height: 12px;
  color: #60a5fa;
}

/* 中间部分：缩略图条 */
.thumb-section {
  position: relative;
  background: #101217;
  border: 1px solid #222530;
  border-radius: 10px;
  padding: 10px;
}

.thumb-container {
  display: flex;
  align-items: flex-start; /* 顶部对齐，保证有/无滚动条时图片位置纹丝不动 */
  gap: 10px;
  height: 126px;           /* 固定总高：114px 图片 + 7px 间距 + 5px 滚动条预留位 */
  box-sizing: border-box;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 5px;
}

/* 初始骨架覆盖层同步顶部对齐，位置高度与真实图片 100% 重合 */
.skeleton-overlay {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  height: 114px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  overflow: hidden;
  background: #101217;
  pointer-events: none;
  z-index: 2;
}

/* 骨架层平滑淡出过渡 */
.sk-crossfade-leave-active {
  transition: opacity 0.35s ease;
}
.sk-crossfade-leave-to {
  opacity: 0;
}

/* 真实图片平滑淡入（因为已提前 img.decode()，像素会同步渐显，绝不闪屏） */
.tile-fade-enter {
  animation: tile-fade-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes tile-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.thumb-container::-webkit-scrollbar {
  height: 5px;
}
.thumb-container::-webkit-scrollbar-track {
  background: transparent;
}
.thumb-container::-webkit-scrollbar-thumb {
  background: #2c2f3a;
  border-radius: 9999px;
}
.thumb-container::-webkit-scrollbar-thumb:hover {
  background: #404556;
}

.preview-img {
  height: 112px;
  flex-shrink: 0;
  border-radius: 6px;
  border: 1px solid #262934;
  cursor: pointer;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.preview-img:hover {
  border-color: #f45873;
  transform: translateY(-1px);
}

.preview-tile-box {
  overflow: hidden;
  background: #0e0f12;
}

.preview-tile-img {
  display: block;
  max-width: none !important;
  max-height: none !important;
}

/* 底部简介卡片 */
.plot-c {
  padding: 12px 16px;
  border-radius: 10px;
  background: #181a22;
  border: 1px solid #242732;
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.s-plot {
  padding: 2px 8px;
  border-radius: 5px;
  background: rgba(244, 88, 115, 0.14);
  color: #f45873;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
  margin-top: 1px;
}

.plot-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
  color: #cbd5e1;
}

/* 小窗口自适应堆叠 */
@media (max-width: 860px) {
  .md-c-details-1 {
    flex-direction: column;
  }
  .d-poster-wrap {
    width: 100%;
    max-width: none;
  }
}

/* 弹窗淡入淡出动画 */
.detail-fade-enter-active,
.detail-fade-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}
.detail-fade-enter-from,
.detail-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}

/* 缩略图骨架占位卡片 */
.tile-skeleton {
  width: 199px; /* 约等于 112px * 16/9 */
  height: 112px;
  background: #141720;
  border: 1px solid #222634;
  border-radius: 6px;
  flex-shrink: 0;
  position: relative;
  overflow: hidden;
}

/* 优雅的微弱白光扫过动画 */
.tile-skeleton::after {
  content: '';
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(
      90deg,
      transparent,
      rgba(255, 255, 255, 0.05),
      transparent
  );
  animation: skeleton-shimmer 1.4s ease-in-out infinite;
}

@keyframes skeleton-shimmer {
  100% {
    transform: translateX(100%);
  }
}

/* 详情页主封面无图 / 加载失败占位 */
.d-poster-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: radial-gradient(circle at 50% 45%, #1a1c25 0%, #0e0f12 100%);
  color: #4b5060;
  user-select: none;
}

.d-placeholder-icon {
  width: 56px;
  height: 56px;
  opacity: 0.72;
}

.d-placeholder-text {
  font-size: 13.5px;
  color: #5b606e;
  letter-spacing: 0.08em;
}

.tile-error-box {
  width: 199px;
  height: 112px;
  background: #14161e;
  border: 1px dashed #2e3240;
  color: #5b606e;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: default;
}

/* 截图出现时的平滑淡入动画（60fps 丝滑无闪烁） */
.thumb-container .preview-img:not(.tile-skeleton) {
  animation: thumb-fade-in 0.35s cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes thumb-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>