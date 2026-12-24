<script setup>
import { computed } from 'vue';
// 如果项目其他地方还用到旧 scss，可以保留注释；现在样式和动画已全部内置
// import './msg-box.scss';
// import './scss/fade-bg.scss';

const props = defineProps({
  visible: Boolean,
  options: {
    type: Object,
    default: () => ({ title: '提示', msg: '', type: 1, onClick: null }),
  },
});

// 不直接修改 props，返回标准化后的新对象
const mergedOptions = computed(() => {
  const raw = props.options || {};
  return {
    title: raw.title || '提示',
    msg: raw.msg ?? '',
    type: raw.type || 1, // 1: 确认框(确定+取消)  2: 提示框(仅确定)
    onClick: typeof raw.onClick === 'function' ? raw.onClick : null,
  };
});

function handleClick(type) {
  mergedOptions.value.onClick?.(type);
}
</script>

<template>
  <Teleport to="body">
    <Transition name="mb-fade">
      <div v-if="visible" class="mb-backdrop">
        <div class="mb-window" role="dialog" aria-modal="true">
          <!-- 顶部标题栏 -->
          <div class="mb-header">
            <div class="mb-title-wrap">
              <!-- type === 1 确认框：琥珀色警告图标 -->
              <span v-if="mergedOptions.type === 1" class="mb-icon-badge is-warn">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                </svg>
              </span>

              <!-- type === 2 提示框：蓝色信息图标 -->
              <span v-else class="mb-icon-badge is-info">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 16v-4" />
                  <path d="M12 8h.01" />
                </svg>
              </span>

              <h3 class="mb-title">{{ mergedOptions.title }}</h3>
            </div>

            <!-- 与 Setting.vue 同款关闭按钮 -->
            <button
                type="button"
                class="mb-close-btn"
                title="关闭"
                aria-label="关闭"
                @click="handleClick(2)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          <!-- 内容区 -->
          <div class="mb-body">
            {{ mergedOptions.msg }}
          </div>

          <!-- 底部按钮区 -->
          <div class="mb-footer">
            <button
                v-if="mergedOptions.type === 1"
                type="button"
                class="mb-btn mb-btn-secondary"
                @click="handleClick(2)"
            >
              取消
            </button>

            <button
                type="button"
                class="mb-btn mb-btn-primary"
                @click="handleClick(1)"
            >
              确定
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* 遮罩层：避开 Electron 30px 顶部栏，层级高于所有设置/详情/进度弹窗 */
.mb-backdrop {
  position: fixed;
  top: 30px;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3000;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

/* 弹窗主体 */
.mb-window {
  width: min(90vw, 420px);
  background: #16181f;
  border: 1px solid #2b2e3a;
  border-radius: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
  overflow: hidden;
  color: #e5e7eb;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

/* 头部 */
.mb-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 18px;
  background: #181a22;
  border-bottom: 1px solid #252834;
}

.mb-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.mb-icon-badge {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.mb-icon-badge svg {
  width: 15px;
  height: 15px;
}

.mb-icon-badge.is-warn {
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.35);
  color: #fbbf24;
}

.mb-icon-badge.is-info {
  background: rgba(59, 130, 246, 0.14);
  border: 1px solid rgba(59, 130, 246, 0.35);
  color: #60a5fa;
}

.mb-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #f3f4f6;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mb-close-btn {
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

.mb-close-btn svg {
  width: 15px;
  height: 15px;
}

.mb-close-btn:hover {
  background: rgba(244, 88, 115, 0.16);
  border-color: rgba(244, 88, 115, 0.6);
  color: #f45873;
}

/* 正文区 */
.mb-body {
  padding: 20px 20px 22px;
  font-size: 13.5px;
  line-height: 1.65;
  color: #cbd5e1;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 底部按钮区 */
.mb-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 18px;
  background: #14161c;
  border-top: 1px solid #222530;
}

.mb-btn {
  height: 34px;
  min-width: 76px;
  padding: 0 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.mb-btn-primary {
  background: rgba(59, 130, 246, 0.16);
  border: 1px solid rgba(59, 130, 246, 0.55);
  color: #60a5fa;
}

.mb-btn-primary:hover {
  background: rgba(59, 130, 246, 0.28);
  border-color: rgba(59, 130, 246, 0.85);
  color: #93c5fd;
}

.mb-btn-secondary {
  background: #222530;
  border: 1px solid #323646;
  color: #e5e7eb;
}

.mb-btn-secondary:hover {
  background: #2c303f;
  color: #fff;
}

/* 淡入淡出与轻弹出动画 */
.mb-fade-enter-active,
.mb-fade-leave-active {
  transition: opacity 0.16s ease;
}

.mb-fade-enter-from,
.mb-fade-leave-to {
  opacity: 0;
}

.mb-fade-enter-from .mb-window,
.mb-fade-leave-to .mb-window {
  transform: scale(0.95);
}
</style>