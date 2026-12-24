<template>
  <Transition name="action-bar-pop">
    <div v-if="visible" class="batch-bar-container">
      <div class="batch-bar">
        <!-- 1. 左侧计数 -->
        <div class="count-label">
          <span>已选</span>
          <b class="count-num">{{ count }}</b>
          <span>部</span>
        </div>

        <!-- 2. 全选 / 清空 -->
        <button type="button" class="bar-btn" @click="emit('toggle-select-all')">
          {{ isAllSelected ? '取消全选' : '全选本页' }}
        </button>

        <button
            type="button"
            class="bar-btn"
            :disabled="count === 0"
            @click="emit('clear')"
        >
          清空
        </button>

        <div class="divider"></div>

        <!-- 3. 主操作：下载（蓝色胶囊） -->
        <button
            type="button"
            class="bar-btn btn-primary"
            :disabled="count === 0"
            @click="emit('batch-download')"
        >
          <svg class="bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
            <path d="M12 12v9" />
            <path d="m8 17 4 4 4-4" />
          </svg>
          <span>添加到下载</span>
        </button>

        <!-- 4. 批量复制链接 -->
        <button
            type="button"
            class="bar-btn"
            :disabled="count === 0"
            @click="emit('batch-copy')"
        >
          <svg class="bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect width="13" height="13" x="9" y="9" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
          <span>复制链接</span>
        </button>

        <!-- 5. 设为已下载 -->
<!--        <button-->
<!--            type="button"-->
<!--            class="bar-btn"-->
<!--            :disabled="count === 0"-->
<!--            @click="emit('batch-mark-downloaded')"-->
<!--        >-->
<!--          <svg class="bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">-->
<!--            <polyline points="20 6 9 17 4 12" />-->
<!--          </svg>-->
<!--          <span>设为已下载</span>-->
<!--        </button>-->

        <!-- 6. 加入想看 -->
        <button
            type="button"
            class="bar-btn"
            :disabled="count === 0"
            @click="emit('batch-favorite')"
        >
          <svg class="bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
          <span>加入收藏</span>
        </button>

        <!-- 7. 批量删除 -->
        <button
            type="button"
            class="bar-btn btn-danger"
            :disabled="count === 0"
            @click="emit('batch-delete')"
        >
          <svg class="bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
          <span>删除</span>
        </button>

        <!-- 7. 加入片单 -->
<!--        <button-->
<!--            type="button"-->
<!--            class="bar-btn"-->
<!--            :disabled="count === 0"-->
<!--            @click="emit('batch-playlist')"-->
<!--        >-->
<!--          <svg class="bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">-->
<!--            <line x1="8" y1="6" x2="21" y2="6" />-->
<!--            <line x1="8" y1="12" x2="21" y2="12" />-->
<!--            <line x1="8" y1="18" x2="16" y2="18" />-->
<!--            <line x1="3" y1="6" x2="3.01" y2="6" />-->
<!--            <line x1="3" y1="12" x2="3.01" y2="12" />-->
<!--            <line x1="19" y1="16" x2="19" y2="22" />-->
<!--            <line x1="16" y1="19" x2="22" y2="19" />-->
<!--          </svg>-->
<!--          <span>加入片单</span>-->
<!--        </button>-->

        <!-- 8. 退出多选 -->
        <button
            type="button"
            class="bar-btn btn-exit"
            @click="emit('exit')"
        >
          <svg class="bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
          <span>退出多选</span>
        </button>
      </div>
    </div>
  </Transition>
</template>

<script setup>
const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
  count: {
    type: Number,
    default: 0,
  },
  isAllSelected: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits([
  'toggle-select-all',
  'clear',
  'batch-download',
  'batch-copy',
  'batch-mark-downloaded',
  'batch-favorite',
  'batch-delete',
  'batch-playlist',
  'exit',
]);
</script>

<style scoped>
/* 悬浮容器：固定在分页条上方，居中 */
.batch-bar-container {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 76px; /* 恰好在底部分页条之上，换行时会自动向上延伸 */
  z-index: 1050;
  display: flex;
  justify-content: center;
  padding: 0 16px;
  pointer-events: none;
  user-select: none;
}

/* 核心自适应栏 */
.batch-bar {
  pointer-events: auto;
  display: flex;
  flex-wrap: wrap;          /* 👈 关键：宽度不够时自动换行显示所有按钮 */
  align-items: center;
  justify-content: center;  /* 换行后居中排列 */
  gap: 6px;
  width: fit-content;
  max-width: 100%;
  padding: 6px 10px;
  background: rgba(18, 20, 26, 0.94);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 22px;      /* 👈 单行时呈胶囊状，多行时呈圆角面板，不裁切按钮 */
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65);
  box-sizing: border-box;
}

/* 计数文字 */
.count-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px 0 4px;
  color: #9ca3af;
  font-size: 13px;
  white-space: nowrap;
}

.count-num {
  color: #f3f4f6;
  font-size: 14.5px;
  font-variant-numeric: tabular-nums;
}

.divider {
  width: 1px;
  height: 18px;
  background: rgba(255, 255, 255, 0.12);
  margin: 0 2px;
}

/* 单个按钮 */
.bar-btn {
  height: 34px;
  padding: 0 13px;
  border-radius: 9999px;
  border: none;
  background: #242733;
  color: #e5e7eb;
  font-size: 13px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
}

.bar-btn:hover:not(:disabled) {
  background: #2e3242;
  color: #fff;
}

.bar-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.bar-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 蓝色主操作 */
.btn-primary {
  background: #2563eb;
  color: #fff;
}

.btn-primary:hover:not(:disabled) {
  background: #1d4ed8;
}

/* 危险操作：删除 */
.btn-danger {
  background: rgba(244, 63, 94, 0.16);
  border: 1px solid rgba(244, 63, 94, 0.45);
  color: #fb7185;
}

.btn-danger:hover:not(:disabled) {
  background: rgba(244, 63, 94, 0.28);
  border-color: rgba(244, 63, 94, 0.75);
  color: #fff;
}

/* 退出多选 */
.btn-exit {
  background: rgba(255, 255, 255, 0.08);
  color: #d1d5db;
}

.btn-exit:hover {
  background: rgba(255, 255, 255, 0.15);
  color: #fff;
}

.bar-icon {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

/* 窗口较窄换行时：隐藏竖分割线，稍微收紧按钮尺寸 */
@media (max-width: 960px) {
  .divider {
    display: none;
  }
  .batch-bar {
    padding: 8px 10px;
    border-radius: 16px;
    gap: 6px;
  }
  .bar-btn {
    height: 30px;
    padding: 0 11px;
    font-size: 12px;
    gap: 4px;
  }
}

/* 底部滑入淡出动效 */
.action-bar-pop-enter-active,
.action-bar-pop-leave-active {
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.22s ease;
}

.action-bar-pop-enter-from,
.action-bar-pop-leave-to {
  opacity: 0;
  transform: translateY(20px) scale(0.96);
}
</style>