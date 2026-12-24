<template>
  <div class="window-controls">
    <!-- 绿色：+（最大化 / 还原） -->
    <button
        type="button"
        class="win-btn is-max"
        title="最大化"
        aria-label="最大化"
        @click="emit('maximize')"
    >
      <svg class="win-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <line x1="6" y1="2.5" x2="6" y2="9.5" />
        <line x1="2.5" y1="6" x2="9.5" y2="6" />
      </svg>
    </button>

    <!-- 黄绿色：-（最小化） -->
    <button
        type="button"
        class="win-btn is-min"
        title="最小化"
        aria-label="最小化"
        @click="emit('minimize')"
    >
      <svg class="win-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <line x1="2.5" y1="6" x2="9.5" y2="6" />
      </svg>
    </button>

    <!-- 红色：×（关闭） -->
    <button
        type="button"
        class="win-btn is-close"
        title="关闭"
        aria-label="关闭"
        @click="emit('close')"
    >
      <svg class="win-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <line x1="3" y1="3" x2="9" y2="9" />
        <line x1="9" y1="3" x2="3" y2="9" />
      </svg>
    </button>
  </div>
</template>

<script setup>
const emit = defineEmits(['maximize', 'minimize', 'close']);
</script>

<style scoped>
.window-controls {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  /* 在 Electron 拖拽标题栏中必须加上这行，否则按钮点不动 */
  -webkit-app-region: no-drag;
}

.win-btn {
  width: 14px;
  height: 14px;
  padding: 0;
  border: none;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: rgba(0, 0, 0, 0.72);
  transition: filter 0.15s ease, transform 0.1s ease;
}

.win-btn:active {
  transform: scale(0.92);
}

/* 对应图片里的三个圆点颜色 */
.is-max {
  background-color: #28c940;
}
.is-min {
  background-color: #d2f65f;
}
.is-close {
  background-color: #ff5f57;
}

.win-icon {
  width: 10px;
  height: 10px;
  opacity: 0;
  transition: opacity 0.12s ease;
}

/* 鼠标移到整组按钮上时，三个同时显示 + - ×（仿 macOS 风格） */
/* 如果你只想鼠标指着哪个才显示哪个，把下面这行改成 .win-btn:hover .win-icon 即可 */
.window-controls:hover .win-icon {
  opacity: 1;
}

.win-btn:hover {
  filter: brightness(1.06);
}
</style>