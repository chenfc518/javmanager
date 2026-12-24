<template>
  <Teleport to="body">
    <Transition name="fm-fade">
      <div v-if="visible" class="fm-backdrop" @click.self="close">
        <div class="fm-window" role="dialog" aria-modal="true" aria-label="筛选">
          <!-- 1. 顶部标题与关闭 -->
          <div class="fm-header">
            <div class="fm-title-wrap">
              <svg class="fm-title-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              <h2 class="fm-title">筛选</h2>
            </div>

            <button type="button" class="fm-close-btn" title="关闭 (Esc)" @click="close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- 2. 三大分段主 Tab：分类 / 片商 / 资源 -->
          <div class="fm-tabs-wrap">
            <div class="fm-main-tabs">
              <button
                  type="button"
                  class="fm-main-tab"
                  :class="{ active: activeTab === 'tags' }"
                  @click="activeTab = 'tags'"
              >
                <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
                  <path d="M7 7h.01" />
                </svg>
                <span>分类</span>
                <span v-if="selectedTags.size > 0" class="tab-badge">{{ selectedTags.size }}</span>
              </button>

              <button
                  type="button"
                  class="fm-main-tab"
                  :class="{ active: activeTab === 'publisher' }"
                  @click="activeTab = 'publisher'"
              >
                <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polygon points="12 2 2 7 12 12 22 7 12 2" />
                  <polyline points="2 17 12 22 22 17" />
                  <polyline points="2 12 12 17 22 12" />
                </svg>
                <span>片商</span>
                <span v-if="selectedPublisher" class="tab-badge">1</span>
              </button>

              <button
                  type="button"
                  class="fm-main-tab"
                  :class="{ active: activeTab === 'resources' }"
                  @click="activeTab = 'resources'"
              >
                <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
                  <path d="M12 12v9" />
                  <path d="m8 17 4 4 4-4" />
                </svg>
                <span>资源</span>
                <span v-if="selectedResource" class="tab-badge">1</span>
              </button>
            </div>
          </div>

          <!-- 3. 主体内容区 -->
          <div class="fm-body">
            <!-- ========== Tab 1: 分类 ========== -->
            <div v-show="activeTab === 'tags'" class="fm-tab-panel">
              <!-- 搜索框 -->
              <div class="fm-search-box">
                <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                    v-model="tagQuery"
                    type="text"
                    class="fm-search-input"
                    placeholder="搜分类..."
                />
                <button v-if="tagQuery" type="button" class="search-clear" @click="tagQuery = ''">✕</button>
              </div>

              <!-- 分类大组快速筛选条 -->
              <div class="group-pills-bar">
                <button
                    type="button"
                    class="group-pill"
                    :class="{ active: activeGroupKey === 'all' }"
                    @click="activeGroupKey = 'all'"
                >
                  全部
                </button>
                <button
                    v-for="group in tagGroups"
                    :key="group.key"
                    type="button"
                    class="group-pill"
                    :class="{ active: activeGroupKey === group.key }"
                    @click="activeGroupKey = group.key"
                >
                  <span>{{ group.label }}</span>
                  <span v-if="getGroupSelectedCount(group) > 0" class="group-pill-dot">
                    {{ getGroupSelectedCount(group) }}
                  </span>
                </button>
              </div>

              <!-- 分类分组卡片列表 -->
              <div class="fm-scroll-list">
                <div
                    v-for="group in visibleTagGroups"
                    :key="group.key"
                    class="tag-group-card"
                >
                  <div class="tag-group-header" @click="toggleGroupCollapse(group.key)">
                    <div class="group-title-left">
                      <span class="group-name">{{ group.label }}</span>
                      <span v-if="getGroupSelectedCount(group) > 0" class="group-selected-tag">
                        已选 {{ getGroupSelectedCount(group) }}
                      </span>
                    </div>
                    <div class="group-title-right">
                      <span class="group-total">{{ group.items.length }}</span>
                      <svg
                          class="chevron-icon"
                          :class="{ collapsed: collapsedGroups.has(group.key) }"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </div>
                  </div>

                  <div v-show="!collapsedGroups.has(group.key)" class="tag-chips-wrap">
                    <button
                        v-for="tag in group.items"
                        :key="tag.id"
                        type="button"
                        class="tag-chip"
                        :class="{ selected: selectedTags.has(tag.id) }"
                        @click="toggleTag(tag.id)"
                    >
                      <svg v-if="selectedTags.has(tag.id)" class="chip-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      <span>{{ tag.name }}</span>
                      <span class="chip-count">{{ tag.count }}</span>
                    </button>
                  </div>
                </div>

                <div v-if="visibleTagGroups.length === 0" class="fm-empty-tip">
                  没有匹配的分类标签
                </div>
              </div>
            </div>

            <!-- ========== Tab 2: 片商 ========== -->
            <div v-show="activeTab === 'publisher'" class="fm-tab-panel">
              <!-- 搜索片商 -->
              <div class="fm-search-box">
                <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                    v-model="publisherQuery"
                    type="text"
                    class="fm-search-input"
                    placeholder="搜片商..."
                />
                <button v-if="publisherQuery" type="button" class="search-clear" @click="publisherQuery = ''">✕</button>
              </div>

              <!-- 片商列表 -->
              <div class="fm-scroll-list">
                <!-- 不限片商 -->
                <button
                    type="button"
                    class="pub-all-btn"
                    :class="{ selected: !selectedPublisher }"
                    @click="selectPublisher('')"
                >
                  <span>不限片商</span>
                  <svg v-if="!selectedPublisher" class="pub-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </button>

                <!-- 两列网格排列片商 -->
                <div class="pub-grid">
                  <button
                      v-for="pub in filteredPublishers"
                      :key="pub.name"
                      type="button"
                      class="pub-item"
                      :class="{ selected: selectedPublisher === pub.name }"
                      @click="selectPublisher(pub.name)"
                  >
                    <span class="pub-name" :title="pub.name">{{ pub.name }}</span>
                    <span class="pub-count">{{ pub.count }}</span>
                  </button>
                </div>

                <div v-if="filteredPublishers.length === 0" class="fm-empty-tip">
                  没有匹配的片商
                </div>
              </div>
            </div>

            <!-- ========== Tab 3: 资源 ========== -->
            <div v-show="activeTab === 'resources'" class="fm-tab-panel">
              <div class="res-grid">
                <button
                    v-for="res in resourceOptions"
                    :key="res.key"
                    type="button"
                    class="res-card"
                    :class="[`theme-${res.theme}`, { selected: selectedResource === res.key }]"
                    @click="toggleResource(res.key)"
                >
                  <div class="res-card-top">
                    <span class="res-icon-badge">
                      <!-- ed2k -->
                      <svg v-if="res.key === 'ed2k'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                      </svg>
                      <!-- 磁力 -->
                      <svg v-else-if="res.key === 'magnet'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" />
                      </svg>
                      <!-- 字幕 -->
                      <svg v-else-if="res.key === 'subtitle'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect width="18" height="14" x="3" y="5" rx="2" />
                        <path d="M7 15h4M15 15h2M7 11h2M13 11h4" />
                      </svg>
                      <!-- 已下载 -->
                      <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                      </svg>
                    </span>

                    <span class="res-count-pill">{{ res.count }}</span>
                  </div>

                  <div class="res-card-bottom">
                    <div class="res-title-row">
                      <span class="res-label">{{ res.label }}</span>
                      <svg v-if="selectedResource === res.key" class="res-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                    <span class="res-desc">{{ res.desc }}</span>
                  </div>
                </button>
              </div>
            </div>
          </div>

          <!-- 4. 底部操作栏 -->
          <div class="fm-footer">
            <button
                type="button"
                class="fm-btn-clear"
                :disabled="totalSelectedCount === 0"
                @click="clearAll"
            >
              清除筛选
            </button>

            <button type="button" class="fm-btn-apply" @click="applyFilters">
              显示 {{ matchedCount }} 部
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';

const props = defineProps({
  // 分类分组数据
  tagGroups: {
    type: Array,
    default: () => [
      {
        key: 'theme',
        label: '主题',
        items: [
          { id: 'c1=103', name: '白天出轨', count: 3 },
          { id: 'c1=107', name: '出轨', count: 3 },
        ],
      },
      {
        key: 'role',
        label: '角色',
        items: [{ id: 'role_wife', name: '已婚妇女', count: 1 }],
      },
      {
        key: 'body',
        label: '体型',
        items: [
          { id: 'body_busty', name: '巨乳', count: 1 },
          { id: 'body_shaved', name: '无毛', count: 1 },
          { id: 'body_slim', name: '苗条', count: 1 },

        ],
      },
      {
        key: 'action',
        label: '行为',
        items: [
          { id: 'act_bj', name: '潮吹', count: 3 },
          { id: 'act_fac', name: '颜射', count: 2 },
          { id: 'act_dt', name: '深喉', count: 1 },
          { id: 'act_cp', name: '中出', count: 1 },
          { id: 'act_mast', name: '自慰', count: 1 },
        ],
      },
      {
        key: 'play',
        label: '玩法',
        items: [{ id: 'play_toy', name: '按摩棒', count: 1 }],
      },
    ],
  },
  // 片商列表
  publishers: {
    type: Array,
    default: () => [
      { name: 'PRESTIGE,プレステージ', count: 1 },
      { name: 'S1 NO.1 STYLE', count: 1 },
      { name: 'クリスタル映像', count: 1 },
    ],
  },
  // 资源统计数
  resourceStats: {
    type: Object,
    default: () => ({
      ed2k: 2,
      magnet: 2,
      subtitle: 2,
      downloaded: 0,
    }),
  },
  // 实时匹配数量（外部根据 @change 查 SQLite 后传进来）
  matchedCount: {
    type: Number,
    default: 3,
  },
});

const emit = defineEmits(['change', 'apply', 'reset']);

const visible = ref(false);
const activeTab = ref('tags'); // 'tags' | 'publisher' | 'resources'

// 分类状态
const tagQuery = ref('');
const activeGroupKey = ref('all');
const collapsedGroups = reactive(new Set());
const selectedTags = reactive(new Set());

// 片商状态
const publisherQuery = ref('');
const selectedPublisher = ref('');

// 资源状态
const selectedResource = ref('');

const resourceOptions = computed(() => [
  { key: 'ed2k', label: 'ed2k', desc: '含高速电驴下载源', count: props.resourceStats.ed2k ?? 0, theme: 'blue' },
  { key: 'magnet', label: '磁力', desc: '含 BT Magnet 磁力源', count: props.resourceStats.magnet ?? 0, theme: 'rose' },
  { key: 'subtitle', label: '字幕', desc: '带有外挂/中文字幕', count: props.resourceStats.subtitle ?? 0, theme: 'amber' },
  { key: 'downloaded', label: '已下载', desc: '已加入本地下载队列', count: props.resourceStats.downloaded ?? 0, theme: 'green' },
]);

const totalSelectedCount = computed(
    () => selectedTags.size + (selectedPublisher.value ? 1 : 0) + (selectedResource.value ? 1 : 0)
);

// 过滤后的分组与分类
const visibleTagGroups = computed(() => {
  const q = tagQuery.value.trim().toLowerCase();
  return props.tagGroups
      .filter((g) => activeGroupKey.value === 'all' || g.key === activeGroupKey.value)
      .map((g) => {
        if (!q) return g;
        return {
          ...g,
          items: g.items.filter((t) => t.name.toLowerCase().includes(q)),
        };
      })
      .filter((g) => g.items.length > 0);
});

const filteredPublishers = computed(() => {
  const q = publisherQuery.value.trim().toLowerCase();
  if (!q) return props.publishers;
  return props.publishers.filter((p) => p.name.toLowerCase().includes(q));
});

function getGroupSelectedCount(group) {
  let count = 0;
  for (const item of group.items) {
    if (selectedTags.has(item.id)) count++;
  }
  return count;
}

function toggleGroupCollapse(key) {
  if (collapsedGroups.has(key)) collapsedGroups.delete(key);
  else collapsedGroups.add(key);
}

function getPayload() {
  return {
    tags: Array.from(selectedTags),
    publisher: selectedPublisher.value,
    // 依然包装成数组抛出，App.vue 和后端都不用改接口格式
    resources: selectedResource.value ? [selectedResource.value] : [],
  };
}

function toggleTag(id) {
  if (selectedTags.has(id)) selectedTags.delete(id);
  else selectedTags.add(id);
  emit('change', getPayload());
}

function selectPublisher(name) {
  selectedPublisher.value = selectedPublisher.value === name ? '' : name;
  emit('change', getPayload());
}

// 单选切换：点同一个就取消选中，点另一个就互斥切换
function toggleResource(key) {
  selectedResource.value = selectedResource.value === key ? '' : key;
  emit('change', getPayload());
}

function clearAll() {
  selectedTags.clear();
  selectedPublisher.value = '';
  selectedResource.value = '';
  tagQuery.value = '';
  publisherQuery.value = '';
  emit('change', getPayload());
  emit('reset');
}

function applyFilters() {
  emit('apply', getPayload());
  close();
}

function open(initialTab) {
  // 1. 清空所有已选状态
  selectedTags.clear();
  selectedPublisher.value = '';
  selectedResource.value = '';

  // 2. 清空搜索关键词
  tagQuery.value = '';
  publisherQuery.value = '';

  // 3. 通知父组件筛选已清空，重置外部的已选列表
  emit('change', getPayload());
  emit('reset');

  // 4. 保持你刚才要的：记住上次看的 Tab（未指定时保持当前的 activeTab）
  if (initialTab) {
    activeTab.value = initialTab;
  }

  visible.value = true;
}

function close() {
  visible.value = false;
}

function onKeydown(e) {
  if (visible.value && e.key === 'Escape') close();
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));

// 允许外部（如点击列表上的筛选胶囊 ×）直接同步修改弹窗内部的勾选状态，且不重复触发 change
function syncFilters({ tags = [], publisher = '', resources = [] } = {}) {
  selectedTags.clear();
  tags.forEach((t) => selectedTags.add(t));
  selectedPublisher.value = publisher || '';
  selectedResource.value = Array.isArray(resources) ? (resources[0] || '') : (resources || '');
}

defineExpose({ open, close, clearAll, syncFilters });
</script>

<style scoped>
.fm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2500;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.fm-window {
  width: min(94vw, 680px);
  height: min(84vh, 720px);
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
.fm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 15px 20px 12px;
  flex-shrink: 0;
}

.fm-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fm-title-icon {
  width: 16px;
  height: 16px;
  color: #f45873;
}

.fm-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f3f4f6;
}

.fm-close-btn {
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid #2a2d3a;
  border-radius: 8px;
  background: #1c1f28;
  color: #9ca3af;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}
.fm-close-btn svg {
  width: 15px;
  height: 15px;
}
.fm-close-btn:hover {
  background: rgba(244, 88, 115, 0.14);
  border-color: rgba(244, 88, 115, 0.55);
  color: #f45873;
}

/* 2. 三大分段主 Tab */
.fm-tabs-wrap {
  padding: 0 20px 14px;
  flex-shrink: 0;
}

.fm-main-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 4px;
  background: #0e0f13;
  border: 1px solid #242732;
  border-radius: 9999px;
  gap: 4px;
}

.fm-main-tab {
  height: 36px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: #8b909d;
  font-size: 13.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.fm-main-tab:hover {
  color: #e5e7eb;
}

.fm-main-tab.active {
  background: #222633;
  color: #f3f4f6;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.tab-icon {
  width: 15px;
  height: 15px;
}

.tab-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9999px;
  background: rgba(244, 88, 115, 0.22);
  color: #f45873;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* 3. 内容滚动区 */
.fm-body {
  flex: 1;
  min-height: 0;
  padding: 0 20px;
  display: flex;
  flex-direction: column;
}

.fm-tab-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* 搜索框 */
.fm-search-box {
  height: 38px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  background: #0e0f13;
  border: 1px solid #262934;
  border-radius: 10px;
  flex-shrink: 0;
  transition: border-color 0.15s ease;
}

.fm-search-box:focus-within {
  border-color: rgba(96, 165, 250, 0.6);
}

.search-icon {
  width: 15px;
  height: 15px;
  color: #6b7280;
  flex-shrink: 0;
}

.fm-search-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  outline: none;
  color: #f3f4f6;
  font-size: 13px;
}
.fm-search-input::placeholder {
  color: #5b606e;
}

.search-clear {
  border: none;
  background: transparent;
  color: #6b7280;
  font-size: 12px;
  cursor: pointer;
}
.search-clear:hover {
  color: #e5e7eb;
}

/* 分类大组快速导航 */
.group-pills-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.group-pill {
  height: 28px;
  padding: 0 11px;
  border-radius: 9999px;
  border: 1px solid #252834;
  background: #191b23;
  color: #8b909d;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.group-pill:hover {
  color: #e5e7eb;
  border-color: #363a49;
}

.group-pill.active {
  background: #282c3a;
  border-color: #3d4358;
  color: #f3f4f6;
  font-weight: 500;
}

.group-pill-dot {
  padding: 0 5px;
  height: 15px;
  border-radius: 9999px;
  background: rgba(244, 88, 115, 0.2);
  color: #f45873;
  font-size: 10.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
}

/* 滚动区 */
.fm-scroll-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 4px;
  padding-bottom: 12px;
}

.fm-scroll-list::-webkit-scrollbar {
  width: 5px;
}
.fm-scroll-list::-webkit-scrollbar-thumb {
  background: #2b2e3a;
  border-radius: 9999px;
}

/* 分类分组卡片 */
.tag-group-card {
  padding: 12px 14px;
  border-radius: 12px;
  background: #181a22;
  border: 1px solid #232632;
}

.tag-group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  user-select: none;
}

.group-title-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.group-name {
  font-size: 13px;
  font-weight: 600;
  color: #cbd5e1;
}

.group-selected-tag {
  padding: 1px 7px;
  border-radius: 5px;
  background: rgba(244, 88, 115, 0.14);
  color: #f45873;
  font-size: 11px;
  font-weight: 600;
}

.group-title-right {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #6b7280;
  font-size: 12px;
}

.chevron-icon {
  width: 14px;
  height: 14px;
  transition: transform 0.18s ease;
}
.chevron-icon.collapsed {
  transform: rotate(-90deg);
}

.tag-chips-wrap {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.tag-chip {
  height: 30px;
  padding: 0 11px;
  border-radius: 9999px;
  border: 1px solid #2b2f3d;
  background: #1f222c;
  color: #cbd5e1;
  font-size: 12.5px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.tag-chip:hover {
  background: #272b37;
  border-color: #3d4254;
  color: #fff;
}

.tag-chip.selected {
  background: rgba(244, 88, 115, 0.14);
  border-color: rgba(244, 88, 115, 0.55);
  color: #f78398;
}

.chip-check {
  width: 12px;
  height: 12px;
}

.chip-count {
  font-size: 11px;
  color: #6b7280;
  font-variant-numeric: tabular-nums;
}
.tag-chip.selected .chip-count {
  color: rgba(247, 131, 152, 0.78);
}

/* ========== 片商 Tab ========== */
.pub-all-btn {
  width: 100%;
  height: 40px;
  padding: 0 14px;
  border-radius: 10px;
  border: 1px solid #252834;
  background: #181a22;
  color: #cbd5e1;
  font-size: 13px;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.15s ease;
}

.pub-all-btn:hover {
  border-color: #363a49;
}

.pub-all-btn.selected {
  background: rgba(244, 88, 115, 0.12);
  border-color: rgba(244, 88, 115, 0.45);
  color: #f78398;
}

.pub-check {
  width: 14px;
  height: 14px;
}

.pub-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.pub-item {
  height: 40px;
  padding: 0 13px;
  border-radius: 10px;
  border: 1px solid #232632;
  background: #181a22;
  color: #d1d5db;
  font-size: 13px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.pub-item:hover {
  background: #20232e;
  border-color: #353948;
  color: #fff;
}

.pub-item.selected {
  background: rgba(244, 88, 115, 0.12);
  border-color: rgba(244, 88, 115, 0.5);
  color: #f78398;
}

.pub-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pub-count {
  font-size: 12px;
  color: #6b7280;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

/* ========== 资源 Tab（2x2 精致卡片） ========== */
.res-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.res-card {
  padding: 14px 16px;
  border-radius: 12px;
  background: #181a22;
  border: 1px solid #242732;
  display: flex;
  flex-direction: column;
  gap: 12px;
  text-align: left;
  cursor: pointer;
  transition: all 0.15s ease;
}

.res-card:hover {
  background: #1f222d;
  border-color: #353949;
}

.res-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.res-icon-badge {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.res-icon-badge svg {
  width: 16px;
  height: 16px;
}

.theme-blue .res-icon-badge { background: rgba(59, 130, 246, 0.15); color: #60a5fa; }
.theme-rose .res-icon-badge { background: rgba(244, 88, 115, 0.15); color: #f45873; }
.theme-amber .res-icon-badge { background: rgba(245, 158, 11, 0.15); color: #fbbf24; }
.theme-green .res-icon-badge { background: rgba(16, 185, 129, 0.15); color: #34d399; }

.res-card.selected.theme-blue { border-color: rgba(59, 130, 246, 0.65); background: rgba(59, 130, 246, 0.08); }
.res-card.selected.theme-rose { border-color: rgba(244, 88, 115, 0.65); background: rgba(244, 88, 115, 0.08); }
.res-card.selected.theme-amber { border-color: rgba(245, 158, 11, 0.65); background: rgba(245, 158, 11, 0.08); }
.res-card.selected.theme-green { border-color: rgba(16, 185, 129, 0.65); background: rgba(16, 185, 129, 0.08); }

.res-count-pill {
  padding: 2px 8px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.06);
  color: #9ca3af;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.res-card-bottom {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.res-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.res-label {
  font-size: 14px;
  font-weight: 600;
  color: #f3f4f6;
}

.res-check {
  width: 15px;
  height: 15px;
  color: #f3f4f6;
}

.res-desc {
  font-size: 12px;
  color: #787d8a;
}

.fm-empty-tip {
  padding: 40px 0;
  text-align: center;
  font-size: 13px;
  color: #6b7280;
}

/* 4. 底部操作栏 */
.fm-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  background: #181a22;
  border-top: 1px solid #242732;
  flex-shrink: 0;
}

.fm-btn-clear {
  height: 36px;
  padding: 0 16px;
  border-radius: 9999px;
  border: 1px solid #2e3240;
  background: #20232d;
  color: #cbd5e1;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.fm-btn-clear:hover:not(:disabled) {
  background: #292d3a;
  color: #fff;
}

.fm-btn-clear:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.fm-btn-apply {
  height: 36px;
  padding: 0 22px;
  border-radius: 9999px;
  border: none;
  background: #2563eb;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(37, 99, 235, 0.35);
  transition: all 0.15s ease;
}

.fm-btn-apply:hover {
  background: #1d4ed8;
}

/* 窄屏单列自适应 */
@media (max-width: 560px) {
  .pub-grid,
  .res-grid {
    grid-template-columns: 1fr;
  }
}

/* 弹窗动画 */
.fm-fade-enter-active,
.fm-fade-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.fm-fade-enter-from,
.fm-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}
</style>