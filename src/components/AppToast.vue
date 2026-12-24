<template>
  <Teleport to="body">
    <div class="toast-wrap" aria-live="polite">
      <TransitionGroup name="toast-pop">
        <div
            v-for="item in toastState.list"
            :key="item.id"
            class="toast-pill"
            :class="`is-${item.type}`"
        >
          <!-- 成功图标 -->
          <span v-if="item.type === 'success'" class="toast-badge badge-success">
            <svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>

          <!-- 错误图标 -->
          <span v-else-if="item.type === 'error'" class="toast-badge badge-error">
            <svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </span>

          <!-- 警告图标 -->
          <span v-else-if="item.type === 'warning'" class="toast-badge badge-warning">
            <svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <line x1="12" y1="7" x2="12" y2="13" />
              <circle cx="12" cy="17" r="0.8" fill="currentColor" />
            </svg>
          </span>

          <!-- 信息图标 -->
          <span v-else-if="item.type === 'info'" class="toast-badge badge-info">
            <svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <circle cx="12" cy="8" r="0.8" fill="currentColor" />
              <line x1="12" y1="12" x2="12" y2="17" />
            </svg>
          </span>

          <!-- 提示文案 -->
          <span class="toast-text">{{ item.message }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup>
import { toastState } from '../utils/toast.js';
</script>

<style scoped>
.toast-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 25%;
  z-index: 9999; /* 保证盖在弹窗、灯箱、批量栏最上层 */
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 0 16px;
  pointer-events: none; /* 完全不挡鼠标点击 */
  user-select: none;
}

.toast-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(88vw, 420px);
  padding: 9px 16px;
  border-radius: 9999px;
  background: rgba(28, 31, 40, 0.88);
  backdrop-filter: blur(14px);
  border: 1px solid rgba(255, 255, 255, 0.11);
  /* 顶部增加 1px 微弱内高光，更有磨砂玻璃立体感 */
  box-shadow:
      0 12px 32px rgba(0, 0, 0, 0.55),
      inset 0 1px 0 rgba(255, 255, 255, 0.08);
  color: #f3f4f6;
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.35;
}

.toast-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 状态小圆标 */
.toast-badge {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.toast-icon {
  width: 11px;
  height: 11px;
}

.badge-success {
  background: rgba(16, 185, 129, 0.18);
  color: #34d399;
}

.badge-error {
  background: rgba(244, 88, 115, 0.18);
  color: #f45873;
}

.badge-warning {
  background: rgba(245, 158, 11, 0.18);
  color: #fbbf24;
}

.badge-info {
  background: rgba(59, 130, 246, 0.18);
  color: #60a5fa;
}

/* 弹簧进出场动画 */
.toast-pop-move,
.toast-pop-enter-active,
.toast-pop-leave-active {
  transition: all 0.24s cubic-bezier(0.16, 1, 0.3, 1);
}

.toast-pop-enter-from {
  opacity: 0;
  transform: translateY(12px) scale(0.92);
}

.toast-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.95);
}

.toast-pop-leave-active {
  position: absolute;
}
</style>