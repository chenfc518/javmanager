<script setup>
import {ref, reactive, provide,computed} from 'vue';
import ResourceModal from './ResourceModal.vue';
import {
  formatFileSize,
  getElectronAPI,
  getImageUrl,
  getLinkType,
  isFavorite,
  removeFavorite,
  formatTimeAgo, formatSecondsToTime, isAddDownload, getErrorImage
} from "../utils/index.js";
import ImageLightbox from "./ImageLightbox.vue";
import BatchActionBar from './BatchActionBar.vue';
import MsgBox from './MsgBox.vue';
import {toast} from "../utils/toast.js";
import bus, { SCAN_FINISHED } from "../utils/eventBus.js";
const props = defineProps({
  list: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  statusTabs: {
    type: Array,
    default: () => [
      { key: 'all', label: '当前' },
    ],
  },
  lastUpdated: {
    type: String,
    default: '12/9 18:16',
  },
  emptyTitle: {
    type: String,
    default: '暂无匹配的视频资源',
  },
  emptyDesc: {
    type: String,
    default: '可以尝试更换番号、女优或关键词，或点击下方按钮查看全部内容',
  },
  favoriteList:{
    type: Array,
    default: () => []
  },
  total:{type:Number,default:0},
  activeFilters: {
    type: Array,
    // 支持传对象数组：[{ type: 'tag' | 'publisher' | 'resource', key: '...', label: '白天出轨' }]
    // 也兼容直接传字符串数组：['白天出轨', '出轨']
    default: () => [],
  },
});

const emit = defineEmits([
  'status-change',
  'filter-toggle',
  'select-change',
  'card-click',
  'toggle-like',
  'open-external',
  'download',
  'copied',
  'clear-search',
  'update:favoriteList',
  'search-actor',
  'search-publisher',
  'play',
  'add-favorite',
  'batch-download',
  'batch-favorite',
  'edit-video',
]);

const activeStatus = ref('all');
const isFilterOpen = ref(false);
const isMultiSelect = ref(false);
const selectedMap = reactive(new Map());
const copiedId = ref('');
let copyTimer = null;

// 下载加载中与下载成功状态控制
const downloadingId = ref(null);
const downloadSuccessId = ref(null);
let downloadSuccessTimer = null;

const deleteConfirmVisible = ref(false);
const pendingDeleteIds = ref([]);
const deleteConfirmMsg = ref('');
const isDeleting = ref(false);

function onDeleteSingle(item) {
  if (!item?.id) return;
  pendingDeleteIds.value = [item.id];
  const label = item.num || item.title || `ID ${item.id}`;
  deleteConfirmMsg.value = `确定要从数据库中删除「${label}」吗？删除后无法恢复。`;
  deleteConfirmVisible.value = true;
}

function handleBatchDelete() {
  const ids = Array.from(selectedMap.keys()).filter(Boolean);
  if (ids.length === 0) {
    toast.info('请先选择要删除的视频！');
    return;
  }
  pendingDeleteIds.value = ids;
  deleteConfirmMsg.value = `确定要从数据库中删除选中的 ${ids.length} 部视频吗？删除后无法恢复。`;
  deleteConfirmVisible.value = true;
}

async function handleDeleteConfirmClick(type) {
  deleteConfirmVisible.value = false;
  if (type !== 1 || isDeleting.value) {
    pendingDeleteIds.value = [];
    return;
  }

  const idsToDelete = [...pendingDeleteIds.value];
  pendingDeleteIds.value = [];
  if (idsToDelete.length === 0) return;

  isDeleting.value = true;
  try {
    const res = await fetch(window.get_api_url('api/delete_movies'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: idsToDelete }),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      toast.error(data?.error || '删除失败！');
      return;
    }

    for (const id of idsToDelete) {
      selectedMap.delete(id);
    }
    if (isMultiSelect.value && selectedMap.size === 0) {
      exitMultiSelect();
    }

    toast.success(idsToDelete.length === 1 ? '删除成功！' : `已删除 ${data.deletedCount || idsToDelete.length} 部视频！`);
    bus.emit(SCAN_FINISHED);
  } catch (err) {
    toast.error('删除失败：' + (err?.message || '请检查后端服务！'));
  } finally {
    isDeleting.value = false;
  }
}

function getActorList(actorStr) {
  if (!actorStr || typeof actorStr !== 'string') return [];
  return actorStr
    .split(/[,，]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function selectStatus(key) {
  activeStatus.value = key;
  emit('status-change', key);
}

function toggleFilter() {
  isFilterOpen.value = true;
  // openFilter();
  emit('filter-toggle', isFilterOpen.value);
}

function toggleMultiSelect() {
  isMultiSelect.value = !isMultiSelect.value;
  if (!isMultiSelect.value) {
    selectedMap.clear();
  }
  emit('select-change', Array.from(selectedMap.keys()));
}

// 切换单张卡片的选中状态
function toggleItemSelect(item) {
  if (selectedMap.has(item.id)) {
    selectedMap.delete(item.id);
  } else {
    selectedMap.set(item.id, item);
  }
  emit('select-change', Array.from(selectedMap.keys()));
}

function onCardClick(item) {
  if (isMultiSelect.value) {
    toggleItemSelect(item);
    return;
  }
  emit('card-click', item);
}

async function copyText(text, key) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }

  copiedId.value = key;
  emit('copied', text);

  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedId.value = '';
  }, 1500);
}

const resourceModalRef = ref(null);

function getDefaultResource(item) {
  let type = getLinkType(item.videolist);

  return {
    vtype: item.vtype,
    size: item.file_size,
    url: item.videolist,
    type: type
  };
}

function getDefaultBtnLabel(item) {
  const res = getDefaultResource(item);
  if (!res) return '暂无资源';

  if (res.type === 'ed2k') {
    if (res.size > 0) {
      const gb = formatFileSize(res.size,1);
      return `复制 ed2k ${gb}`;
    }
    return '复制 ed2k';
  }
  return res.size > 0
      ? `复制磁力 ${formatFileSize(res.size,1)}`
      : '复制磁力';
}

function copyDefaultResource(item) {
  const res = getDefaultResource(item);
  if (res?.url) {
    copyText(res.url, `def-${item.id}`);
  }
}

function clearSearch() {
  emit('clear-search');
}

const lbRef = ref(null);

function openFullImage(item) {
  let obj = { code: item.num, title: item.title };
  let urls = [];
  let netUrls = [];

  if (item.vtype !== 'local') {
    const webStr = item.webextrafanart || item.webfanart || '';
    const localStr = item.local_extrafanart || item.local_fanart || '';
    const webs = webStr.split('|').map(s => s.trim()).filter(Boolean);
    const locals = localStr.split('|').map(s => s.trim()).filter(Boolean);

    const count = Math.max(webs.length, locals.length);
    for (let i = 0; i < count; i++) {
      const w = webs[i] || '';
      const l = locals[i] || '';
      urls.push(getImageUrl(w, '', l));
      if (w) netUrls.push(w);
    }
    obj.net_url = netUrls.join('|');
  } else {
    urls.push(getImageUrl(item.webfanart, item.serialnumber, ''));
  }

  // 传数组给灯箱，灯箱会自动将全部图片纵向拼接展示
  lbRef.value?.open(urls.filter(Boolean), obj);
}

function openWindow(url){
  if (!url) return;
  window.electronAPI?.openBrowser(url);
}

async function onAddFavorite(item){
  await _adddownload(item,'favorite');
}

async function addDownload(item){
  await _adddownload(item, 'ltx')
}

async function _adddownload(item, type){
  if (downloadingId.value === item.id) return;

  let obj = {};
  // console.log(item)
  if(!item.videolist){
    obj.link = item.link;
    obj.file_size = item.size;
    obj.title = item.title;
    obj.movie_id = item.id;
    obj.type = item.vtype || item.type;

  }else{
    obj.movie_id = item.id;
    obj.link = item.videolist;
    obj.title = item.title;
    obj.file_size = item.file_size;
    obj.type = item.vtype;
  }
  obj.num = item.num;
  if(type === 'ltx'){
    downloadingId.value = item.id;
    try {
      emit('download', obj);

      await new Promise(resolve => setTimeout(resolve, 600));

      downloadingId.value = null;
      downloadSuccessId.value = item.id;

      clearTimeout(downloadSuccessTimer);
      downloadSuccessTimer = setTimeout(() => {
        downloadSuccessId.value = null;
      }, 1000);
    } catch (err) {
      console.error('添加下载失败:', err);
      downloadingId.value = null;
    }
  }else{
    emit('add-favorite', obj);
  }
}

// 当前本页是否全选了
const isAllSelected = computed(() => {
  if (props.list.length === 0) return false;
  return props.list.every((item) => selectedMap.has(item.id));
});

// 全选本页 / 取消全选
function toggleSelectAll() {
  if (isAllSelected.value) {
    props.list.forEach((item) => selectedMap.delete(item.id));
  } else {
    props.list.forEach((item) => selectedMap.set(item.id, item));
  }
  emit('select-change', Array.from(selectedMap.keys()));
}

// 清空当前所选
function clearSelection() {
  selectedMap.clear();
  emit('select-change', []);
}

// 退出多选
function exitMultiSelect() {
  isMultiSelect.value = false;
  clearSelection();
}

// 批量复制已选项的链接
async function handleBatchCopy() {
  const selectedList = Array.from(selectedMap.values());
  const validLinks = selectedList
      .map((item) => {
        if(item.vtype !== 'local')
          return item.videolist || item.link;
        return '';
      })
      .filter(Boolean);

  if (validLinks.length === 0) {
    toast.warning('所选影片暂无可复制的链接');
    return;
  }

  await copyText(validLinks.join('\n'), 'batch-copy');
  toast.success(`已复制 ${validLinks.length} 个链接`);
}

// 批量下载
function handleBatchDownload() {
  const selectedList = Array.from(selectedMap.values());
  // console.log(selectedList);
  emit('batch-download', selectedList);
}

function handleBatchFavorite() {
  const selectedList = Array.from(selectedMap.values());
  emit('batch-favorite', selectedList);
}

const filterScrollRef = ref(null);

// 统一兼容字符串数组和对象数组
const normalizedFilters = computed(() =>
    (props.activeFilters || []).map((item, idx) =>
        typeof item === 'string'
            ? { type: 'tag', key: item, label: item, raw: item, idx }
            : {
              type: item.type || 'tag',
              key: item.key ?? item.label ?? idx,
              label: item.label || item.name || item.key,
              raw: item,
              idx,
            }
    )
);

// 点击标签删除该筛选条件
function removeFilter(item) {
  emit('remove-filter', item.raw);
}

// 标签太多出现横向滚动条时，支持直接在上面滚轮左右滑动
function onFilterWheel(e) {
  const el = filterScrollRef.value;
  if (!el || el.scrollWidth <= el.clientWidth) return;
  if (e.deltaY !== 0) {
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  }
}

const pageRef = ref(null);
function scrollToTop(smooth = false) {
  pageRef.value?.scrollTo({
    top: 0,
    behavior: smooth ? 'smooth' : 'auto',
  });
}

defineExpose({ scrollToTop });

// 记录封面重试与失败状态（用 id + 图片字段拼接作 key，数据更新时会自动重置）
const retriedCovers = reactive(new Set());
const failedCovers = reactive(new Set());
const loadedCovers = reactive(new Set());

function onImageLoad(item) {
  loadedCovers.add(getCoverStateKey(item));
}

function getCardCoverSrc(item) {
  return getImageUrl(item.webfanart, item.serialnumber, item.local_fanart) || '';
}

function getCoverStateKey(item) {
  return `${item.id}_${item.local_fanart || ''}_${item.webfanart || ''}`;
}

function onImageError(e, item) {
  const img = e.target;
  const key = getCoverStateKey(item);

  // 第 1 次失败：先尝试调用一次 getErrorImage 兜底
  if (!retriedCovers.has(key)) {
    retriedCovers.add(key);
    const _src = getErrorImage(item.webfanart);
    if (_src && _src !== img.getAttribute('src')) {
      img.src = _src;
      return;
    }
  }

  // 没有兜底地址，或者兜底地址也加载失败 -> 切换为暗黑占位视图（彻底隐藏裂图并防止死循环）
  failedCovers.add(key);
}
</script>

<template>
  <div class="media-page" ref="pageRef">
    <!-- 1. 二级状态与操作栏 -->
    <!-- 1. 二级状态与操作栏 -->
    <div class="sub-toolbar">
      <div class="sub-left">
        <!-- 数量胶囊 -->
        <div class="status-tabs">
          <button
              v-for="tab in statusTabs"
              :key="tab.key"
              type="button"
              class="status-tab"
              @click="selectStatus(tab.key)"
          >
            <span>共</span>
            <span class="tab-count">{{ total }}</span>
            <span>视频</span>
          </button>
        </div>

        <!-- 筛选按钮（有筛选条件时高亮并显示数量角标） -->
        <button
            type="button"
            class="sub-pill-btn"
            :class="{ active: normalizedFilters.length > 0 }"
            @click="toggleFilter"
        >
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
          <span>筛选</span>
          <span v-if="normalizedFilters.length > 0" class="multi-count-badge">
            {{ normalizedFilters.length }}
          </span>
        </button>

        <!-- 多选按钮 -->
        <button
            type="button"
            class="sub-pill-btn multiselect-btn"
            :class="{ active: isMultiSelect }"
            @click="toggleMultiSelect"
        >
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 11 12 14 22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
          <span>多选</span>
          <span v-if="isMultiSelect" class="multi-count-badge">{{ selectedMap.size }}</span>
        </button>

        <div class="status-tabs">
          <button type="button" class="status-tab" @click="clearSearch">
            <span>浏览全部</span>
          </button>
        </div>

        <!-- 👇 已选筛选标签区：超出宽度时出现横向滚动条，点击任意标签即可移除 -->
        <div
            v-if="normalizedFilters.length > 0"
            ref="filterScrollRef"
            class="active-filters-scroll"
            @wheel="onFilterWheel"
        >
          <button
              v-for="item in normalizedFilters"
              :key="`${item.type}-${item.key}-${item.idx}`"
              type="button"
              class="filter-chip"
              :title="`点击移除筛选: ${item.label}`"
              @click="removeFilter(item)"
          >
            <!-- 分类标签图标 -->
            <svg
                v-if="item.type === 'tag'"
                class="filter-chip-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
            >
              <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
              <path d="M7 7h.01" />
            </svg>
            <!-- 片商图标 -->
            <svg
                v-else-if="item.type === 'publisher'"
                class="filter-chip-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
            >
              <polygon points="12 2 2 7 12 12 22 7 12 2" />
              <polyline points="2 17 12 22 22 17" />
              <polyline points="2 12 12 17 22 12" />
            </svg>
            <!-- 资源图标 -->
            <svg
                v-else
                class="filter-chip-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
            >
              <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
              <path d="M12 12v9" />
              <path d="m8 17 4 4 4-4" />
            </svg>

            <span>{{ item.label }}</span>

            <!-- 右侧 × 删除符号 -->
            <svg class="filter-chip-x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    </div>

    <!-- 2. 自适应宽度卡片网格 -->
    <div v-if="list.length > 0" class="card-grid">
      <article
          v-for="(item, idx) in list"
          :key="item.id || idx"
          class="media-card"
          :class="{ 'is-selected': isMultiSelect && selectedMap.has(item.id) }"
          @click="onCardClick(item)"
      >
        <!-- 封面图区域 -->
        <div class="card-cover">
          <img
              v-if="getCardCoverSrc(item) && !failedCovers.has(getCoverStateKey(item))"
              :key="getCoverStateKey(item)"
              :src="getCardCoverSrc(item)"
              :alt="item.num"
              loading="lazy"
              @load="onImageLoad(item)"
              @error="onImageError($event, item)"
              referrerpolicy="no-referrer"
              class="cover-img"
              :class="{ 'is-loaded': loadedCovers.has(getCoverStateKey(item)) }"
          />

          <!-- 无封面或加载失败时的暗黑居中占位 -->
          <div v-else class="cover-placeholder">
            <svg class="placeholder-icon" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="8" y="14" width="48" height="36" rx="5" stroke="currentColor" stroke-width="2" />
              <circle cx="23" cy="27" r="4" stroke="currentColor" stroke-width="2" />
              <path d="M12 44L25 32L34 40L42 33L52 44" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span class="placeholder-text">暂无封面</span>
          </div>

          <!-- 左上角：点击复制番号 -->
          <button
              type="button"
              class="badge-code"
              :class="{ copied: copiedId === `num-${item.id}` }"
              :title="`复制 ${item.num}`"
              @click.stop="copyText(item.num, `num-${item.id}`)"
          >
            {{ copiedId === `num-${item.id}` ? '已复制' : item.num }}
            <svg
                v-if="copiedId === `num-${item.id}`"
                class="badge-check-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>

            <svg
                v-else
                class="badge-copy-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
            >
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>

          <!-- 右上角区域 -->
          <div class="cover-actions">
            <!-- 情况 1：多选模式下显示圆形勾选框 -->
            <button
                v-if="isMultiSelect"
                type="button"
                class="cover-checkbox"
                :class="{ 'is-checked': selectedMap.has(item.id) }"
                title="选择/取消选择"
                @click.stop="toggleItemSelect(item)"
            >
              <svg
                  v-if="selectedMap.has(item.id)"
                  class="checkbox-check"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="3"
                  stroke-linecap="round"
                  stroke-linejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>

            <!-- 情况 2：非多选模式下显示“查看截图”、“修改”、“删除” -->
            <template v-else>
              <button
                  type="button"
                  class="cover-circle-btn"
                  title="查看截图"
                  @click.stop="openFullImage(item)"
              >
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>

              <button
                  v-if="item.vtype !== 'local'"
                  type="button"
                  class="cover-circle-btn"
                  title="修改"
                  @click.stop="emit('edit-video', item.num || '')"
              >
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>

              <button
                  type="button"
                  class="cover-circle-btn is-delete-btn"
                  title="删除"
                  @click.stop="onDeleteSingle(item)"
              >
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </button>
            </template>
          </div>

          <!-- 左下角：收藏按钮 -->
          <div v-if="!isMultiSelect" class="cover-bottom-left">
            <button
                type="button"
                class="cover-circle-btn"
                :class="{ 'is-liked': isFavorite(item,favoriteList) }"
                title="收藏"
                @click.stop="onAddFavorite(item)"
            >
              <svg
                  v-if="isFavorite(item,favoriteList)"
                  class="icon-sm"
                  viewBox="0 0 24 24"
                  fill="currentColor"
              >
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>

              <svg
                  v-else
                  class="icon-sm"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
              >
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
              </svg>
            </button>
          </div>

          <!-- 右下角：评分角标 -->
          <div v-if="item.rating" class="badge-rating">
            <svg class="star-icon" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
            <span class="rating-score">{{ item.rating }}</span>
            <span class="rating-count">{{ item.ratingCount }}</span>
          </div>
        </div>

        <!-- 卡片信息区 -->
        <div class="card-body">
          <h3 class="card-title" :title="item.title">{{ item.title }}</h3>

          <!-- 女优 & 相对时间/外链 -->
          <div class="meta-row">
            <div class="actor-list" :title="item.actor || ''">
              <span
                  v-for="(act, actIdx) in getActorList(item.actor)"
                  :key="`${item.id}-act-${actIdx}`"
                  @click.stop="emit('search-actor', act)"
                  class="actor-pill"
                  :title="act"
              >{{ act }}</span>
            </div>

            <div class="meta-right">
              <svg class="icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span :title="formatTimeAgo(item.created_at).f + '前'">{{ formatTimeAgo(item.created_at).s }}</span>
              <button
                  v-if="!!item.javdb_url"
                  type="button"
                  class="ext-btn"
                  title="打开 javdb 详情"
                  @click.stop="openWindow(item.javdb_url)"
              >
                <svg class="icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </button>
            </div>
          </div>

          <!-- 发行日期 · 片商 & 字幕标识 -->
          <div class="meta-row sub-meta">
            <span class="date-studio">{{ item.releasedate }} · <span @click.stop="emit('search-publisher', item.publisher)" class="card-pub">{{ item.publisher }}</span></span>
            <div class="sub-badges">
              <span @click.stop="openWindow(item.subtitle_url)" v-if="!!item.subtitle_url" class="char-tag" title="下载中文字幕">字</span>
            </div>
          </div>

          <!-- 底部操作按钮 -->
          <div class="card-actions">
            <div class="split-btn-group">
              <button
                  v-if="item.vtype !== 'local'"
                  type="button"
                  class="split-main"
                  :title="getDefaultBtnLabel(item)"
                  :class="{ copied: copiedId === `def-${item.id}` }"
                  @click.stop="copyDefaultResource(item)"
              >
                {{
                  copiedId === `def-${item.id}`
                      ? '已复制'
                      : getDefaultBtnLabel(item)
                }}
              </button>

              <button
                  v-if="item.vtype === 'local'"
                  type="button"
                  class="btn-action btn-play"
                  :title="`播放 (${formatSecondsToTime(item.duration > 100 ? item.duration : item.runtime * 60)})`"
                  @click.stop="emit('play', item)"
              >
                  <span class="play-badge">
                    <svg class="play-icon" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                    </svg>
                  </span>
                <span class="play-time">{{formatSecondsToTime(item.duration > 100 ? item.duration : item.runtime * 60)}}</span>
              </button>

              <button
                  v-if="item.resources?.length > 1 && item.vtype !== 'local'"
                  type="button"
                  class="split-count"
                  title="查看全部资源"
                  @click.stop="resourceModalRef.open(item)"
              >
                <svg class="layers-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polygon points="12 2 2 7 12 12 22 7 12 2" />
                  <polyline points="2 17 12 22 22 17" />
                  <polyline points="2 12 12 17 22 12" />
                </svg>
                <span>{{ item.resources.length }}</span>
              </button>
            </div>

            <!-- 右侧下载按钮 -->
            <button
                v-if="item.vtype !== 'local'"
                type="button"
                class="btn-action btn-download"
                :class="{
                  'is-loading': downloadingId === item.id,
                  'is-success': downloadSuccessId === item.id,
                  'is-favorited': isAddDownload(item, favoriteList)
                }"
                :disabled="downloadingId === item.id"
                @click.stop="addDownload(item)"
            >
              <span v-if="downloadingId === item.id" class="btn-spinner"></span>
              <svg
                  v-else-if="downloadSuccessId === item.id"
                  class="btn-icon-check"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>
                {{
                  downloadingId === item.id
                      ? ''
                      : isAddDownload(item, favoriteList)
                          ? '已添加下载'
                          : '添加到下载'
                }}
              </span>
            </button>

            <!-- 右侧收藏切换按钮 -->
            <button
                v-if="item.vtype === 'local'"
                type="button"
                class="btn-action btn-download"
                :class="{ 'is-favorited': isFavorite(item, favoriteList) }"
                @click.stop="onAddFavorite(item)"
            >
              {{isFavorite(item, favoriteList) ? '已添加收藏' : '添加到收藏'}}
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- 2.5 初次加载骨架占位（避免接口返回前闪现空状态） -->
    <div v-else-if="loading" class="card-grid">
      <div v-for="n in 10" :key="`grid-sk-${n}`" class="media-card is-skeleton" aria-hidden="true">
        <div class="card-cover mg-sk-shimmer"></div>
        <div class="card-body">
          <div class="mg-sk-line mg-sk-line--title mg-sk-shimmer"></div>
          <div class="mg-sk-line mg-sk-line--meta mg-sk-shimmer"></div>
          <div class="mg-sk-actions">
            <div class="mg-sk-btn mg-sk-shimmer"></div>
            <div class="mg-sk-btn mg-sk-shimmer"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. 无数据空状态 -->
    <div v-else class="empty-state">
      <div class="empty-logo">
        <svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle
              cx="40"
              cy="40"
              r="36"
              fill="rgba(244, 88, 115, 0.06)"
              stroke="rgba(255, 255, 255, 0.06)"
              stroke-width="1.5"
          />
          <rect
              x="20"
              y="24"
              width="40"
              height="32"
              rx="6"
              fill="#181a22"
              stroke="#363a47"
              stroke-width="2"
          />
          <line x1="20" y1="32" x2="60" y2="32" stroke="#2d313d" stroke-width="1.5" />
          <circle cx="26" cy="28" r="1.5" fill="#4b5060" />
          <circle cx="31" cy="28" r="1.5" fill="#4b5060" />
          <circle cx="36" cy="28" r="1.5" fill="#4b5060" />
          <polygon
              points="36,38 47,44 36,50"
              fill="rgba(244, 88, 115, 0.22)"
              stroke="#f45873"
              stroke-width="1.8"
              stroke-linejoin="round"
          />
          <circle cx="58" cy="54" r="7" fill="#121318" stroke="#2d313d" stroke-width="1.8" />
          <path
              d="M55.5 51.5L60.5 56.5M60.5 51.5L55.5 56.5"
              stroke="#f45873"
              stroke-width="1.8"
              stroke-linecap="round"
          />
        </svg>
      </div>

      <h3 class="empty-title">{{ emptyTitle }}</h3>
      <p class="empty-desc">{{ emptyDesc }}</p>

      <button type="button" class="empty-reset-btn" @click="emit('clear-search')">
        浏览全部资源
      </button>
    </div>

    <!-- 弹窗组件 -->
    <ResourceModal
        ref="resourceModalRef"
        @download="addDownload"
        @copied="(url) => emit('copied', url)"
    />
    <ImageLightbox ref="lbRef" :top-offset="30"/>

    <BatchActionBar
        :visible="isMultiSelect"
        :count="selectedMap.size"
        :is-all-selected="isAllSelected"
        @toggle-select-all="toggleSelectAll"
        @clear="clearSelection"
        @batch-download="handleBatchDownload"
        @batch-copy="handleBatchCopy"
        @batch-favorite="handleBatchFavorite"
        @batch-delete="handleBatchDelete"
        @batch-playlist="() => emit('batch-playlist', Array.from(selectedMap.keys()))"
        @batch-mark-downloaded="() => emit('batch-mark-downloaded', Array.from(selectedMap.keys()))"
        @exit="exitMultiSelect"
    />

    <MsgBox
        :visible="deleteConfirmVisible"
        :options="{ title: '确认删除', msg: deleteConfirmMsg, type: 1, onClick: handleDeleteConfirmClick }"
    />
  </div>
</template>

<style scoped>
.media-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 12px 18px 84px;
  background: #0e0f12;
  color: #e5e7eb;
  box-sizing: border-box;
}

.empty-state {
  flex: 1;
  min-height: 320px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 24px 16px;
}

.empty-logo {
  width: 84px;
  height: 84px;
  margin-bottom: 14px;
  filter: drop-shadow(0 8px 24px rgba(244, 88, 115, 0.12));
}

.empty-logo svg {
  width: 100%;
  height: 100%;
  display: block;
}

.empty-title {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 600;
  color: #e5e7eb;
  letter-spacing: 0.02em;
}

.empty-desc {
  margin: 0 0 20px;
  max-width: 340px;
  font-size: 13px;
  line-height: 1.6;
  color: #787d8a;
}

.empty-reset-btn {
  height: 36px;
  padding: 0 18px;
  border-radius: 9999px;
  background: rgba(244, 88, 115, 0.14);
  border: 1px solid rgba(244, 88, 115, 0.55);
  color: #f45873;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.empty-reset-btn:hover {
  background: rgba(244, 88, 115, 0.24);
  border-color: rgba(244, 88, 115, 0.85);
}

.media-page::-webkit-scrollbar {
  width: 6px;
}
.media-page::-webkit-scrollbar-track {
  background: transparent;
}
.media-page::-webkit-scrollbar-thumb {
  background: #2c2f3a;
  border-radius: 9999px;
}
.media-page::-webkit-scrollbar-thumb:hover {
  background: #404556;
}

.icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}
.icon-sm {
  width: 13px;
  height: 13px;
}
.icon-xs {
  width: 12px;
  height: 12px;
}

.sub-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: nowrap; /* 单行不折行 */
  gap: 10px;
  margin-bottom: 14px;
  min-width: 0;
}

.sub-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap; /* 固定按钮与滚动区保持同一行 */
  flex: 1;
  min-width: 0;
}

/* 左侧基础功能按钮禁止被压缩 */
.sub-left > .status-tabs,
.sub-left > .sub-pill-btn {
  flex-shrink: 0;
}

/* 已选筛选标签横向滚动区 */
.active-filters-scroll {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 2px 0 4px; /* 给下方横向滚动条留一点位置 */
}

.active-filters-scroll::-webkit-scrollbar {
  height: 4px;
}
.active-filters-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.active-filters-scroll::-webkit-scrollbar-thumb {
  background: #2c2f3a;
  border-radius: 9999px;
}
.active-filters-scroll::-webkit-scrollbar-thumb:hover {
  background: #404556;
}

/* 单个已选筛选标签胶囊 */
.filter-chip {
  height: 30px;
  padding: 0 10px;
  border-radius: 9999px;
  background: #1b1d25;
  border: 1px solid #2b2f3c;
  color: #cbd5e1;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.15s ease;
}

.filter-chip:hover {
  background: rgba(244, 88, 115, 0.12);
  border-color: rgba(244, 88, 115, 0.5);
  color: #f78398;
}

.filter-chip-icon {
  width: 12px;
  height: 12px;
  color: #787d8a;
  flex-shrink: 0;
}
.filter-chip:hover .filter-chip-icon {
  color: #f45873;
}

.filter-chip-x {
  width: 12px;
  height: 12px;
  opacity: 0.65;
  flex-shrink: 0;
}
.filter-chip:hover .filter-chip-x {
  opacity: 1;
}

.status-tabs {
  height: 34px;
  padding: 3px;
  display: flex;
  align-items: center;
  gap: 2px;
  background: #16171c;
  border: 1px solid #282a33;
  border-radius: 9999px;
  box-sizing: border-box;
}

.status-tab {
  height: 26px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: #8b909d;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.status-tab:hover {
  color: #e5e7eb;
}

.status-tab.active {
  background: #2b2e38;
  color: #f3f4f6;
  font-weight: 500;
}

.tab-count {
  font-size: 11.5px;
  opacity: 0.75;
}

.sub-pill-btn {
  height: 34px;
  padding: 0 13px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #16171c;
  border: 1px solid #282a33;
  border-radius: 9999px;
  color: #cbd5e1;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.sub-pill-btn:hover {
  background: #1f2128;
  border-color: #3a3d49;
}

.sub-pill-btn.active {
  color: #f45873;
  background: rgba(244, 88, 115, 0.14);
  border-color: rgba(244, 88, 115, 0.65);
}

/* 多选角标 */
.multiselect-btn {
  position: relative;
}
.multi-count-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 9999px;
  background: #f45873;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}

.card-pub:hover{
  text-decoration: underline;
  color: #f45873;
}

.card-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(
    auto-fill,
    minmax(max(260px, calc((100% - 71px) / 6)), 1fr)
  );
}

.media-card {
  background: #16171c;
  border: 1px solid #24262f;
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
}

.media-card:hover {
  border-color: #3a3d4a;
}

.card-title:hover{
  color: #f07184;
}

/* 选中态：玫红边框与柔和光晕 */
.media-card.is-selected {
  border-color: #f45873;
  box-shadow: 0 0 0 1px #f45873;
}

.media-card.is-skeleton {
  cursor: default;
  pointer-events: none;
}

.mg-sk-shimmer {
  background: linear-gradient(90deg, #161820 25%, #1e212b 50%, #161820 75%);
  background-size: 200% 100%;
  animation: mg-shimmer 1.4s ease-in-out infinite;
}

@keyframes mg-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.mg-sk-line {
  border-radius: 6px;
}

.mg-sk-line--title {
  height: 16px;
  width: 82%;
  margin-bottom: 10px;
}

.mg-sk-line--meta {
  height: 12px;
  width: 55%;
  margin-bottom: 14px;
}

.mg-sk-actions {
  display: flex;
  gap: 8px;
}

.mg-sk-btn {
  flex: 1;
  height: 30px;
  border-radius: 7px;
}

.card-cover {
  position: relative;
  width: 100%;
  aspect-ratio: 1.48 / 1;
  background: #101115;
  overflow: hidden;
}

.cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  opacity: 0;
  transition: opacity 0.35s cubic-bezier(0.22, 1, 0.36, 1);
}

.cover-img.is-loaded {
  opacity: 1;
}

.badge-code {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 3px 8px;
  border: none;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(4px);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.badge-code:hover {
  background: rgba(0, 0, 0, 0.9);
}

.badge-code.copied {
  background: rgba(22, 163, 74, 0.88);
}

.badge-copy-icon {
  width: 0;
  height: 11px;
  opacity: 0;
  margin-left: 0;
  overflow: hidden;
  flex-shrink: 0;
  transition: width 0.15s ease, opacity 0.15s ease, margin-left 0.15s ease;
}

.badge-code:hover .badge-copy-icon {
  width: 11px;
  opacity: 0.9;
  margin-left: 5px;
}

.badge-check-icon {
  width: 11px;
  height: 11px;
  margin-left: 5px;
  flex-shrink: 0;
}

.cover-actions {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  gap: 6px;
}

.cover-bottom-left {
  position: absolute;
  bottom: 8px;
  left: 8px;
  display: flex;
  gap: 6px;
}

.cover-circle-btn.is-delete-btn:hover {
  color: #fb7185;
}

.cover-circle-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  color: #e5e7eb;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.cover-circle-btn:hover {
  background: rgba(0, 0, 0, 0.85);
}

.cover-circle-btn.is-liked {
  color: #f45873;
}

/* 多选圆形复选框 */
.cover-checkbox {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.55);
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cover-checkbox:hover {
  border-color: rgba(255, 255, 255, 0.85);
  background: rgba(0, 0, 0, 0.75);
}

/* 勾选后的玫红实心底与对勾 */
.cover-checkbox.is-checked {
  background: #f45873;
  border-color: #f45873;
  box-shadow: 0 2px 8px rgba(244, 88, 115, 0.45);
}

.checkbox-check {
  width: 14px;
  height: 14px;
  stroke-width: 2.8;
}

.badge-rating {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 3px 7px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(4px);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  line-height: 1;
}

.star-icon {
  width: 11px;
  height: 11px;
  color: #f5b52e;
}

.rating-score {
  color: #f3f4f6;
  font-weight: 700;
}

.rating-count {
  color: #9ca3af;
  font-size: 11px;
}

.card-body {
  padding: 10px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}

.card-title {
  margin: 0;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.45;
  color: #e5e7eb;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: calc(13px * 1.45 * 2);
  transition: color 0.15s ease;
}

.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: #787d8a;
}

.actor-list {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  overflow: hidden;
}

.actor-pill {
  padding: 3px 8px;
  border-radius: 9999px;
  background: #23252e;
  color: #cbd5e1;
  font-size: 11px;
  flex-shrink: 0;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.actor-pill:hover{
  color: #f45873;
  background-color: rgba(244, 88, 115,0.3);
}

.meta-right {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.ext-btn {
  padding: 2px;
  border: none;
  background: transparent;
  color: #787d8a;
  display: inline-flex;
  cursor: pointer;
}
.ext-btn:hover {
  color: #cbd5e1;
}

.date-studio {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sub-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.char-tag {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1px solid #353844;
  color: #8b909d;
  font-size: 10.5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.char-tag:hover{
  color:#f45873;
}

.card-actions {
  margin-top: auto;
  padding-top: 4px;
  display: grid;
  grid-template-columns: 1.45fr 1fr;
  gap: 8px;
}

.btn-action {
  height: 32px;
  border-radius: 7px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
  user-select: none;
}

.btn-download {
  background: rgba(59, 130, 246, 0.08);
  border: 1px solid rgba(59, 130, 246, 0.42);
  color: #60a5fa;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.btn-download:hover:not(:disabled) {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(59, 130, 246, 0.75);
}

.btn-download:active:not(:disabled) {
  transform: scale(0.97);
}

.btn-download.is-loading {
  background: rgba(59, 130, 246, 0.04);
  border-color: rgba(59, 130, 246, 0.25);
  color: #93c5fd;
  cursor: wait;
}

.btn-download.is-success {
  background: rgba(16, 185, 129, 0.12);
  border-color: rgba(16, 185, 129, 0.5);
  color: #34d399;
}

.btn-spinner {
  width: 12px;
  height: 12px;
  border: 2px solid rgba(96, 165, 250, 0.25);
  border-top-color: #60a5fa;
  border-radius: 50%;
  animation: btn-spin 0.65s linear infinite;
  flex-shrink: 0;
}

@keyframes btn-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.btn-icon-check {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  animation: check-pop 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

@keyframes check-pop {
  from { transform: scale(0.5); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}

.btn-download.is-favorited {
  background: rgba(52, 140, 100, 0.1);
  border: 1px solid rgba(52, 140, 100, 0.3);
  color: #72b396;
}

.btn-download.is-favorited:hover {
  background: rgba(52, 140, 100, 0.18);
  border-color: rgba(52, 140, 100, 0.55);
  color: #8ec4ab;
}

.split-btn-group {
  height: 32px;
  display: flex;
  align-items: stretch;
  background: #1c1e26;
  border: 1px solid #2e313d;
  border-radius: 7px;
  overflow: hidden;
}

.split-main {
  flex: 1;
  min-width: 0;
  padding: 0 8px;
  border: none;
  background: transparent;
  color: #cbd5e1;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.split-main:hover {
  background: #252833;
  color: #fff;
}
.split-main.copied {
  color: #34d399;
}

.split-count {
  padding: 0 9px;
  border: none;
  border-left: 1px solid #2e313d;
  background: transparent;
  color: #f3f4f6;
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.split-count:hover {
  background: #252833;
}

.layers-icon {
  width: 13px;
  height: 13px;
  color: #8b909d;
}

.btn-play {
  height: 100%;
  width: 100%;
  border-radius: 7px;
  background: #1d212b;
  color: #d1d5db;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-play:hover {
  background: #252b38;
  border-color: #4b5568;
  color: #fff;
}

.play-badge {
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #f45873;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

/* 无封面 / 加载失败占位图 */
.cover-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: radial-gradient(circle at 50% 45%, #1a1c25 0%, #101115 100%);
  color: #4b5060;
  user-select: none;
}

.placeholder-icon {
  width: 38px;
  height: 38px;
  opacity: 0.75;
}

.placeholder-text {
  font-size: 12px;
  color: #5b606e;
  letter-spacing: 0.06em;
}
</style>