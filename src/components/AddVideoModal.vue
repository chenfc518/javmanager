<script setup>
import { computed, ref, watch } from 'vue';
import { toast } from '../utils/toast.js';
import JavdbAuthField from './JavdbAuthField.vue';
import SubmitResourceModal from './SubmitResourceModal.vue';
import ImageLightbox from './ImageLightbox.vue';
import MsgBox from './MsgBox.vue';
import bus, { SCAN_FINISHED } from '../utils/eventBus.js';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits([
  'update:modelValue',
  'close',
  'extract', // 提取事件：传出新增番号数组及全部列表
  'add-one', // 添加单个视频
  'add-all', // 全部添加
]);

const visible = computed(() => props.modelValue);

const submitResourceVisible = ref(false);
const noticeboxVisible = ref(false);
const noticeMsg = ref('');
const isAdding = ref(false);
const extractedList = ref([]);
const activeIndex = ref(-1);
const shotsScrollRef = ref(null);
const lightboxRef = ref(null);

let targetScrollLeft = 0;
let animating = false;
const smoothScroll = () => {
  animating = true;
  const el = shotsScrollRef.value;
  if (!el) {
    animating = false;
    return;
  }
  el.scrollLeft += (targetScrollLeft - el.scrollLeft) * 0.2;
  if (Math.abs(targetScrollLeft - el.scrollLeft) > 0.5) {
    requestAnimationFrame(smoothScroll);
  } else {
    el.scrollLeft = targetScrollLeft;
    animating = false;
  }
};

const handleShotsWheel = (e) => {
  const el = shotsScrollRef.value;
  if (!el || el.scrollWidth <= el.clientWidth) return;
  e.preventDefault();
  targetScrollLeft += e.deltaY;
  targetScrollLeft = Math.max(0, Math.min(targetScrollLeft, el.scrollWidth - el.clientWidth));
  if (!animating) smoothScroll();
};

const createEmptyForm = (code = '') => ({
  id: null,
  num: code,
  title: '',
  releasedate: '',
  actor: '',
  director: '',
  publisher: '',
  tags: '',
  subtitle_url: '',
  javdb_url: '',
  videolist: '',
  file_size: 0,
  cover: '',
  coverError: false,
  webextrafanart: '',
  scraped: false,
  added: false,
});

const currentAddItem = computed(() => {
  if (activeIndex.value >= 0 && activeIndex.value < extractedList.value.length) {
    return extractedList.value[activeIndex.value];
  }
  return null;
});

const formModel = computed(() => currentAddItem.value || createEmptyForm());
const isFormDisabled = computed(() => !currentAddItem.value);

const shotText = computed({
  get: () => String(formModel.value.webextrafanart || '').replace(/\|/g, '\n'),
  set: (val) => {
    if (currentAddItem.value) {
      currentAddItem.value.webextrafanart = val;
    }
  },
});

const shotList = computed(() =>
  String(formModel.value.webextrafanart || '')
    .split(/[\r\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean)
);

const shotLightboxItems = computed(() =>
  shotList.value.map((src) => ({ src }))
);

function openSubmitResource() {
  submitResourceVisible.value = true;
}

function handleResourcesSubmit(items) {
  if (!Array.isArray(items) || items.length === 0) return;

  const newlyAdded = [];
  let firstTargetCode = '';

  for (const res of items) {
    const code = (res.num || '').trim().toUpperCase();
    if (!code) continue;
    if (!firstTargetCode) firstTargetCode = code;

    const existing = extractedList.value.find((i) => i.num === code);
    if (existing) {
      if (!existing.title && res.title) {
        existing.title = res.title;
      }
      if (!existing.file_size && res.file_size) {
        existing.file_size = res.file_size;
      }
      const oldLinks = existing.videolist
        ? existing.videolist.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
        : [];
      const newLinks = res.videolist
        ? res.videolist.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
        : [];
      existing.videolist = Array.from(new Set([...oldLinks, ...newLinks])).join('\n');
    } else {
      const item = {
        ...createEmptyForm(code),
        title: res.title || '',
        file_size: res.file_size || 0,
        videolist: res.videolist || '',
      };
      extractedList.value.push(item);
      newlyAdded.push(item);
    }
  }

  if (firstTargetCode) {
    const targetIdx = extractedList.value.findIndex((i) => i.num === firstTargetCode);
    if (targetIdx !== -1) activeIndex.value = targetIdx;
  } else if (activeIndex.value === -1 && extractedList.value.length > 0) {
    activeIndex.value = 0;
  }

  const extractCodes = newlyAdded
    .map((i) => i.num)
    .filter((code) => code && code !== '未知番号');

  if (extractCodes.length > 0) {
    emit('extract', extractCodes, extractedList.value);
  }
}

function selectListItem(index) {
  activeIndex.value = index;
  targetScrollLeft = 0;
  if (shotsScrollRef.value) {
    shotsScrollRef.value.scrollLeft = 0;
  }
}

function removeListItem(index, e) {
  e.stopPropagation();
  extractedList.value.splice(index, 1);
  if (extractedList.value.length === 0) {
    activeIndex.value = -1;
  } else if (activeIndex.value >= extractedList.value.length) {
    activeIndex.value = extractedList.value.length - 1;
  }
}

function onCoverError() {
  if (currentAddItem.value) {
    currentAddItem.value.coverError = true;
  }
}

function onCoverInput() {
  if (currentAddItem.value) {
    currentAddItem.value.coverError = false;
  }
}

function handleInputFocus(e) {
  const el = e?.target;
  if (!el || typeof el.select !== 'function') return;
  el.select();
  el.addEventListener('mouseup', (mu) => {
    if (el.selectionStart === el.selectionEnd) return;
    mu.preventDefault();
  }, { once: true });
}

async function handleAddAll() {
  if (isAdding.value) return;
  if (extractedList.value.length === 0) {
    toast.info('请先添加下载链接提取番号！');
    return;
  }

  const isItemValid = (item) =>
    !item.scraping &&
    Boolean(item.num?.trim()) &&
    Boolean(item.title?.trim()) &&
    Boolean(item.videolist?.trim());

  const validItems = extractedList.value.filter(isItemValid);

  if (validItems.length === 0) {
    const first = extractedList.value[0];
    if (first.scraping) {
      toast.info('数据正在抓取，请稍候...');
    } else if (!first.num?.trim()) {
      toast.info('请输入番号！');
    } else if (!first.title?.trim()) {
      toast.info('请输入标题！');
    } else if (!first.videolist?.trim()) {
      toast.info('请输入下载地址！');
    }
    return;
  }

  isAdding.value = true;
  const succeededSet = new Set();
  const failErrors = [];

  try {
    for (const item of validItems) {
      try {
        const res = await fetch(window.get_api_url('api/add_movie'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        const data = await res.json();
        if (res.ok && data?.success) {
          succeededSet.add(item);
        } else {
          failErrors.push(`${item.num}: ${data?.error || '添加失败'}`);
        }
      } catch (err) {
        failErrors.push(`${item.num}: ${err?.message || '网络异常'}`);
      }
    }

    if (succeededSet.size > 0) {
      extractedList.value = extractedList.value.filter((item) => !succeededSet.has(item));
      if (extractedList.value.length === 0) {
        activeIndex.value = -1;
      } else if (activeIndex.value >= extractedList.value.length || activeIndex.value < 0) {
        activeIndex.value = extractedList.value.length - 1;
      }

      toast.success(succeededSet.size === 1 ? '添加成功！' : `成功添加 ${succeededSet.size} 条视频！`);
      bus.emit(SCAN_FINISHED, { resetPage: true });
    } else {
      showNotice(failErrors[0] || '添加失败！');
    }
  } finally {
    isAdding.value = false;
  }
}

function showNotice(msg) {
  noticeMsg.value = msg;
  noticeboxVisible.value = true;
}

function closeMsgBox() {
  noticeboxVisible.value = false;
}

async function handleAddOne() {
  if (isAdding.value) return;

  const item = currentAddItem.value;
  if (!item) {
    toast.info('请先在左侧选择一个番号！');
    return;
  }
  if (item.scraping) {
    toast.info('数据正在抓取，请稍候...');
    return;
  }
  if (!item.num?.trim()) {
    toast.info('请输入番号！');
    return;
  }
  if (!item.title?.trim()) {
    toast.info('请输入标题！');
    return;
  }
  if (!item.videolist?.trim()) {
    toast.info('请输入下载地址！');
    return;
  }

  isAdding.value = true;
  try {
    const res = await fetch(window.get_api_url('api/add_movie'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const data = await res.json();

    if (!res.ok || !data?.success) {
      showNotice(data?.error || '添加失败！');
      return;
    }

    toast.success('添加成功！');
    const removeIdx = activeIndex.value;
    if (removeIdx >= 0 && removeIdx < extractedList.value.length) {
      extractedList.value.splice(removeIdx, 1);
      if (extractedList.value.length === 0) {
        activeIndex.value = -1;
      } else if (activeIndex.value >= extractedList.value.length) {
        activeIndex.value = extractedList.value.length - 1;
      }
    }
    bus.emit(SCAN_FINISHED, { resetPage: true });
  } catch (err) {
    showNotice('添加失败：' + (err?.message || '请检查后端服务！'));
  } finally {
    isAdding.value = false;
  }
}

function resetState() {
  extractedList.value = [];
  activeIndex.value = -1;
  submitResourceVisible.value = false;
  noticeboxVisible.value = false;
  noticeMsg.value = '';
  isAdding.value = false;
  targetScrollLeft = 0;
  animating = false;
  if (shotsScrollRef.value) {
    shotsScrollRef.value.scrollLeft = 0;
  }
}

watch(
  () => props.modelValue,
  (val) => {
    if (!val) {
      resetState();
    }
  }
);

function closeModal() {
  resetState();
  emit('update:modelValue', false);
  emit('close');
}
</script>

<template>
  <Transition name="vm-fade">
    <div v-if="visible" class="vm-backdrop">
      <div class="vm-window" role="dialog" aria-modal="true" aria-label="添加视频">
        <!-- 1. 顶部头部 -->
        <div class="vm-header">
          <h2 class="vm-header-title">
            <svg class="vm-title-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
            <span>添加视频</span>
          </h2>

          <button type="button" class="vm-close-btn" title="关闭" @click="closeModal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <!-- 2. 中间三栏主体 -->
        <div class="vm-body">
          <!-- 左侧：番号列表区 -->
          <div class="vm-left-list">
            <div class="vm-list-header">
              <span>已提取番号 ({{ extractedList.length }})</span>
            </div>

            <div class="vm-list-toolbar">
              <button
                  type="button"
                  class="vm-list-add-btn"
                  title="添加下载链接"
                  @click="openSubmitResource"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 5v14" />
                  <path d="M5 12h14" />
                </svg>
                <span>添加链接</span>
              </button>
            </div>

            <div class="vm-list-scroll">
              <div v-if="extractedList.length === 0" class="vm-list-empty">
                暂无番号<br />请点击 + 添加链接
              </div>

              <div
                  v-for="(item, idx) in extractedList"
                  :key="item.num"
                  class="vm-list-item"
                  :class="{ active: idx === activeIndex, 'is-added': item.added }"
                  @click="selectListItem(idx)"
              >
                <span class="vm-item-code" :title="item.num">{{ item.num }}</span>
                <span v-if="item.scraping" class="vm-item-scraping" title="正在抓取数据...">
                  <span class="vm-scraping-spin"></span>
                  <span>抓取中</span>
                </span>
                <button
                    v-else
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

          <!-- 右侧主工作区 -->
          <div class="vm-workspace" :class="{ 'is-disabled': isFormDisabled }">
            <!-- 上层：基本信息 + 封面预览 -->
            <div class="vm-top-grid">
              <div class="vm-card">
                <div class="vm-card-head">
                  <span>视频信息</span>
                  <span v-if="formModel.scraped" class="vm-card-badge">已自动抓取（番号只读）</span>
                </div>

                <div class="vm-form-grid">
                  <div class="vm-field">
                    <label class="vm-field-label">番号</label>
                    <input
                        v-model="formModel.num"
                        type="text"
                        class="vm-input"
                        :disabled="isFormDisabled"
                        :readonly="formModel.scraped"
                        placeholder="请输入番号"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field">
                    <label class="vm-field-label">发行日期</label>
                    <input
                        v-model="formModel.releasedate"
                        type="text"
                        class="vm-input"
                        :disabled="isFormDisabled"
                        placeholder="例如：2024-05-01"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--full">
                    <label class="vm-field-label">标题</label>
                    <input
                        v-model="formModel.title"
                        type="text"
                        class="vm-input"
                        :disabled="isFormDisabled"
                        placeholder="请输入视频标题"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--third">
                    <label class="vm-field-label">角色</label>
                    <input
                        v-model="formModel.actor"
                        type="text"
                        class="vm-input"
                        :disabled="isFormDisabled"
                        placeholder="多个演员可用逗号隔开"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--third">
                    <label class="vm-field-label">导演</label>
                    <input
                        v-model="formModel.director"
                        type="text"
                        class="vm-input"
                        :disabled="isFormDisabled"
                        placeholder="请输入导演"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--third">
                    <label class="vm-field-label">片商</label>
                    <input
                        v-model="formModel.publisher"
                        type="text"
                        class="vm-input"
                        :disabled="isFormDisabled"
                        placeholder="请输入片商"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--full">
                    <label class="vm-field-label">标签</label>
                    <input
                        v-model="formModel.tags"
                        type="text"
                        class="vm-input"
                        :disabled="isFormDisabled"
                        placeholder="多个标签可用逗号隔开"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--full vm-field--stretch">
                    <label class="vm-field-label">下载地址(每行一条下载链接)</label>
                    <textarea
                        v-model="formModel.videolist"
                        class="vm-textarea"
                        rows="2"
                        :disabled="isFormDisabled"
                        placeholder="多个下载地址请换行"
                        @focus="handleInputFocus"
                    ></textarea>
                  </div>
                </div>
              </div>

              <div class="vm-card vm-cover-card">
                <div class="vm-card-head">
                  <span>封面预览</span>
                </div>

                <div class="vm-cover-box" :class="{ 'is-empty': !formModel.cover || formModel.coverError }">
                  <img
                      v-if="formModel.cover && !formModel.coverError"
                      :key="`add-${formModel.num}-${formModel.cover}`"
                      :src="formModel.cover"
                      alt="封面"
                      class="vm-cover-img"
                      @error="onCoverError"
                  />
                  <div v-else class="vm-cover-empty">
                    <span>暂无封面图</span>
                  </div>
                </div>

                <div class="vm-field">
                  <label class="vm-field-label">封面图地址</label>
                  <input
                      v-model="formModel.cover"
                      type="text"
                      class="vm-input"
                      :disabled="isFormDisabled"
                      placeholder="请输入封面图地址"
                      @focus="handleInputFocus"
                      @input="onCoverInput"
                  />
                </div>

                <div class="vm-field">
                  <label class="vm-field-label">数据源地址</label>
                  <input
                      v-model="formModel.javdb_url"
                      type="text"
                      class="vm-input"
                      :disabled="isFormDisabled"
                      placeholder="请输入数据源地址 (javdb_url)"
                      @focus="handleInputFocus"
                  />
                </div>

                <div class="vm-field">
                  <label class="vm-field-label">字幕</label>
                  <input
                      v-model="formModel.subtitle_url"
                      type="text"
                      class="vm-input"
                      :disabled="isFormDisabled"
                      placeholder="请输入字幕路径或标识"
                      @focus="handleInputFocus"
                  />
                </div>
              </div>
            </div>

            <!-- 下层通栏：剧照截图预览 + 地址列表 -->
            <div class="vm-card">
              <div class="vm-card-head">
                <span>剧照截图(每行一条截图地址)</span>
                <span class="vm-card-badge">共 {{ shotList.length }} 张</span>
              </div>

              <div class="vm-shots-stack">
                <div
                    ref="shotsScrollRef"
                    v-wheel-listener="handleShotsWheel"
                    class="vm-shots-box"
                >
                  <template v-if="shotList.length > 0">
                    <img
                        v-for="(shotUrl, idx) in shotList"
                        :key="`add-shot-${idx}-${shotUrl}`"
                        :src="shotUrl"
                        alt="截图"
                        class="vm-shot-img"
                        @click="lightboxRef?.open(idx)"
                        @error="(e) => { e.target.style.display = 'none'; }"
                    />
                  </template>
                  <div v-else class="vm-shots-empty">暂无截图</div>
                </div>

                <textarea
                    v-model="shotText"
                    class="vm-textarea vm-shots-textarea"
                    :disabled="isFormDisabled"
                    placeholder="请输入截图地址，每条图片地址单独一行"
                    @focus="handleInputFocus"
                ></textarea>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. 底部 JavDB 账号授权 -->
        <div class="vm-auth-bar vm-auth-bar--bottom">
          <JavdbAuthField show-tip />
        </div>

        <!-- 4. 底部操作按钮区 -->
        <div class="vm-footer">
          <button type="button" class="vm-btn vm-btn-primary" :disabled="isAdding" @click="handleAddAll">
            {{ isAdding ? '添加中...' : '全部添加' }}
          </button>
          <button type="button" class="vm-btn vm-btn-accent" :disabled="isAdding" @click="handleAddOne">
            {{ isAdding ? '添加中...' : '添加' }}
          </button>
          <button type="button" class="vm-btn vm-btn-secondary" @click="closeModal">
            关闭
          </button>
        </div>
      </div>

      <SubmitResourceModal
          v-model="submitResourceVisible"
          @submit="handleResourcesSubmit"
      />

      <ImageLightbox
          ref="lightboxRef"
          :items="shotLightboxItems"
          :full-images="shotList"
          :code="formModel.num || ''"
          :title="formModel.title || ''"
          :top-offset="30"
      />

      <MsgBox
          :visible="noticeboxVisible"
          :options="{ title: '提示', msg: noticeMsg, type: 2, onClick: closeMsgBox }"
      />
    </div>
  </Transition>
</template>

<style scoped src="./video-modal.scss"></style>
