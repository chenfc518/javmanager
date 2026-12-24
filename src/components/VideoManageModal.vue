<script setup>
import { computed, ref, watch } from 'vue';
// 👇 请按你项目的实际路径引入 toast（如果已经挂载在全局可忽略这行）
import {toast} from '../utils/toast.js';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  // 可选：打开时默认切到哪个 tab ('add' | 'edit')
  defaultTab: {
    type: String,
    default: 'add',
  },
});

const emit = defineEmits([
  'update:modelValue',
  'close',
  'extract',       // 提取事件：可传出提取到的番号数组，由外部或内部请求后端补全信息
  'search-video',  // 查找事件：修改模式下点击查找触发
  'add-one',       // 添加单个视频
  'add-all',       // 全部添加
  'update-video',  // 确认修改
]);

const visible = computed(() => props.modelValue);

// 当前选项卡：'add' 添加视频 | 'edit' 修改视频
const activeTab = ref(props.defaultTab);

// 顶部输入框
const addCodeInput = ref('');
const editCodeInput = ref('');

const codeInput = computed({
  get: () => (activeTab.value === 'add' ? addCodeInput.value : editCodeInput.value),
  set: (val) => {
    if (activeTab.value === 'add') {
      addCodeInput.value = val;
    } else {
      editCodeInput.value = val;
    }
  },
});

// ================= 添加视频模式状态 =================
const extractedList = ref([]); // 提取后的列表项
const activeIndex = ref(-1);   // 当前选中的左侧列表索引

// 当前正在编辑的“添加模式”表单对象
const currentAddItem = computed(() => {
  if (activeIndex.value >= 0 && activeIndex.value < extractedList.value.length) {
    return extractedList.value[activeIndex.value];
  }
  return null;
});

// ================= 修改视频模式状态 =================
const createEmptyForm = (code = '') => ({
  id: null,
  num: code,
  title: '',
  releasedate: '',
  actor: '',
  subtitle_url: '',
  videolist: '',
  cover: '',
  coverError: false,
  added: false,
});

const editForm = ref(createEmptyForm());

// 统一的表单引用（模板中右侧表单区共用）
const formModel = computed(() => {
  if (activeTab.value === 'add') {
    return currentAddItem.value || createEmptyForm();
  }
  return editForm.value;
});

// 是否有可编辑的数据（添加模式下未提取/未选中时禁用表单提示）
const isFormDisabled = computed(() => {
  return activeTab.value === 'add' && !currentAddItem.value;
});

// 弹窗打开时同步默认 Tab
watch(visible, (isOpen) => {
  if (isOpen) {
    activeTab.value = props.defaultTab || 'add';
  }
});

// 切换 Tab 时清空顶部输入框
function switchTab(tab) {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
}

// 点击“提取”或“查找”
async function handleTopAction() {
  const raw = codeInput.value.trim();
  if (!raw) {
    toast.info('请输入番号！');
    codeInputRef.value?.focus();
    return;
  }

  if (activeTab.value === 'add') {
    // 支持中英文逗号、空格或换行分隔，并自动去重
    const parts = raw
        .split(/[,，\n]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

    const uniqueCodes = Array.from(new Set(parts));
    if (uniqueCodes.length === 0) {
      toast.info('请输入有效的番号！');
      codeInputRef.value?.focus();
      return;
    }

    // 合并进左侧列表（已存在的不重复追加）
    const existingSet = new Set(extractedList.value.map((item) => item.num));
    const newlyAdded = [];
    for (const c of uniqueCodes) {
      if (!existingSet.has(c)) {
        const item = createEmptyForm(c);
        extractedList.value.push(item);
        newlyAdded.push(item);
      }
    }

    // 默认选中第一条（或新增的第一条）
    if (activeIndex.value === -1 && extractedList.value.length > 0) {
      activeIndex.value = 0;
    } else if (newlyAdded.length > 0) {
      const firstNewIdx = extractedList.value.findIndex((i) => i.num === newlyAdded[0].num);
      if (firstNewIdx !== -1) activeIndex.value = firstNewIdx;
    }

    // 触发提取事件
    emit('extract', newlyAdded.map((i) => i.num), extractedList.value);
  } else {
    // 修改视频模式：按单个番号查找
    const targetCode = raw.toUpperCase();
    emit('search-video', targetCode, (foundData) => {
      if (foundData) {
        editForm.value = {
          ...createEmptyForm(targetCode),
          ...foundData,
          coverError: false,
        };
      } else {
        toast.info(`未找到番号 ${targetCode} 的数据！`);
      }
    });
  }
}

// 左侧列表选中某一项
function selectListItem(index) {
  activeIndex.value = index;
}

// 移除左侧列表中的某一项
function removeListItem(index, e) {
  e.stopPropagation();
  extractedList.value.splice(index, 1);
  if (extractedList.value.length === 0) {
    activeIndex.value = -1;
  } else if (activeIndex.value >= extractedList.value.length) {
    activeIndex.value = extractedList.value.length - 1;
  }
}

// 封面加载失败处理
function onCoverError() {
  if (activeTab.value === 'add' && currentAddItem.value) {
    currentAddItem.value.coverError = true;
  } else if (activeTab.value === 'edit') {
    editForm.value.coverError = true;
  }
}

// 底部按钮：全部添加
function handleAddAll() {
  if (extractedList.value.length === 0) {
    toast.info('请先提取番号！');
    return;
  }
  emit('add-all', extractedList.value);
}

// 底部按钮：添加（当前选中项）
function handleAddOne() {
  if (!currentAddItem.value) {
    toast.info('请先在左侧选择一个番号！');
    return;
  }
  if (!currentAddItem.value.num?.trim()) {
    toast.info('番号不能为空！');
    return;
  }
  emit('add-one', currentAddItem.value);
}

// 底部按钮：确认修改
function handleConfirmEdit() {
  if (!editForm.value.num?.trim()) {
    toast.info('请先查找并加载要修改的视频！');
    return;
  }
  emit('update-video', editForm.value);
}

// 关闭弹窗（仅由关闭按钮触发）
function closeModal() {
  emit('update:modelValue', false);
  emit('close');
}
</script>

<template>
  <Transition name="vm-fade">
    <!-- 移除了背景点击关闭事件，只有点击关闭按钮才关闭 -->
    <div v-if="visible" class="vm-backdrop">
      <div class="vm-window" role="dialog" aria-modal="true">
        <!-- 1. 顶部头部：左侧选项卡 + 右侧关闭 -->
        <div class="vm-header">
          <div class="vm-tabs">
            <button
                type="button"
                class="vm-tab-btn"
                :class="{ active: activeTab === 'add' }"
                @click="switchTab('add')"
            >
              添加视频
            </button>
            <button
                type="button"
                class="vm-tab-btn"
                :class="{ active: activeTab === 'edit' }"
                @click="switchTab('edit')"
            >
              修改视频
            </button>
          </div>

          <button type="button" class="vm-close-btn" title="关闭" @click="closeModal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <!-- 2. 输入提取 / 查找栏 -->
        <div class="vm-search-bar">
          <div class="vm-search-row">
            <input
                ref="codeInputRef"
                v-model="codeInput"
                type="text"
                class="vm-input vm-search-input"
                :placeholder="activeTab === 'add' ? '请输入番号，多个番号用,隔开' : '请输入番号'"
                @keydown.enter="handleTopAction"
            />
            <button type="button" class="vm-btn vm-btn-primary vm-action-btn" @click="handleTopAction">
              {{ activeTab === 'add' ? '提取' : '查找' }}
            </button>
          </div>
        </div>

        <!-- 3. 中间主体区域 -->
        <div class="vm-body">
          <!-- 左侧：番号列表区（仅“添加视频”模式显示） -->
          <div v-if="activeTab === 'add'" class="vm-left-list">
            <div class="vm-list-header">
              <span>已提取番号 ({{ extractedList.length }})</span>
            </div>

            <div class="vm-list-scroll">
              <div v-if="extractedList.length === 0" class="vm-list-empty">
                暂无番号<br />请在上方输入后点击提取
              </div>

              <div
                  v-for="(item, idx) in extractedList"
                  :key="item.num"
                  class="vm-list-item"
                  :class="{ active: idx === activeIndex, 'is-added': item.added }"
                  @click="selectListItem(idx)"
              >
                <span class="vm-item-code">{{ item.num }}</span>
                <button
                    type="button"
                    class="vm-item-del"
                    title="移除"
                    @click="(e) => removeListItem(idx, e)"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>

          <!-- 中间：表单信息区 -->
          <div class="vm-form-col" :class="{ 'is-disabled': isFormDisabled }">
            <div class="vm-form-row">
              <label class="vm-form-label">番号：</label>
              <input
                  v-model="formModel.num"
                  type="text"
                  class="vm-input"
                  :disabled="isFormDisabled"
                  placeholder="请输入番号"
              />
            </div>

            <div class="vm-form-row">
              <label class="vm-form-label">标题：</label>
              <input
                  v-model="formModel.title"
                  type="text"
                  class="vm-input"
                  :disabled="isFormDisabled"
                  placeholder="请输入视频标题"
              />
            </div>

            <div class="vm-form-row">
              <label class="vm-form-label">日期：</label>
              <input
                  v-model="formModel.releasedate"
                  type="text"
                  class="vm-input"
                  :disabled="isFormDisabled"
                  placeholder="例如：2024-05-01"
              />
            </div>

            <div class="vm-form-row">
              <label class="vm-form-label">角色：</label>
              <input
                  v-model="formModel.actor"
                  type="text"
                  class="vm-input"
                  :disabled="isFormDisabled"
                  placeholder="多个演员可用逗号隔开"
              />
            </div>

            <div class="vm-form-row">
              <label class="vm-form-label">字幕：</label>
              <input
                  v-model="formModel.subtitle_url"
                  type="text"
                  class="vm-input"
                  :disabled="isFormDisabled"
                  placeholder="请输入字幕路径或标识"
              />
            </div>

            <div class="vm-form-row vm-form-row-top">
              <label class="vm-form-label">下载地址：</label>
              <textarea
                  v-model="formModel.videolist"
                  class="vm-textarea"
                  rows="4"
                  :disabled="isFormDisabled"
                  placeholder="多个下载地址请换行"
              ></textarea>
            </div>
          </div>

          <!-- 右侧：封面预览区 -->
          <div class="vm-cover-col">
            <div class="vm-cover-box">
              <img
                  v-if="formModel.cover && !formModel.coverError"
                  :key="`${activeTab}-${formModel.num}-${formModel.cover}`"
                  :src="formModel.cover"
                  alt="封面"
                  class="vm-cover-img"
                  @error="onCoverError"
              />
              <div v-else class="vm-cover-empty">
                <span>封面</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. 底部操作按钮区 -->
        <div class="vm-footer">
          <template v-if="activeTab === 'add'">
            <button type="button" class="vm-btn vm-btn-primary" @click="handleAddAll">
              全部添加
            </button>
            <button type="button" class="vm-btn vm-btn-accent" @click="handleAddOne">
              添加
            </button>
            <button type="button" class="vm-btn vm-btn-secondary" @click="closeModal">
              关闭
            </button>
          </template>

          <template v-else>
            <button type="button" class="vm-btn vm-btn-primary" @click="handleConfirmEdit">
              确认修改
            </button>
            <button type="button" class="vm-btn vm-btn-secondary" @click="closeModal">
              关闭
            </button>
          </template>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* 遮罩与弹窗外框 */
.vm-backdrop {
  position: fixed;
  top: 30px;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1500;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.vm-window {
  width: min(94vw, 880px);
  max-height: calc(100vh - 70px);
  background: #14161c;
  border: 1px solid #282b36;
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: #e5e7eb;
}

/* 1. 头部 */
.vm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  background: #181a22;
  border-bottom: 1px solid #252834;
  flex-shrink: 0;
}

.vm-tabs {
  padding: 3px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #101217;
  border: 1px solid #262934;
  border-radius: 9999px;
}

.vm-tab-btn {
  height: 28px;
  padding: 0 16px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: #8b909d;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.vm-tab-btn:hover {
  color: #e5e7eb;
}

.vm-tab-btn.active {
  background: rgba(244, 88, 115, 0.16);
  color: #f45873;
}

.vm-close-btn {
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

.vm-close-btn svg {
  width: 15px;
  height: 15px;
}

.vm-close-btn:hover {
  background: rgba(244, 88, 115, 0.16);
  border-color: rgba(244, 88, 115, 0.6);
  color: #f45873;
}

/* 2. 顶部输入提取栏 */
.vm-search-bar {
  padding: 16px 22px;
  border-bottom: 1px solid #1f222c;
  flex-shrink: 0;
}

.vm-search-row {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 640px;
  margin: 0 auto;
}

.vm-search-input {
  flex: 1;
}

.vm-action-btn {
  min-width: 84px;
}

/* 3. 中间三栏主体 */
.vm-body {
  padding: 18px 22px;
  display: flex;
  gap: 20px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

/* 左侧滚动列表 */
.vm-left-list {
  width: 190px;
  flex-shrink: 0;
  background: #101217;
  border: 1px solid #262934;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 320px;
  max-height: 380px;
}

.vm-list-header {
  padding: 9px 12px;
  background: #181a22;
  border-bottom: 1px solid #242733;
  font-size: 12px;
  font-weight: 600;
  color: #9ca3af;
}

.vm-list-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.vm-list-empty {
  margin: auto;
  text-align: center;
  font-size: 12px;
  line-height: 1.6;
  color: #5b606e;
  padding: 20px 10px;
}

.vm-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 7px;
  background: #161820;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.15s ease;
}

.vm-list-item:hover {
  background: #1d202b;
  border-color: #2f3344;
}

.vm-list-item.active {
  background: rgba(244, 88, 115, 0.14);
  border-color: rgba(244, 88, 115, 0.55);
  color: #f45873;
}

.vm-list-item.is-added .vm-item-code::after {
  content: ' ✓';
  color: #34d399;
  font-size: 11px;
}

.vm-item-code {
  font-size: 13px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vm-item-del {
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: #6b7280;
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0;
  transition: all 0.12s ease;
}

.vm-list-item:hover .vm-item-del {
  opacity: 1;
}

.vm-item-del:hover {
  background: rgba(244, 88, 115, 0.2);
  color: #f45873;
}

/* 中间表单区 */
.vm-form-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vm-form-col.is-disabled {
  opacity: 0.55;
}

.vm-form-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.vm-form-row-top {
  align-items: flex-start;
}

.vm-form-row-top .vm-form-label {
  padding-top: 8px;
}

.vm-form-label {
  width: 72px;
  flex-shrink: 0;
  text-align: right;
  font-size: 13px;
  color: #cbd5e1;
}

.vm-input,
.vm-textarea {
  flex: 1;
  min-width: 0;
  padding: 0 12px;
  border-radius: 8px;
  background: #0e0f12;
  border: 1px solid #282b36;
  color: #e5e7eb;
  font-size: 13px;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.15s ease;
}

.vm-input {
  height: 36px;
}

.vm-textarea {
  padding: 9px 12px;
  line-height: 1.5;
  resize: vertical;
  min-height: 88px;
}

.vm-input:focus,
.vm-textarea:focus {
  border-color: #60a5fa;
}

.vm-input::placeholder,
.vm-textarea::placeholder {
  color: #5b606e;
}

/* 右侧封面预览区 */
.vm-cover-col {
  width: 210px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
}

.vm-cover-box {
  width: 100%;
  height: 250px;
  background: #0a0b0e;
  border: 1px solid #262934;
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.vm-cover-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.vm-cover-empty {
  color: #5b606e;
  font-size: 14px;
  letter-spacing: 2px;
}

/* 4. 底部操作区 */
.vm-footer {
  padding: 14px 22px;
  background: #181a22;
  border-top: 1px solid #252834;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-shrink: 0;
}

.vm-btn {
  height: 36px;
  padding: 0 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.vm-btn-primary {
  background: rgba(59, 130, 246, 0.14);
  border: 1px solid rgba(59, 130, 246, 0.55);
  color: #60a5fa;
}
.vm-btn-primary:hover {
  background: rgba(59, 130, 246, 0.25);
  border-color: rgba(59, 130, 246, 0.85);
  color: #93c5fd;
}

.vm-btn-accent {
  background: rgba(244, 88, 115, 0.14);
  border: 1px solid rgba(244, 88, 115, 0.55);
  color: #f45873;
}
.vm-btn-accent:hover {
  background: rgba(244, 88, 115, 0.25);
  border-color: rgba(244, 88, 115, 0.85);
}

.vm-btn-secondary {
  background: #222530;
  border: 1px solid #323646;
  color: #e5e7eb;
}
.vm-btn-secondary:hover {
  background: #2c303f;
  color: #fff;
}

/* 弹窗淡入淡出 */
.vm-fade-enter-active,
.vm-fade-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.vm-fade-enter-from,
.vm-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}
</style>