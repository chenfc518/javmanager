<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div
          v-if="visible && currentItem"
          class="modal-backdrop"
          @click.self="close"
      >
        <div class="resource-modal" role="dialog" aria-modal="true" aria-label="选择资源">
          <!-- 弹窗头部 -->
          <div class="modal-header">
            <div class="header-left">
              <h3 class="modal-title">选择资源</h3>
              <!-- 统一使用 num 字段 -->
              <span v-if="currentItem.num" class="code-pill">{{ currentItem.num }}</span>
              <span class="total-text">共 {{ resources.length }} 个资源</span>
            </div>

            <button type="button" class="close-btn" title="关闭 (Esc)" @click="close">
              <svg class="icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          <!-- 资源列表 -->
          <div class="resource-list">
            <div
                v-for="(res, idx) in resources"
                :key="idx"
                class="resource-row"
                :class="{ 'is-default': res.isDefault || idx === 0 }"
            >
              <!-- 左侧信息 -->
              <div class="res-info">
                <div class="res-meta">
                  <!-- 类型标签：ed2k / 磁力 -->
                  <span class="type-badge" :class="getResType(res) === 'ed2k' ? 'is-ed2k' : 'is-magnet'">
                    {{ getResType(res) === 'ed2k' ? 'ed2k' : '磁力' }}
                  </span>

                  <!-- 文件大小 -->
                  <span v-if="res.size && res.size > 0" class="res-size">
                    {{ formatSize(res.size) }}
                  </span>
                  <span v-else class="res-size unknown">大小未知</span>

                  <!-- 时间（自动转换成类似 10d, 14d 的紧凑格式） -->
                  <span v-if="formatTimeAgo(res)" class="res-age">
                    <svg class="icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                    <span :title="formatTimeAgo(res.added_at)?.f + '前'">{{ formatTimeAgo(res.added_at)?.s }}</span>
                  </span>

                  <!-- 默认标签 -->
                  <span v-if="res.isDefault || idx === 0" class="default-badge">默认</span>
                </div>

                <!-- 资源文件名/标题 -->
                <div class="res-name" :title="getResName(res.link)?.fileName">
                  {{ getResName(res.link)?.fileName }}
                </div>
              </div>

              <!-- 右侧操作按钮 -->
              <div class="res-actions">
                <!-- 复制按钮 -->
                <button
                    type="button"
                    class="act-btn act-copy"
                    :class="{ copied: copiedKey === idx }"
                    :title="copiedKey === idx ? '已复制' : '复制链接'"
                    @click.stop="copyLink(res.link, idx)"
                >
                  <!-- 复制成功显示对勾 -->
                  <svg v-if="copiedKey === idx" class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <!-- 默认复制图标 -->
                  <svg v-else class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <span>{{ copiedKey === idx ? '已复制' : '复制' }}</span>
                </button>

                <!-- 下载按钮 -->
                <button
                    type="button"
                    class="act-btn act-download"
                    @click.stop="addDownload(res)"
                >
                  <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
                    <path d="M12 12v9" />
                    <path d="m8 17 4 4 4-4" />
                  </svg>
                  <span>添加到下载</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import {formatFileSize, formatTimeAgo, parseLink} from '../utils/index.js';

const emit = defineEmits(['download', 'copied']);

const visible = ref(false);
const currentItem = ref(null);
const copiedKey = ref(-1);
let copyTimer = null;

const resources = computed(() => currentItem.value?.resources || []);

function getResName(link){
  return parseLink(link);
}

function open(item) {
  currentItem.value = item;
  visible.value = true;
  copiedKey.value = -1;
  window.addEventListener('keydown', onKeydown);
}

function close() {
  visible.value = false;
  clearTimeout(copyTimer);
  window.removeEventListener('keydown', onKeydown);
}

function onKeydown(e) {
  if (e.key === 'Escape') close();
}

// 获取链接类型
function getResType(res) {
  if (res.type) return res.type;
  if (res.url?.startsWith('ed2k://')) return 'ed2k';
  return 'magnet';
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return '大小未知';
  return formatFileSize(bytes, 2);
}

// 复制链接并改变按钮状态
async function copyLink(url, idx) {
  if (!url) return;

  try {
    await navigator.clipboard.writeText(url);
  } catch {
    // 降级兼容
    const el = document.createElement('textarea');
    el.value = url;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }

  copiedKey.value = idx;
  emit('copied', url);

  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedKey.value = -1;
  }, 1500);
}

function addDownload(item) {
  // let obj = {};
  // obj.link = item.link;
  // obj.file_size = item.size;
  // obj.title = item.title;
  // obj.movie_id = item.id;
  emit('download', item)
}

onUnmounted(() => {
  clearTimeout(copyTimer);
  window.removeEventListener('keydown', onKeydown);
});

defineExpose({ open, close });
</script>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.resource-modal {
  width: min(94vw, 700px);
  max-height: 82vh;
  background: #16181f;
  border: 1px solid #2a2d38;
  border-radius: 14px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: #e5e7eb;
}

/* 头部 */
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 20px 14px;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.modal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f3f4f6;
}

.code-pill {
  padding: 2px 9px;
  border-radius: 6px;
  background: #101217;
  border: 1px solid #2b2e3a;
  color: #f3f4f6;
  font-size: 12.5px;
  font-weight: 700;
}

.total-text {
  font-size: 12.5px;
  color: #787d8a;
}

.close-btn {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #8b909d;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}
.close-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}
.icon-close {
  width: 16px;
  height: 16px;
}

/* 资源列表 */
.resource-list {
  padding: 0 20px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.resource-row {
  padding: 13px 15px;
  background: #1b1d25;
  border: 1px solid #2a2d38;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  transition: border-color 0.15s ease;
}

.resource-row.is-default {
  border-color: rgba(88, 132, 212, 0.45);
}

.res-info {
  min-width: 0;
  flex: 1;
}

.res-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.type-badge {
  padding: 2px 8px;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.3;
}
.type-badge.is-ed2k {
  background: rgba(59, 130, 246, 0.16);
  color: #79a6f8;
}
.type-badge.is-magnet {
  background: rgba(244, 88, 115, 0.14);
  color: #de6a81;
}

.res-size {
  font-size: 13px;
  font-weight: 700;
  color: #f3f4f6;
}
.res-size.unknown {
  font-weight: 400;
  color: #787d8a;
}

.res-age {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #787d8a;
}

.default-badge {
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(16, 185, 129, 0.16);
  color: #34d399;
  font-size: 11px;
  font-weight: 600;
}

.res-name {
  margin-top: 7px;
  font-size: 12.5px;
  line-height: 1.45;
  color: #8b909d;
  word-break: break-all;
}

/* 右侧按钮 */
.res-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.act-btn {
  height: 34px;
  padding: 0 12px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.act-copy {
  background: #222530;
  border: 1px solid #333745;
  color: #e5e7eb;
}
.act-copy:hover {
  background: #2b2f3d;
}
.act-copy.copied {
  color: #34d399;
  border-color: rgba(52, 211, 153, 0.5);
  background: rgba(16, 185, 129, 0.1);
}

.act-download {
  background: rgba(59, 130, 246, 0.08);
  border: 1px solid rgba(59, 130, 246, 0.42);
  color: #60a5fa;
}
.act-download:hover {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(59, 130, 246, 0.75);
}

.icon-sm {
  width: 13px;
  height: 13px;
}
.icon-xs {
  width: 12px;
  height: 12px;
}

/* 弹窗淡入动画 */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
  transform: scale(0.97);
}
</style>