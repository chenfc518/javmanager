<script setup>
import { computed, ref } from 'vue';
import { parseLink, getLinkType } from '../utils/index.js';
import { extractAVCodes } from '../../common/avCode.js';
import { toast } from '../utils/toast.js';
import LinkCheckModal from './LinkCheckModal.vue';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['update:modelValue', 'submit', 'close']);

const visible = computed(() => props.modelValue);
const rawText = ref('');
const isChecking = ref(false);

const checkModalVisible = ref(false);
const checkItems = ref([]);
const existingCount = ref(0);
const pendingEntries = ref([]);

const lines = computed(() =>
  rawText.value
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
);

const lineCount = computed(() => lines.value.length);

function stripVideoExt(name) {
  if (!name) return '';
  return name.replace(/\.(mp4|mkv|avi|mov|wmv|rmvb|flv|ts|m2ts|mts|m4v|mpg|mpeg|vob|iso)$/i, '').trim();
}

function groupEntriesByCode(entries) {
  const grouped = new Map();
  for (const entry of entries) {
    if (!grouped.has(entry.num)) {
      grouped.set(entry.num, {
        num: entry.num,
        title: entry.title,
        file_size: entry.file_size || 0,
        links: [entry.link],
      });
    } else {
      const existing = grouped.get(entry.num);
      if (!existing.links.includes(entry.link)) {
        existing.links.push(entry.link);
      }
      if (!existing.title && entry.title) {
        existing.title = entry.title;
      }
    }
  }
  return Array.from(grouped.values()).map((item) => ({
    num: item.num,
    title: item.title,
    file_size: item.file_size || 0,
    videolist: item.links.join('\n'),
  }));
}

async function handleSubmit() {
  if (isChecking.value) return;
  if (lines.value.length === 0) {
    toast.info('请输入至少一条 ed2k 或磁力链接！');
    return;
  }

  const parsedEntries = [];
  let invalidCount = 0;

  for (const line of lines.value) {
    const type = getLinkType(line);
    if (!type) {
      invalidCount++;
      continue;
    }

    const parsed = parseLink(line);
    const rawName = parsed?.fileName || '';
    const title = stripVideoExt(rawName);
    const codes = rawName ? extractAVCodes(rawName) : [];
    const code = codes[0] || '未知番号';

    parsedEntries.push({
      link: line,
      num: code,
      title,
      file_size: parsed?.fileSize || 0,
    });
  }

  if (parsedEntries.length === 0) {
    toast.warning('未能识别到有效的 ed2k 或磁力链接，请检查链接格式！');
    return;
  }

  if (invalidCount > 0) {
    toast.info(`已识别 ${parsedEntries.length} 条链接，另有 ${invalidCount} 行未识别`);
  }

  isChecking.value = true;
  try {
    const res = await fetch(window.get_api_url('api/check_links'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        links: parsedEntries.map((e) => e.link),
        codes: parsedEntries.map((e) => e.num),
      }),
    });
    const data = await res.json();

    if (!res.ok || !data?.success) {
      toast.error(data?.error || '检查链接失败！');
      return;
    }

    const results = Array.isArray(data.results) ? data.results : [];
    const existCnt = Number(data.existingCount) || 0;

    if (existCnt === 0) {
      emit('submit', groupEntriesByCode(parsedEntries));
      rawText.value = '';
      closeModal();
      return;
    }

    pendingEntries.value = parsedEntries.map((entry, idx) => ({
      ...entry,
      linkExists: Boolean(results[idx]?.linkExists),
      codeExists: Boolean(results[idx]?.codeExists),
      exists: Boolean(results[idx]?.exists),
    }));
    checkItems.value = pendingEntries.value;
    existingCount.value = existCnt;
    checkModalVisible.value = true;
  } catch (err) {
    toast.error('检查链接失败：' + (err?.message || '网络异常'));
  } finally {
    isChecking.value = false;
  }
}

function handleConfirmIgnoreExisting() {
  const newEntries = pendingEntries.value.filter((item) => !item.exists);
  if (newEntries.length > 0) {
    emit('submit', groupEntriesByCode(newEntries));
  } else {
    toast.info('所有链接均已存在，已全部忽略');
  }
  pendingEntries.value = [];
  checkItems.value = [];
  existingCount.value = 0;
  rawText.value = '';
  closeModal();
}

function handleCancelCheck() {
  // 只关闭查重提示窗，保留添加下载链接窗口及输入内容
  checkModalVisible.value = false;
}

function closeModal() {
  emit('update:modelValue', false);
  emit('close');
}
</script>

<template>
  <Transition name="vm-fade">
    <div v-if="visible" class="vm-backdrop sr-backdrop">
      <div class="vm-window sr-window" role="dialog" aria-modal="true" aria-label="提交资源">
        <div class="vm-header sr-header">
          <h2 class="vm-header-title">提交资源</h2>
          <button type="button" class="vm-close-btn" title="关闭" @click="closeModal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div class="sr-body">
          <p class="sr-subtitle">提交后自动提取链接中的番号与标题并导入列表</p>

          <label class="sr-label">链接</label>
          <textarea
            v-model="rawText"
            class="vm-textarea sr-textarea"
            placeholder="每行一条 ed2k 或磁力链接，自动识别番号"
          ></textarea>

          <div class="sr-count">{{ lineCount }} 行</div>
        </div>

        <div class="vm-footer sr-footer">
          <button
            type="button"
            class="vm-btn vm-btn-primary sr-submit-btn"
            :disabled="isChecking"
            @click="handleSubmit"
          >
            {{ isChecking ? '检查中...' : '提交' }}
          </button>
        </div>
      </div>

      <LinkCheckModal
        v-model="checkModalVisible"
        :items="checkItems"
        :existing-count="existingCount"
        @confirm="handleConfirmIgnoreExisting"
        @cancel="handleCancelCheck"
      />
    </div>
  </Transition>
</template>

<style scoped src="./video-modal.scss"></style>
<style scoped>
.sr-backdrop {
  z-index: 1600;
}

.sr-window {
  width: min(92vw, 720px);
}

.sr-header {
  border-bottom: none;
  background: #14161c;
  padding: 18px 22px 6px;
}

.sr-body {
  padding: 6px 22px 8px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sr-subtitle {
  margin: 0 0 6px;
  font-size: 13px;
  color: #8b909d;
}

.sr-label {
  font-size: 13px;
  font-weight: 600;
  color: #e5e7eb;
}

.sr-textarea {
  width: 100%;
  min-height: 220px;
  padding: 12px 14px;
  border-radius: 10px;
  resize: vertical;
}

.sr-count {
  text-align: right;
  font-size: 12.5px;
  color: #8b909d;
  font-variant-numeric: tabular-nums;
}

.sr-footer {
  background: #14161c;
  border-top: none;
  padding: 8px 22px 20px;
}

.sr-submit-btn {
  border-radius: 9999px;
  padding: 0 24px;
  height: 38px;
}

.sr-submit-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
