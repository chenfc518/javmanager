<template>
  <Transition name="fade-slide">
    <button
        v-show="visible"
        type="button"
        class="back-to-top-btn"
        title="回到顶部"
        aria-label="回到顶部"
        @click="scrollToTop"
    >
      <svg
          class="icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
      >
        <path d="m18 15-6-6-6 6" />
      </svg>
    </button>
  </Transition>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';

const props = defineProps({
  // 滚动容器的 CSS 选择器（例如 '.media-page'），不传默认监听 window
  target: {
    type: String,
    default: '.media-page',
  },
  // 向下滚动多少像素才显示按钮
  visibilityHeight: {
    type: Number,
    default: 300,
  },
});

const visible = ref(false);
let scrollContainer = null;

function handleScroll() {
  const scrollTop = scrollContainer
      ? scrollContainer.scrollTop
      : window.pageYOffset || document.documentElement.scrollTop;

  visible.value = scrollTop >= props.visibilityHeight;
}

function scrollToTop() {
  if (scrollContainer) {
    scrollContainer.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  } else {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }
}

onMounted(() => {
  if (props.target) {
    scrollContainer = document.querySelector(props.target);
  }

  const listenerTarget = scrollContainer || window;
  listenerTarget.addEventListener('scroll', handleScroll, { passive: true });
});

onUnmounted(() => {
  const listenerTarget = scrollContainer || window;
  listenerTarget?.removeEventListener('scroll', handleScroll);
});
</script>

<style scoped>
.back-to-top-btn {
  position: fixed;
  right: 24px;
  bottom: 60px; /* 避开底部分页条的高度 */
  z-index: 1000;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(22, 24, 31, 0.85);
  backdrop-filter: blur(8px);
  color: #e5e7eb;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  transition: all 0.2s ease;
  user-select: none;
}

.back-to-top-btn:hover {
  background: rgba(35, 38, 48, 0.95);
  border-color: rgba(244, 88, 115, 0.6);
  color: #f45873;
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.6);
}

.back-to-top-btn:active {
  transform: translateY(0) scale(0.95);
}

.icon {
  width: 18px;
  height: 18px;
}

/* 优雅的淡入并轻微向上弹出的动画 */
.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.fade-slide-enter-from,
.fade-slide-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.9);
}
</style>