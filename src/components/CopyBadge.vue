<template>
  <button
      class="code-badge"
      :class="{ copied: isCopied }"
      type="button"
      :title="isCopied ? '已复制' : title"
      :aria-label="`${title} ${text}`"
      @click.stop="handleCopy"
  >
    <span class="code-text">{{ isCopied ? '已复制' : text }}</span>

    <!-- 复制成功对勾图标 / 平时悬停显示的复制图标 -->
    <svg
        v-if="isCopied"
        class="icon check-icon"
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>

    <svg
        v-else
        class="icon copy-icon"
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
    >
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  </button>
</template>

<script setup>
import { ref, onUnmounted } from 'vue';

const props = defineProps({
  // 要显示和复制的文本，例如 'LEG-001'
  text: {
    type: String,
    required: true,
  },
  copyText: {
    type: String
  },
  // 鼠标悬停提示文字
  title: {
    type: String,
    default: '复制番号',
  },
});

const emit = defineEmits(['copied']);

const isCopied = ref(false);
let timer = null;

async function handleCopy() {
  if (!props.text) return;
  const copyText = props.copyText || props.text;
  try {
    await navigator.clipboard.writeText(copyText);
  } catch {
    // 兼容兜底方案
    const textarea = document.createElement('textarea');
    textarea.value = copyText;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }

  isCopied.value = true;
  emit('copied', copyText);

  clearTimeout(timer);
  timer = setTimeout(() => {
    isCopied.value = false;
  }, 1500);
}

onUnmounted(() => {
  clearTimeout(timer);
});
</script>

<style scoped>
.code-badge {
  display: inline-flex;
  align-items: center;
  justify-content: left;
  border: none;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(4px);
  color: #fff;
  font-size: 13px;
  letter-spacing: 0.02em;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s ease, transform 0.1s ease;
}

.code-badge:hover {
  background: rgba(0, 0, 0, 0.88);
  align-items: center;
  justify-content: left;
}

.code-badge:active {
  transform: scale(0.96);
}

.code-text {
  white-space: nowrap;
}

/* 平时隐藏复制图标（保持和截图一样干净），鼠标移上去或复制成功时展开 */
.copy-icon {
  width: 0;
  opacity: 0;
  margin-left: 0;
  overflow: hidden;
  transition: width 0.15s ease, opacity 0.15s ease, margin-left 0.15s ease;
}

.code-badge:hover .copy-icon {
  width: 11px;
  opacity: 0.9;
  margin-left: 5px;
}

/* 复制成功提示 */
.code-badge.copied {
  background: rgba(22, 163, 74, 0.88);
}

.check-icon {
  margin-left: 5px;
  flex-shrink: 0;
}

.copy-btn-style2{
  background-color: transparent;
  color: #000;
}

.copy-btn-style2:hover{
  color: #000;
  background-color: transparent;
}

.copy-btn-style2.copied{
  background-color: transparent;
  color: rgba(22, 163, 74, 0.88);
}
</style>