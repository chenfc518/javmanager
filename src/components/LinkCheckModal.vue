<script setup>
import { computed } from 'vue';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  items: {
    type: Array,
    default: () => [],
  },
  existingCount: {
    type: Number,
    default: 0,
  },
});

const emit = defineEmits(['update:modelValue', 'confirm', 'cancel']);

const visible = computed(() => props.modelValue);
const newCount = computed(() => Math.max(0, props.items.length - props.existingCount));

function handleCancel() {
  emit('update:modelValue', false);
  emit('cancel');
}

function handleConfirm() {
  emit('update:modelValue', false);
  emit('confirm');
}
</script>

<template>
  <Transition name="vm-fade">
    <div v-if="visible" class="vm-backdrop lc-backdrop">
      <div class="vm-window lc-window" role="dialog" aria-modal="true" aria-label="链接查重结果">
        <div class="vm-header">
          <h2 class="vm-header-title">链接查重提示</h2>
          <button type="button" class="vm-close-btn" title="关闭" @click="handleCancel">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div class="lc-body">
          <div class="lc-summary">
            检测到 <span class="lc-count-exist">{{ existingCount }}</span> 条链接或番号已存在于数据库中
            <span class="lc-summary-sub">
              {{ newCount > 0
                ? `（共 ${items.length} 条，可新增 ${newCount} 条；确认提交将自动忽略已存在的条目）`
                : `（共 ${items.length} 条，所有条目均已存在，暂无可新增链接）`
              }}
            </span>
          </div>

          <div class="lc-list">
            <div
                v-for="(item, idx) in items"
                :key="`${idx}-${item.link}`"
                class="lc-item"
                :class="item.exists ? 'is-exist' : 'is-new'"
            >
              <span class="lc-badge">
                {{
                  item.linkExists && item.codeExists
                    ? '链接/番号已存在'
                    : item.codeExists
                      ? `番号已存在 (${item.num})`
                      : item.linkExists
                        ? '链接已存在'
                        : item.exists
                          ? '已存在'
                          : '不存在'
                }}
              </span>
              <span class="lc-link" :title="item.link">{{ item.link }}</span>
            </div>
          </div>
        </div>

        <div class="vm-footer">
          <button type="button" class="vm-btn vm-btn-secondary" @click="handleCancel">
            {{ newCount > 0 ? '取消' : '关闭' }}
          </button>
          <button
              v-if="newCount > 0"
              type="button"
              class="vm-btn vm-btn-primary"
              @click="handleConfirm"
          >
            确认提交
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped src="./video-modal.scss"></style>
<style scoped>
.lc-backdrop {
  z-index: 1700;
}

.lc-window {
  width: min(92vw, 700px);
}

.lc-body {
  padding: 16px 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  flex: 1;
}

.lc-summary {
  font-size: 13.5px;
  color: #e5e7eb;
  line-height: 1.5;
}

.lc-count-exist {
  color: #f45873;
  font-weight: 700;
}

.lc-summary-sub {
  font-size: 12.5px;
  color: #8b909d;
}

.lc-list {
  max-height: 320px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  background: #0e0f12;
  border: 1px solid #252834;
}

.lc-list::-webkit-scrollbar {
  width: 5px;
}
.lc-list::-webkit-scrollbar-track {
  background: transparent;
}
.lc-list::-webkit-scrollbar-thumb {
  background: #2c2f3a;
  border-radius: 9999px;
}
.lc-list::-webkit-scrollbar-thumb:hover {
  background: #404556;
}

.lc-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  font-size: 12.5px;
  line-height: 1.45;
  word-break: break-all;
}

.lc-item.is-exist {
  background: rgba(244, 88, 115, 0.1);
  border-color: rgba(244, 88, 115, 0.35);
  color: #f87171;
}

.lc-item.is-new {
  background: rgba(16, 185, 129, 0.1);
  border-color: rgba(16, 185, 129, 0.35);
  color: #34d399;
}

.lc-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
}

.lc-item.is-exist .lc-badge {
  background: rgba(244, 88, 115, 0.22);
  color: #fda4af;
}

.lc-item.is-new .lc-badge {
  background: rgba(16, 185, 129, 0.22);
  color: #6ee7b7;
}

.lc-link {
  flex: 1;
  min-width: 0;
}
</style>
