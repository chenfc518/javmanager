<template>
  <Teleport to="body">
    <Transition name="pc-fade">
      <div v-if="visible" class="pc-backdrop" @click.self="close">
        <div class="pc-window" role="dialog" aria-modal="true" aria-label="个人中心">
          <!-- 1. 顶部栏：标题、Tab 与 关闭 -->
          <div class="pc-header">
            <div class="pc-header-left">
              <svg class="pc-user-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <h2 class="pc-title">个人中心</h2>

              <!-- 选项卡切换 -->
              <div class="pc-tabs">
                <button
                    type="button"
                    class="pc-tab-btn"
                    :class="{ active: currentTab === 'downloads' }"
                    @click="switchTab('downloads')"
                >
                  <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
                    <path d="M12 12v9" />
                    <path d="m8 17 4 4 4-4" />
                  </svg>
                  <span>我的下载</span>
                  <span class="pc-tab-count">{{ downloads.length }}</span>
                </button>

                <button
                    type="button"
                    class="pc-tab-btn"
                    :class="{ active: currentTab === 'favorites' }"
                    @click="switchTab('favorites')"
                >
                  <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                  </svg>
                  <span>我的收藏</span>
                  <span class="pc-tab-count">{{ favorites.length }}</span>
                </button>
              </div>
            </div>

            <button type="button" class="pc-close-btn" title="关闭 (Esc)" @click="close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- 2. 工具栏：全选与批量操作统计 -->
          <div class="pc-toolbar">
            <div class="toolbar-left">
              <label class="custom-checkbox-wrap" :class="{ disabled: currentList.length === 0 }">
                <input
                    type="checkbox"
                    class="hidden-input"
                    :checked="isAllSelected"
                    :disabled="currentList.length === 0"
                    @change="toggleSelectAll"
                />
                <span class="custom-checkbox" :class="{ checked: isAllSelected }">
                  <svg v-if="isAllSelected" class="check-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <span class="select-label">全选本列表</span>
              </label>

              <span v-if="selectedIds.size > 0" class="selected-summary">
                已选中 <b class="highlight-num">{{ selectedIds.size }}</b> 项
              </span>
            </div>

            <div class="toolbar-right">
              <template v-if="selectedIds.size > 0">
                <!-- 批量复制按钮（左侧） -->
                <button
                    type="button"
                    class="pc-batch-btn pc-batch-copy-btn"
                    @click="batchCopy"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect width="13" height="13" x="9" y="9" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <span>批量复制 ({{ selectedIds.size }})</span>
                </button>

                <!-- 批量删除按钮（右侧） -->
                <button
                    type="button"
                    class="pc-batch-btn pc-batch-del-btn"
                    @click="batchDelete"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 6h18" />
                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                  </svg>
                  <span>批量删除 ({{ selectedIds.size }})</span>
                </button>
              </template>
            </div>
          </div>

          <!-- 3. 数据行列表 -->
          <div class="pc-list-wrap">
            <div v-if="currentList.length > 0" class="pc-list">
              <!-- 删掉了外层 pc-row 上的 @click，只有点复选框才勾选 -->
              <div
                  v-for="item in currentList"
                  :key="item.id"
                  class="pc-row"
                  :class="{ 'is-checked': selectedIds.has(item.id) }"
              >
                <!-- 只有点击复选框时触发选中 -->
                <div class="row-checkbox" @click="toggleItemSelect(item.id)">
                  <span class="custom-checkbox" :class="{ checked: selectedIds.has(item.id) }">
                    <svg v-if="selectedIds.has(item.id)" class="check-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                </div>

                <!-- 番号徽章 -->
                <div class="row-num" :title="`点击复制 ${item.num}`" @click="copySingle(item.num, `num-${item.id}`)">
                  <span>{{ item.num || '无番号' }}</span>
                  <svg v-if="copiedKey === `num-${item.id}`" class="copy-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>

                <!-- 标题与详情（鼠标点标题不会再触发勾选了） -->
                <div class="row-info">
                   <span
                       class="row-title"
                       :title="item.title"
                       @click.stop="emit('click-title', item)"
                   >
                    {{ item.title }}
                  </span>
                  <div class="row-sub">
                    <span v-if="item.file_size" class="row-tag">{{ formatSize(item.file_size) }}</span>
                    <span v-if="item.created_at" class="row-date">{{ item.created_at }}</span>
                  </div>
                </div>

                <!-- 右侧操作按钮组 -->
                <!-- 右侧操作按钮组 -->
                <!-- 右侧操作按钮组 -->
                <div class="row-actions" @click.stop>
                  <!-- 1. 下载链接：冷蓝胶囊，带链接类型小标签，明确区分是 ed2k 还是 磁力 -->
                  <button
                      v-if="isDownloadLink(item)"
                      type="button"
                      class="row-btn btn-copy-link"
                      :class="{ copied: copiedKey === `link-${item.id}` }"
                      title="点击复制下载链接"
                      @click="copySingle(item.link || item.videolist, `link-${item.id}`)"
                  >
                    <!-- 复制成功对勾 -->
                    <svg v-if="copiedKey === `link-${item.id}`" class="action-icon check-green" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>

                    <!-- 平时图标 -->
                    <svg v-else class="action-icon copy-blue" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <rect width="13" height="13" x="9" y="9" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>

                    <span>{{ copiedKey === `link-${item.id}` ? '已复制' : getCopyBtnText(item) }}</span>
                  </button>

                  <!-- 2. 本地视频：突出播放按钮（带发光播放微圆标） -->
                  <button
                      v-else
                      type="button"
                      class="row-btn btn-play-action"
                      title="立即播放视频"
                      @click="emit('play', item)"
                  >
                    <span class="play-badge-sm">
                      <svg class="play-arrow" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                      </svg>
                    </span>
                    <span class="play-text">播放视频</span>
                  </button>

                  <!-- 3. 删除按钮（带独立微边框，不再贴死在边缘） -->
                  <button
                      type="button"
                      class="row-btn btn-del-action"
                      title="删除记录"
                      @click="deleteSingle(item)"
                  >
                    <svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M3 6h18" />
                      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            <!-- 空状态 -->
            <div v-else class="pc-empty">
              <div class="empty-icon-wrap">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="M10 4v4" />
                  <path d="M2 8h20" />
                </svg>
              </div>
              <p class="empty-text">
                {{ currentTab === 'downloads' ? '暂无下载记录' : '暂无收藏影片' }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import { formatFileSize } from '../utils/index.js';
import { toast } from '../utils/toast.js';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  // 我的下载列表：[{ id, num, title, type: 'lt_x'|'other', link, file_size, created_at }, ...]
  downloads: {
    type: Array,
    default: () => [],
  },
  // 我的收藏列表
  favorites: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits([
  'update:modelValue',
  'close-click',
  'play',
  'delete-single',
  'delete-batch',
  'click-title',
]);

const visible = computed(() => props.modelValue);
const currentTab = ref('downloads'); // 'downloads' | 'favorites'
const selectedIds = reactive(new Set());
const copiedKey = ref('');
let copyTimer = null;

// 当前 Tab 对应的数据源
const currentList = computed(() => {
  return currentTab.value === 'downloads' ? props.downloads : props.favorites;
});

// 是否全选
const isAllSelected = computed(() => {
  if (currentList.value.length === 0) return false;
  return currentList.value.every((item) => selectedIds.has(item.id));
});

// 切换选项卡
function switchTab(tab) {
  currentTab.value = tab;
  selectedIds.clear();
}

// 单项勾选切换
function toggleItemSelect(id) {
  if (selectedIds.has(id)) {
    selectedIds.delete(id);
  } else {
    selectedIds.add(id);
  }
}
// 动态识别是“复制 ed2k”还是“复制磁力”，让工具属性更明确
function getCopyBtnText(item) {
  const link = (item.link || item.videolist || '').trim().toLowerCase();
  if (link.startsWith('ed2k://')) return '复制 ed2k';
  if (link.startsWith('magnet:?')) return '复制磁力';
  return '复制链接';
}
// 全选 / 取消全选
function toggleSelectAll() {
  if (isAllSelected.value) {
    selectedIds.clear();
  } else {
    currentList.value.forEach((item) => selectedIds.add(item.id));
  }
}

function formatSize(bytes) {
  if (!bytes) return '';
  return formatFileSize(bytes, 1);
}

// 复制功能
async function copySingle(text, key) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }

  copiedKey.value = key;
  toast.success('已复制到剪贴板');
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedKey.value = '';
  }, 1500);
}

// 单个删除
function deleteSingle(item) {
  emit('delete-single', {
    tab: currentTab.value,
    item,
  });
  selectedIds.delete(item.id);
}

// 批量删除
function batchDelete() {
  const ids = Array.from(selectedIds);
  if (ids.length === 0) return;

  emit('delete-batch', {
    tab: currentTab.value,
    ids,
  });
  selectedIds.clear();
}


function close() {
  emit('update:modelValue', false);
  emit('close-click');
}

function onKeydown(e) {
  if (visible.value && e.key === 'Escape') close();
}

// 批量复制已选中项的下载链接
async function batchCopy() {
  const selectedItems = currentList.value.filter((item) => selectedIds.has(item.id));
  const links = selectedItems
      .map((item) => item.link || item.videolist)
      .filter(Boolean);

  if (links.length === 0) {
    toast.warning('所选条目暂无有效下载链接');
    return;
  }

  const textToCopy = links.join('\n');
  try {
    await navigator.clipboard.writeText(textToCopy);
  } catch {
    const el = document.createElement('textarea');
    el.value = textToCopy;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }

  toast.success(`已复制 ${links.length} 个链接`);
}

// 删除下载记录（单个和批量通用）
async function handleDeleteDownload(ids) {
  // ids 可以传单个数字 1，也可以传数组 [1, 2, 3]
  const idArray = Array.isArray(ids) ? ids : [ids];

  const res = await fetch(window.get_api_url('api/delete_download'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: idArray })
  });

  if (res.ok) {
    const data = await res.json();
    if (data.success) {
      // 直接用返回的最新列表更新 favoriteList，界面瞬间刷新！
      favoriteList.value = data.list;
      toast.success(`已删除 ${data.deletedCount} 条记录`);
    }
  } else {
    toast.error('删除失败，请重试');
  }
}

function isDownloadLink(item) {
  const link = (item.link || item.videolist || '').trim().toLowerCase();
  if (!link) return false;

  // 1. 优先通过链接前缀判断（100% 准确）
  if (link.startsWith('ed2k://') || link.startsWith('magnet:?')) {
    return true;
  }

  return item.type !== 'favorite' && item.vtype !== 'local';
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  clearTimeout(copyTimer);
});
</script>

<style scoped>
.pc-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1800;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.pc-window {
  width: min(94vw, 920px);
  height: min(84vh, 700px);
  background: #14161c;
  border: 1px solid #282b36;
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: #e5e7eb;
}

/* 1. 顶部 Header */
.pc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  background: #181a22;
  border-bottom: 1px solid #252834;
  flex-shrink: 0;
}

.pc-header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pc-user-icon {
  width: 17px;
  height: 17px;
  color: #f45873;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 28px;              /* 👈 锁死和按钮一样的高度 */
  min-height: 28px;
}

.pc-title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 600;
  color: #f3f4f6;
}
.action-icon {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}
.pc-tabs {
  margin-left: 8px;
  padding: 3px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  background: #101217;
  border: 1px solid #262934;
  border-radius: 9999px;
}

.pc-tab-btn {
  height: 28px;
  padding: 0 12px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: #8b909d;
  font-size: 12.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-copy-link {
  background: rgba(59, 130, 246, 0.08);
  border: 1px solid rgba(59, 130, 246, 0.35);
  color: #70a7f7;
}

.btn-copy-link:hover {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(59, 130, 246, 0.65);
  color: #93c5fd;
}

.copy-blue {
  color: #60a5fa;
}

/* 复制成功瞬间变绿 */
.btn-copy-link.copied {
  background: rgba(16, 185, 129, 0.12);
  border-color: rgba(16, 185, 129, 0.5);
  color: #34d399;
}
.check-green {
  color: #34d399;
}

/* ================= 2. 播放视频按钮（更有存在感的重点操作） ================= */
.btn-play-action {
  background: #202430;
  border: 1px solid #363d50;
  color: #f3f4f6;
  padding: 0 13px 0 9px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
}

.btn-play-action:hover {
  background: #282e3e;
  border-color: #4b556e;
  color: #fff;
  transform: translateY(-1px);
}

.btn-play-action:active {
  transform: translateY(0);
}

/* 播放按钮内部的圆形小徽章（微光原点） */
.play-badge-sm {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #3b82f6;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 0 6px rgba(59, 130, 246, 0.4);
}

.play-arrow {
  width: 8px;
  height: 8px;
  margin-left: 1px; /* 视觉微调质心居中 */
}

/* ================= 3. 删除按钮（低调收拢） ================= */
.btn-del-action {
  width: 30px;
  height: 30px;
  padding: 0;
  background: transparent;
  border: 1px solid transparent;
  color: #6b7280;
  border-radius: 6px;
}

.btn-del-action:hover {
  background: rgba(244, 88, 115, 0.12);
  border-color: rgba(244, 88, 115, 0.4);
  color: #f45873;
}

/* 通用批量按钮 */
.pc-batch-btn {
  height: 28px;
  padding: 0 11px;
  border-radius: 6px;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: all 0.15s ease;
  user-select: none;
}

.pc-batch-btn svg {
  width: 13px;
  height: 13px;
}

/* 批量复制：冷蓝风格 */
.pc-batch-copy-btn {
  border: 1px solid rgba(59, 130, 246, 0.45);
  background: rgba(59, 130, 246, 0.12);
  color: #60a5fa;
}
.pc-batch-copy-btn:hover {
  background: rgba(59, 130, 246, 0.22);
  border-color: rgba(59, 130, 246, 0.75);
}

/* 批量删除：暗红风格 */
.pc-batch-del-btn {
  border: 1px solid rgba(244, 88, 115, 0.45);
  background: rgba(244, 88, 115, 0.12);
  color: #f45873;
}
.pc-batch-del-btn:hover {
  background: rgba(244, 88, 115, 0.22);
  border-color: rgba(244, 88, 115, 0.75);
}

/* 行样式：去掉 cursor: pointer，只有移入复选框才显示手势 */
.pc-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #181a22;
  border: 1px solid #232632;
  transition: all 0.15s ease;
}

.pc-row:hover {
  background: #1c1f28;
  border-color: #353948;
}

.pc-row.is-checked {
  border-color: rgba(244, 88, 115, 0.45);
  background: rgba(244, 88, 115, 0.04);
}

.row-checkbox {
  display: flex;
  align-items: center;
  cursor: pointer;
  padding: 4px; /* 扩大一点复选框的可点击区域 */
  margin: -4px;
}

.pc-tab-btn:hover {
  color: #e5e7eb;
}

.pc-tab-btn.active {
  background: #232734;
  color: #f3f4f6;
}

.tab-icon {
  width: 13px;
  height: 13px;
}

.pc-tab-count {
  padding: 0 5px;
  height: 16px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.08);
  color: #9ca3af;
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  font-variant-numeric: tabular-nums;
}

.pc-tab-btn.active .pc-tab-count {
  background: rgba(244, 88, 115, 0.2);
  color: #f45873;
}

.pc-close-btn {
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
  cursor: pointer;
  transition: all 0.15s ease;
}

.pc-close-btn svg {
  width: 15px;
  height: 15px;
}

.pc-close-btn:hover {
  background: rgba(244, 88, 115, 0.16);
  border-color: rgba(244, 88, 115, 0.6);
  color: #f45873;
}

/* 2. 工具栏 */
.pc-toolbar {
  height: 48px;              /* 👈 锁死固定高度 */
  min-height: 48px;
  max-height: 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;           /* 👈 上下 padding 改为 0，完全靠 height 居中 */
  background: #14161c;
  border-bottom: 1px solid #20232d;
  flex-shrink: 0;
  box-sizing: border-box;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 100%;
}

.custom-checkbox-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
}
.custom-checkbox-wrap.disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.hidden-input {
  display: none;
}

.custom-checkbox {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1.5px solid #4b5063;
  background: #181a22;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
}

.custom-checkbox.checked {
  background: #f45873;
  border-color: #f45873;
}

.check-svg {
  width: 12px;
  height: 12px;
  stroke: #fff;
}

.select-label {
  font-size: 13px;
  color: #cbd5e1;
}

.selected-summary {
  font-size: 12.5px;
  color: #8b909d;
}

.highlight-num {
  color: #f45873;
}

.pc-batch-del-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid rgba(244, 88, 115, 0.45);
  background: rgba(244, 88, 115, 0.12);
  color: #f45873;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.pc-batch-del-btn svg {
  width: 13px;
  height: 13px;
}

.pc-batch-del-btn:hover {
  background: rgba(244, 88, 115, 0.22);
}

/* 3. 数据行列表 */
.pc-list-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 16px 20px;
}

.pc-list-wrap::-webkit-scrollbar {
  width: 6px;
}
.pc-list-wrap::-webkit-scrollbar-thumb {
  background: #2b2e3a;
  border-radius: 9999px;
}

.pc-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pc-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #181a22;
  border: 1px solid #232632;
  cursor: pointer;
  transition: all 0.15s ease;
}

.pc-row:hover {
  background: #1c1f28;
  border-color: #353948;
}

.pc-row.is-checked {
  border-color: rgba(244, 88, 115, 0.45);
  background: rgba(244, 88, 115, 0.04);
}

.row-checkbox {
  display: flex;
  align-items: center;
  cursor: pointer;
}

/* 番号徽章 */
.row-num {
  padding: 3px 8px;
  border-radius: 6px;
  background: #101217;
  border: 1px solid #2c303f;
  color: #f3f4f6;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.row-num:hover {
  border-color: #f45873;
}

.copy-check {
  width: 11px;
  height: 11px;
  color: #34d399;
}

/* 标题与详情 */
.row-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.row-title {
  font-size: 13px;
  color: #e5e7eb;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer; /* 👈 鼠标悬停显示手势 */
  transition: color 0.15s ease;
}

/* 悬停时微微变成主题玫红，提示可点击 */
.row-title:hover {
  color: #f45873;
}

.row-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: #787d8a;
}

.row-tag {
  padding: 1px 5px;
  border-radius: 4px;
  background: #232734;
  color: #9ca3af;
}

/* 右侧操作区：整齐对齐 */
.row-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  user-select: none;
}

.row-btn {
  height: 30px;
  padding: 0 11px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  box-sizing: border-box;
}


/* 空状态 */
.pc-empty {
  padding: 80px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.empty-icon-wrap {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: #181a22;
  border: 1px solid #242732;
  color: #6b7280;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.empty-icon-wrap svg {
  width: 22px;
  height: 22px;
}

.empty-text {
  margin: 0;
  font-size: 13.5px;
  color: #787d8a;
}

/* 弹窗淡入淡出动效 */
.pc-fade-enter-active,
.pc-fade-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.pc-fade-enter-from,
.pc-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}
</style>