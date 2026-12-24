<script setup>
import { computed, ref, watch } from 'vue';
import { toast } from '../utils/toast.js';
import { getImageUrl } from '../utils/index.js';
import JavdbAuthField from './JavdbAuthField.vue';
import ImageLightbox from './ImageLightbox.vue';
import MsgBox from './MsgBox.vue';
import bus, { SCAN_FINISHED } from '../utils/eventBus.js';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  initialCode: {
    type: String,
    default: '',
  },
});

const emit = defineEmits([
  'update:modelValue',
  'close',
  'search-video', // 查找事件：点击查找触发
  'update-video', // 确认修改
]);

const visible = computed(() => props.modelValue);
const isDirectEditMode = computed(() => Boolean(props.initialCode?.trim()));

const codeInput = ref('');
const codeInputRef = ref(null);
const shotsScrollRef = ref(null);
const lightboxRef = ref(null);
const noticeboxVisible = ref(false);
const noticeMsg = ref('');
const isUpdating = ref(false);
const isScraping = ref(false);
const coverRetried = ref(false);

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
  serialnumber: '',
  title: '',
  releasedate: '',
  actor: '',
  director: '',
  publisher: '',
  tags: '',
  subtitle_url: '',
  javdb_url: '',
  videolist: '',
  cover: '',
  webfanart: '',
  local_fanart: '',
  coverError: false,
  webextrafanart: '',
  local_extrafanart: '',
});

const editForm = ref(createEmptyForm());

const coverDisplaySrc = computed(() => {
  const webUrl = (editForm.value.cover || editForm.value.webfanart || '').trim();
  const localUrl = (editForm.value.local_fanart || '').trim();
  if (localUrl) {
    if (webUrl) {
      return getImageUrl(webUrl, editForm.value.serialnumber, localUrl) || webUrl;
    }
    return window.get_cache_img_url ? window.get_cache_img_url(localUrl) : localUrl;
  }
  return webUrl;
});

const shotText = computed({
  get: () => String(editForm.value.webextrafanart || '').replace(/\|/g, '\n'),
  set: (val) => {
    editForm.value.local_extrafanart = '';
    editForm.value.webextrafanart = val;
  },
});

const shotItems = computed(() => {
  const webList = String(editForm.value.webextrafanart || '')
    .split(/[\r\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const localList = String(editForm.value.local_extrafanart || '')
    .split(/[\r\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const maxLen = Math.max(webList.length, localList.length);
  const list = [];
  for (let i = 0; i < maxLen; i++) {
    const web = webList[i] || '';
    const local = localList[i] || '';
    const localUrl = local
      ? (window.get_cache_img_url ? window.get_cache_img_url(local) : local)
      : '';
    const src = localUrl || web;
    if (src) {
      list.push({ src, fallbackSrc: web });
    }
  }
  return list;
});

const shotList = computed(() => shotItems.value.map((item) => item.src));

const shotLightboxItems = computed(() =>
  shotItems.value.map((item) => ({ src: item.src }))
);

function handleSearch() {
  const raw = codeInput.value.trim();
  if (!raw) {
    toast.info('请输入番号！');
    codeInputRef.value?.focus();
    return;
  }

  const targetCode = raw.toUpperCase();
  emit('search-video', targetCode, (foundData) => {
    if (foundData) {
      editForm.value = {
        ...createEmptyForm(targetCode),
        ...foundData,
        cover: foundData.cover || foundData.webfanart || '',
        coverError: false,
      };
      coverRetried.value = false;
      targetScrollLeft = 0;
      if (shotsScrollRef.value) {
        shotsScrollRef.value.scrollLeft = 0;
      }
    } else {
      toast.info(`未找到番号 ${targetCode} 的数据！`);
    }
  });
}

async function handleRescrape() {
  if (isScraping.value) return;
  if (!editForm.value.id || !editForm.value.num?.trim()) {
    toast.info('请先查找并加载要修改的视频！');
    codeInputRef.value?.focus();
    return;
  }

  const targetCode = editForm.value.num.trim().toUpperCase();

  isScraping.value = true;
  try {
    const res = await fetch(window.get_api_url('api/scrape_movie'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: targetCode, useDmmCover: true }),
    });
    const json = await res.json();
    const movieData = json?.data;

    if (res.ok && json?.success && movieData) {
      if (!editForm.value.num) {
        editForm.value.num = targetCode;
      }
      if (movieData.title) editForm.value.title = movieData.title;
      if (movieData.releasedate) editForm.value.releasedate = movieData.releasedate;
      if (movieData.actor) editForm.value.actor = movieData.actor;
      if (movieData.subtitle_url) editForm.value.subtitle_url = movieData.subtitle_url;
      if (movieData.webfanart) {
        editForm.value.cover = movieData.webfanart;
        editForm.value.webfanart = movieData.webfanart;
        editForm.value.local_fanart = '';
        editForm.value.coverError = false;
        coverRetried.value = false;
      }
      editForm.value.director = movieData.director || '';
      editForm.value.maker = movieData.maker || '';
      editForm.value.publisher = movieData.publisher || movieData.maker || '';
      editForm.value.series = movieData.series || '';
      editForm.value.rating = movieData.rating || 0;
      editForm.value.tags = movieData.tags || '';
      editForm.value.genre = movieData.genre || '';
      editForm.value.runtime = movieData.runtime || 0;
      editForm.value.webextrafanart = movieData.webextrafanart || '';
      editForm.value.local_extrafanart = '';
      editForm.value.javdb_url = movieData.javdb_url || '';

      targetScrollLeft = 0;
      if (shotsScrollRef.value) {
        shotsScrollRef.value.scrollLeft = 0;
      }
      toast.success('重新抓取成功！');
    } else {
      toast.info(json?.error || `未抓取到番号 ${targetCode} 的数据！`);
    }
  } catch (err) {
    toast.error('抓取失败：' + (err?.message || '请检查后端服务！'));
  } finally {
    isScraping.value = false;
  }
}

function onCoverError(e) {
  const img = e?.target;
  const fallbackUrl = (editForm.value.cover || editForm.value.webfanart || '').trim();
  if (
    !coverRetried.value &&
    img &&
    fallbackUrl &&
    fallbackUrl.startsWith('http') &&
    fallbackUrl !== img.getAttribute('src')
  ) {
    coverRetried.value = true;
    img.src = fallbackUrl;
    return;
  }
  editForm.value.coverError = true;
}

function onCoverInput() {
  editForm.value.local_fanart = '';
  editForm.value.coverError = false;
  coverRetried.value = false;
}

function onShotError(e, shot) {
  const img = e?.target;
  if (!img) return;
  const fallback = shot?.fallbackSrc;
  if (
    fallback &&
    fallback.startsWith('http') &&
    img.dataset.retried !== '1' &&
    img.getAttribute('src') !== fallback
  ) {
    img.dataset.retried = '1';
    img.src = fallback;
    return;
  }
  img.style.display = 'none';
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

function showNotice(msg) {
  noticeMsg.value = msg;
  noticeboxVisible.value = true;
}

function closeMsgBox() {
  noticeboxVisible.value = false;
}

async function handleConfirmEdit() {
  if (isUpdating.value) return;

  if (!editForm.value.id || !editForm.value.num?.trim()) {
    toast.info('请先查找并加载要修改的视频！');
    return;
  }
  if (!editForm.value.title?.trim()) {
    toast.info('请输入标题！');
    return;
  }
  if (!editForm.value.videolist?.trim()) {
    toast.info('请输入下载地址！');
    return;
  }

  isUpdating.value = true;
  try {
    const res = await fetch(window.get_api_url('api/update_movie'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editForm.value),
    });
    const data = await res.json();

    if (!res.ok || !data?.success) {
      showNotice(data?.error || '修改失败！');
      return;
    }

    toast.success('修改成功！');
    bus.emit(SCAN_FINISHED);
    closeModal();
  } catch (err) {
    showNotice('修改失败：' + (err?.message || '请检查后端服务！'));
  } finally {
    isUpdating.value = false;
  }
}

function resetState() {
  codeInput.value = '';
  editForm.value = createEmptyForm();
  noticeboxVisible.value = false;
  noticeMsg.value = '';
  isUpdating.value = false;
  isScraping.value = false;
  coverRetried.value = false;
  targetScrollLeft = 0;
  animating = false;
  if (shotsScrollRef.value) {
    shotsScrollRef.value.scrollLeft = 0;
  }
}

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      const initCode = props.initialCode?.trim().toUpperCase();
      if (initCode) {
        codeInput.value = initCode;
        handleSearch();
      }
    } else {
      resetState();
    }
  },
  { immediate: true }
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
      <div class="vm-window vm-window--edit" role="dialog" aria-modal="true" aria-label="修改视频">
        <!-- 1. 顶部头部 -->
        <div class="vm-header">
          <h2 class="vm-header-title">
            <svg class="vm-title-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
            <span>修改视频</span>
          </h2>

          <button type="button" class="vm-close-btn" title="关闭" @click="closeModal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <!-- 2. 输入查找栏（直接传入番号修改时隐藏） -->
        <div v-if="!isDirectEditMode" class="vm-search-bar">
          <div class="vm-search-row">
            <input
                ref="codeInputRef"
                v-model="codeInput"
                type="text"
                class="vm-input vm-search-input"
                placeholder="请输入番号"
                @focus="handleInputFocus"
                @keydown.enter="handleSearch"
            />
            <button type="button" class="vm-btn vm-btn-primary vm-action-btn" @click="handleSearch">
              查找
            </button>
            <button
                type="button"
                class="vm-btn vm-btn-accent vm-action-btn"
                :disabled="isScraping"
                @click="handleRescrape"
            >
              {{ isScraping ? '抓取中...' : '重新抓取' }}
            </button>
          </div>
        </div>

        <!-- 3. 中间两栏主体 -->
        <div class="vm-body">
          <div class="vm-workspace">
            <!-- 上层：基本信息 + 封面预览 -->
            <div class="vm-top-grid">
              <div class="vm-card">
                <div class="vm-card-head">
                  <span>视频信息</span>
                </div>

                <div class="vm-form-grid">
                  <div class="vm-field">
                    <label class="vm-field-label">番号</label>
                    <input
                        v-model="editForm.num"
                        type="text"
                        class="vm-input"
                        :readonly="Boolean(editForm.id)"
                        placeholder="请输入番号"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field">
                    <label class="vm-field-label">发行日期</label>
                    <input
                        v-model="editForm.releasedate"
                        type="text"
                        class="vm-input"
                        placeholder="例如：2024-05-01"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--full">
                    <label class="vm-field-label">标题</label>
                    <input
                        v-model="editForm.title"
                        type="text"
                        class="vm-input"
                        placeholder="请输入视频标题"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--third">
                    <label class="vm-field-label">角色</label>
                    <input
                        v-model="editForm.actor"
                        type="text"
                        class="vm-input"
                        placeholder="多个演员可用逗号隔开"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--third">
                    <label class="vm-field-label">导演</label>
                    <input
                        v-model="editForm.director"
                        type="text"
                        class="vm-input"
                        placeholder="请输入导演"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--third">
                    <label class="vm-field-label">片商</label>
                    <input
                        v-model="editForm.publisher"
                        type="text"
                        class="vm-input"
                        placeholder="请输入片商"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--full">
                    <label class="vm-field-label">标签</label>
                    <input
                        v-model="editForm.tags"
                        type="text"
                        class="vm-input"
                        placeholder="多个标签可用逗号隔开"
                        @focus="handleInputFocus"
                    />
                  </div>

                  <div class="vm-field vm-field--full vm-field--stretch">
                    <label class="vm-field-label">下载地址(每行一条下载链接)</label>
                    <textarea
                        v-model="editForm.videolist"
                        class="vm-textarea"
                        rows="2"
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

                <div class="vm-cover-box" :class="{ 'is-empty': !coverDisplaySrc || editForm.coverError }">
                  <img
                      v-if="coverDisplaySrc && !editForm.coverError"
                      :key="`edit-${editForm.num}-${coverDisplaySrc}`"
                      :src="coverDisplaySrc"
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
                      v-model="editForm.cover"
                      type="text"
                      class="vm-input"
                      placeholder="请输入封面图地址"
                      @focus="handleInputFocus"
                      @input="onCoverInput"
                  />
                </div>

                <div class="vm-field">
                  <label class="vm-field-label">数据源地址</label>
                  <input
                      v-model="editForm.javdb_url"
                      type="text"
                      class="vm-input"
                      placeholder="请输入数据源地址 (javdb_url)"
                      @focus="handleInputFocus"
                  />
                </div>

                <div class="vm-field">
                  <label class="vm-field-label">字幕</label>
                  <input
                      v-model="editForm.subtitle_url"
                      type="text"
                      class="vm-input"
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
                  <template v-if="shotItems.length > 0">
                    <img
                        v-for="(shot, idx) in shotItems"
                        :key="`edit-shot-${idx}-${shot.src}`"
                        :src="shot.src"
                        alt="截图"
                        class="vm-shot-img"
                        @click="lightboxRef?.open(idx)"
                        @error="onShotError($event, shot)"
                    />
                  </template>
                  <div v-else class="vm-shots-empty">暂无截图</div>
                </div>

                <textarea
                    v-model="shotText"
                    class="vm-textarea vm-shots-textarea"
                    placeholder="请输入截图地址，每条图片地址单独一行"
                    @focus="handleInputFocus"
                ></textarea>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. 底部 JavDB 账号授权 -->
        <div class="vm-auth-bar vm-auth-bar--bottom">
          <JavdbAuthField show-tip />
        </div>

        <!-- 5. 底部操作按钮区 -->
        <div class="vm-footer">
          <button
              v-if="isDirectEditMode"
              type="button"
              class="vm-btn vm-btn-accent"
              :disabled="isScraping"
              @click="handleRescrape"
          >
            {{ isScraping ? '抓取中...' : '重新抓取' }}
          </button>
          <button type="button" class="vm-btn vm-btn-primary" :disabled="isUpdating" @click="handleConfirmEdit">
            {{ isUpdating ? '保存中...' : '确认修改' }}
          </button>
          <button type="button" class="vm-btn vm-btn-secondary" @click="closeModal">
            关闭
          </button>
        </div>
      </div>

      <ImageLightbox
          ref="lightboxRef"
          :items="shotLightboxItems"
          :full-images="shotList"
          :code="editForm.num || ''"
          :title="editForm.title || ''"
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
