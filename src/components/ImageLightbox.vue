<script setup>
import { ref, reactive, computed, watch, nextTick, onUnmounted } from 'vue';
import './image-lightbox.scss';

const props = defineProps({
  // 传数组(tiles 或 ['1.jpg', '2.jpg']) -> 幻灯模式；传单个 URL 字符串 -> 长图模式
  items: { type: [Array, String], default: () => [] },
  // 也可以单独用 url 属性传单张长图链接
  url: { type: String, default: '' },
  fullImages: { type: Array, default: () => [] }, //  新增：多张完整大图列表
  code: { type: String, default: '' },
  title: { type: String, default: '' },
  interval: { type: Number, default: 2500 },
  topOffset: { default: 0 },
  // 保留可选强制开关（即使传了数组也能强制长图）
  fullOnly: { type: Boolean, default: false },
});

const visible = ref(false);
const stripRef = ref(null);

const currentIndex = ref(0);
const showFull = ref(false);
const isPlaying = ref(false);
let playTimer = null;

// 支持通过 open('https://...', { code, title }) 动态传入单张长图 URL
// 支持通过 open('url1|url2') 或 open(['url1', 'url2']) 传入
const runtimeUrls = ref([]);
const runtimeUrl = ref('');
const runtimeCode = ref('');
const runtimeTitle = ref('');
const runtimeNetUrl = ref('');

const displayCode = computed(() => runtimeCode.value || props.code);
const displayTitle = computed(() => runtimeTitle.value || props.title);

// 自动判断当前是否为“长图模式”：
// 调用 open(url) / 传了 :url / :items 传的是字符串 / 显式传了 fullOnly
const isFullMode = computed(() => {
  if (props.fullOnly) return true;
  if (runtimeUrls.value.length > 0 || runtimeUrl.value || props.url) return true;
  return typeof props.items === 'string';
});

// 计算出所有需要纵向拼在一起展示的完整长图列表
const currentFullImages = computed(() => {
  // 1. open() 动态传入了多图
  if (runtimeUrls.value.length > 0) {
    return runtimeUrls.value;
  }
  if (runtimeUrl.value) {
    return runtimeUrl.value.split('|').map(s => s.trim()).filter(Boolean);
  }
  // 2. MovieDetails 传过来的完整图列表
  if (props.fullImages && props.fullImages.length > 0) {
    return props.fullImages;
  }
  // 3. props.url (可能含 '|')
  if (props.url) {
    return props.url.split('|').map(s => s.trim()).filter(Boolean);
  }
  // 4. 从当前 items 收集所有大图原图（去重保留顺序）
  const seen = new Set();
  const list = [];
  for (const item of normalizedItems.value) {
    const s = item.fullSrc || item.src;
    if (s && !seen.has(s)) {
      seen.add(s);
      list.push(s);
    }
  }
  if (list.length > 0) return list;
  return currentItem.value?.src ? [currentItem.value.src] : [];
});

function getFallbackNetUrl(index) {
  if (!runtimeNetUrl.value) return '';
  const nets = runtimeNetUrl.value.split('|').map(s => s.trim()).filter(Boolean);
  return nets[index] || nets[0] || '';
}

// 统一标准化数据格式
const normalizedItems = computed(() => {
  // 1. 单图 URL（长图模式）
  const singleUrl =
      runtimeUrl.value || props.url || (typeof props.items === 'string' ? props.items : '');
  if (singleUrl) {
    return [{ isTile: false, src: singleUrl, netUrl: runtimeNetUrl.value }];
  }

  const rawList = Array.isArray(props.items) ? props.items : [];

  // 2. 显式开启 fullOnly 时对数组去重走长图
  if (props.fullOnly) {
    const seen = new Set();
    const unique = [];
    for (const item of rawList) {
      const src = typeof item === 'string' ? item : item?.src;
      if (src && !seen.has(src)) {
        seen.add(src);
        unique.push({ isTile: false, src });
      }
    }
    return unique;
  }

  // 3. 正常数组（tiles 或多图数组 -> 幻灯片模式）
  return rawList.map((item) =>
      typeof item === 'string' ? { isTile: false, src: item } : item
  );
});

const currentItem = computed(() => normalizedItems.value[currentIndex.value] || {});

/**
 * 打开灯箱：
 * - open(0) -> 打开 items 第 0 张（幻灯模式）
 * - open('https://.../long.jpg', { code: 'IPX-811', title: '...' }) -> 直接打开长图模式
 */
function open(target = 0, meta = {}) {
  retriedUrls.clear();
  failedUrls.clear();
  runtimeNetUrl.value = meta.net_url || '';
  runtimeCode.value = meta.code || '';
  runtimeTitle.value = meta.title || '';

  if (Array.isArray(target)) {
    // 传了 URL 数组直接走完整多长图模式
    runtimeUrls.value = target.filter(Boolean);
    runtimeUrl.value = runtimeUrls.value[0] || '';
    currentIndex.value = 0;
  } else if (typeof target === 'string') {
    if (!target) return;
    if (target.includes('|')) {
      runtimeUrls.value = target.split('|').map(s => s.trim()).filter(Boolean);
      runtimeUrl.value = runtimeUrls.value[0] || '';
    } else {
      runtimeUrls.value = [target];
      runtimeUrl.value = target;
    }
    currentIndex.value = 0;
  } else {
    runtimeUrls.value = [];
    runtimeUrl.value = '';
    const total = normalizedItems.value.length;
    if (total === 0) return;
    currentIndex.value = Math.max(0, Math.min(Number(target) || 0, total - 1));
  }

  showFull.value = false;
  visible.value = true;

  window.addEventListener('keydown', onKeydown);
  if (!isFullMode.value) {
    scrollThumbIntoView(currentIndex.value);
  }
}

// 对外暴露：关闭弹窗
function close() {
  visible.value = false;
  stopPlay();
  window.removeEventListener('keydown', onKeydown);
}

function onBackgroundClick() {
  // 幻灯片模式下如果点进了“完整长图”，点背景退回单张；长图模式下点背景直接关闭
  if (!isFullMode.value && showFull.value && currentItem.value?.isTile) {
    showFull.value = false;
  } else {
    close();
  }
}

function goTo(index) {
  const total = normalizedItems.value.length;
  if (total === 0) return;
  currentIndex.value = (index + total) % total;
  scrollThumbIntoView(currentIndex.value);
}

function prev() {
  goTo(currentIndex.value - 1);
}

function next() {
  goTo(currentIndex.value + 1);
}

function onKeydown(e) {
  if (e.key === 'Escape') {
    close();
  } else if (!isFullMode.value && e.key === 'ArrowLeft') {
    prev();
  } else if (!isFullMode.value && e.key === 'ArrowRight') {
    next();
  }
}

async function scrollThumbIntoView(index) {
  await nextTick();
  const activeBtn = stripRef.value?.children[index];
  activeBtn?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
}

function togglePlay() {
  if (isPlaying.value) stopPlay();
  else startPlay();
}

function startPlay() {
  if (normalizedItems.value.length <= 1) return;
  isPlaying.value = true;
  playTimer = setInterval(next, props.interval);
}

function stopPlay() {
  isPlaying.value = false;
  if (playTimer) {
    clearInterval(playTimer);
    playTimer = null;
  }
}

// 防止外部 items 列表突然清空或变短时索引越界
watch(normalizedItems, (list) => {
  if (list.length === 0 && visible.value) {
    close();
  } else if (currentIndex.value >= list.length) {
    currentIndex.value = Math.max(0, list.length - 1);
  }
});

onUnmounted(() => {
  stopPlay();
  window.removeEventListener('keydown', onKeydown);
});

let targetScrollLeft = 0;
let animating = false;
const smoothScroll = () => {
  animating = true;
  const el = stripRef.value;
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
  const el = stripRef.value;
  if (!el) return;
  targetScrollLeft += e.deltaY;
  targetScrollLeft = Math.max(0, Math.min(targetScrollLeft, el.scrollWidth - el.clientWidth));
  if (!animating) smoothScroll();
};

defineExpose({ open, close });

const retriedUrls = reactive(new Set());
const failedUrls = reactive(new Set());

function handleImgError(e, fallbackUrl = '', stateKey = '') {
  const img = e.target;
  const currentSrc = img.getAttribute('src') || '';
  const key = stateKey || currentSrc;

  // 若还没重试过且存在不同的网络兜底地址，尝试回退一次
  if (
      !retriedUrls.has(key) &&
      fallbackUrl &&
      fallbackUrl.startsWith('http') &&
      fallbackUrl !== currentSrc
  ) {
    retriedUrls.add(key);
    img.src = fallbackUrl;
    return;
  }

  // 彻底失败，标记失效以隐藏浏览器裂图并显示占位提示
  failedUrls.add(key);
}
</script>

<template>
  <Teleport to="body">
    <div
        ref="dialogRef"
        v-show="visible && currentItem"
        class="lightbox"
        :style="{
        top: `${topOffset}px`,
        height: `calc(100vh - ${topOffset}px)`,
      }"
        @click.self="onBackgroundClick"
    >
      <div class="lb-container" @click.self="onBackgroundClick">
        <!-- 顶部栏 -->
        <div class="lb-bar">
          <span v-if="displayCode" class="lb-code">{{ displayCode }}</span>
          <b v-if="displayTitle" class="lb-title">{{ displayTitle }}</b>

          <!-- 幻灯模式才显示页码计数 -->
          <span v-if="!isFullMode" class="lb-counter">
            {{ currentIndex + 1 }} / {{ normalizedItems.length }}
          </span>

          <div class="lb-actions">
            <!-- 幻灯模式才显示播放与切换按钮 -->
            <template v-if="!isFullMode">
              <button
                  v-if="normalizedItems.length > 1"
                  class="lb-btn"
                  :class="{ active: isPlaying }"
                  type="button"
                  @click="togglePlay"
              >
                {{ isPlaying ? '⏸ 暂停' : '▶ 幻灯片' }}
              </button>

              <button
                  v-if="currentItem.isTile"
                  class="lb-btn"
                  :class="{ active: showFull }"
                  type="button"
                  @click="showFull = !showFull"
              >
                {{ showFull ? '单张模式' : '完整长图' }}
              </button>
            </template>

            <button class="lb-btn lb-close" type="button" title="关闭 (Esc)" @click="close">
              ✕
            </button>
          </div>
        </div>

        <!-- 中间舞台 -->
        <div class="lb-stage" @click.self="onBackgroundClick">
          <button
              v-if="!isFullMode && normalizedItems.length > 1"
              class="lb-nav lb-prev"
              type="button"
              aria-label="上一张"
              @click="prev"
          >
            ‹
          </button>

          <!-- 1. 幻灯片：单张裁切模式 -->
          <div
              v-if="!isFullMode && currentItem.isTile && !showFull"
              class="lb-frame-tile"
              :style="{ '--ar': currentItem.ar }"
          >
            <div
                v-if="failedUrls.has(`slide_${currentIndex}_${currentItem.src}`)"
                class="lb-img-error"
            >
              <svg class="lb-error-icon" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="8" y="14" width="48" height="36" rx="5" stroke="currentColor" stroke-width="2" />
                <circle cx="23" cy="27" r="4" stroke="currentColor" stroke-width="2" />
                <path d="M12 44L25 32L34 40L42 33L52 44" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                <circle cx="50" cy="46" r="10" fill="#14161e" stroke="#f45873" stroke-width="2" />
                <path d="M46.5 42.5L53.5 49.5M53.5 42.5L46.5 49.5" stroke="#f45873" stroke-width="2" stroke-linecap="round" />
              </svg>
              <span class="lb-error-title">图片加载失败</span>
              <span class="lb-error-sub">该图片链接可能已失效或网络无法访问</span>
            </div>
            <img
                v-else
                :src="currentItem.src"
                referrerpolicy="no-referrer"
                class="lb-img-tile"
                :style="currentItem.style"
                @error="handleImgError($event, currentItem.fallbackSrc, `slide_${currentIndex}_${currentItem.src}`)"
            />
          </div>

          <!-- 2. 长图模式（多张图纵向拼接） -->
          <div
              v-else-if="isFullMode || (currentItem.isTile && showFull)"
              class="lb-frame-full v-scroll-box light-scroll-box"
          >
            <div class="lb-full-stack">
              <template v-for="(imgSrc, fIdx) in currentFullImages" :key="fIdx">
                <div
                    v-if="failedUrls.has(`full_${fIdx}_${imgSrc}`)"
                    class="lb-img-error lb-img-error-card"
                >
                  <svg class="lb-error-icon" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="8" y="14" width="48" height="36" rx="5" stroke="currentColor" stroke-width="2" />
                    <circle cx="23" cy="27" r="4" stroke="currentColor" stroke-width="2" />
                    <path d="M12 44L25 32L34 40L42 33L52 44" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                    <circle cx="50" cy="46" r="10" fill="#14161e" stroke="#f45873" stroke-width="2" />
                    <path d="M46.5 42.5L53.5 49.5M53.5 42.5L46.5 49.5" stroke="#f45873" stroke-width="2" stroke-linecap="round" />
                  </svg>
                  <span class="lb-error-title">图片加载失败</span>
                  <span class="lb-error-sub">该图片链接可能已失效或网络无法访问</span>
                </div>
                <img
                    v-else
                    :src="imgSrc"
                    referrerpolicy="no-referrer"
                    class="lb-img-full"
                    @error="handleImgError($event, getFallbackNetUrl(fIdx), `full_${fIdx}_${imgSrc}`)"
                />
              </template>
            </div>
          </div>

          <!-- 3. 幻灯片：普通非拼图多图 -->
          <div v-else class="lb-frame-single" @click.self="onBackgroundClick">
            <div
                v-if="failedUrls.has(`slide_${currentIndex}_${currentItem.src}`)"
                class="lb-img-error lb-img-error-card"
            >
              <svg class="lb-error-icon" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="8" y="14" width="48" height="36" rx="5" stroke="currentColor" stroke-width="2" />
                <circle cx="23" cy="27" r="4" stroke="currentColor" stroke-width="2" />
                <path d="M12 44L25 32L34 40L42 33L52 44" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                <circle cx="50" cy="46" r="10" fill="#14161e" stroke="#f45873" stroke-width="2" />
                <path d="M46.5 42.5L53.5 49.5M53.5 42.5L46.5 49.5" stroke="#f45873" stroke-width="2" stroke-linecap="round" />
              </svg>
              <span class="lb-error-title">图片加载失败</span>
              <span class="lb-error-sub">该图片链接可能已失效或网络无法访问</span>
            </div>
            <img
                v-else
                :src="currentItem.src"
                referrerpolicy="no-referrer"
                class="lb-img-single"
                @error="handleImgError($event, currentItem.fallbackSrc, `slide_${currentIndex}_${currentItem.src}`)"
            />
          </div>

          <button
              v-if="!isFullMode && normalizedItems.length > 1"
              class="lb-nav lb-next"
              type="button"
              aria-label="下一张"
              @click="next"
          >
            ›
          </button>
        </div>

        <!-- 底部缩略图导航条（长图模式自动隐藏） -->
        <div
            v-show="!isFullMode && normalizedItems.length > 1"
            class="lb-strip scroll-box light-scroll-box"
            ref="stripRef"
            v-wheel-listener="handleWheel"
        >
          <button
              v-for="(item, idx) in normalizedItems"
              :key="idx"
              type="button"
              class="lb-thumb"
              :class="{ on: idx === currentIndex }"
              @click="goTo(idx)"
          >
            <span
                v-if="item.isTile"
                class="lb-thumb-frame"
                :style="{ aspectRatio: `${item.ar} / 1` }"
            >
              <span v-if="failedUrls.has(`thumb_${idx}_${item.src}`)" class="lb-thumb-error">✕</span>
              <img
                  v-else
                  :src="item.src"
                  decoding="async"
                  referrerpolicy="no-referrer"
                  class="lb-img-tile"
                  :style="item.style"
                  @error="handleImgError($event, item.fallbackSrc, `thumb_${idx}_${item.src}`)"
              />
            </span>
            <span v-else class="lb-thumb-frame">
              <span v-if="failedUrls.has(`thumb_${idx}_${item.src}`)" class="lb-thumb-error">✕</span>
              <img
                  v-else
                  :src="item.src"
                  decoding="async"
                  referrerpolicy="no-referrer"
                  class="lb-thumb-single"
                  @error="handleImgError($event, item.fallbackSrc, `thumb_${idx}_${item.src}`)"
              />
            </span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>