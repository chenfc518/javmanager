<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';

const props = defineProps({
  // 搜索框文本 (v-model)
  modelValue: {
    type: String,
    default: '',
  },
  // 当前选中的排序按钮 (v-model:sort)
  // 可选值：'rating' | 'random' | 'releasedate' | 'created_at' | 'file_size' | 'num'
  sort: {
    type: String,
    default: 'date',
  },
  // 升序还是降序 (v-model:order)：'desc' | 'asc'
  order: {
    type: String,
    default: 'DESC',
  },
  // “想看”是否选中 (v-model:watchlist)
  watchlist: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits([
  'update:modelValue',
  'update:sort',
  'update:order',
  'update:watchlist',
  'search',
  'sort-change',
  'rating',
  'random',
  'watchlist',
  'playlists',
  'submit',
  'profile',
  'settings',
  'option-click',
  'add-video',
  'edit-video'
]);

const SORT_MENU_ITEMS = [
  { key: 'created_at', label: '入库时间', descText: '新→旧', ascText: '旧→新' },
  { key: 'releasedate', label: '日期', descText: '新→旧', ascText: '旧→新' },
  { key: 'file_size', label: '大小', descText: '大→小', ascText: '小→大' },
  { key: 'num', label: '番号', descText: 'Z→A', ascText: 'A→Z' },
  // { key: 'comments', label: '评论数', descText: '多→少', ascText: '少→多' },
];
const SORT_MENU_KEYS = new Set(SORT_MENU_ITEMS.map((item) => item.key));

const searchInputRef = ref(null);
const dropdownRef = ref(null);
const isSearchFocused = ref(false);

// 1. 搜索框双向绑定（放到上面，避免声明顺序问题）
const innerSearch = ref(props.modelValue);
watch(
    () => props.modelValue,
    (val) => {
      innerSearch.value = val;
    }
);
let searchTimer = null;
const searchText = computed({
  get: () => innerSearch.value,
  set: (val) => {
    innerSearch.value = val;
    emit('update:modelValue', val);

    // 👇 键盘输入停止 300ms 后自动触发 @search
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      emit('search', val.trim());
    }, 300);
  },
});

// 按回车时立刻搜索（并取消之前的防抖定时器，防止重复搜两次）
function handleSearchEnter() {
  clearTimeout(searchTimer);
  emit('search', innerSearch.value.trim());
}

// 2. 排序与升降序状态（支持外部传入和监听同步）
const activeSort = ref(props.sort);
const lastMenuSort = ref(SORT_MENU_KEYS.has(props.sort) ? props.sort : 'date');
const menuOrder = ref(props.order);
const isMenuOpen = ref(false);

watch(
    () => props.sort,
    (val) => {
      activeSort.value = val;
      if (SORT_MENU_KEYS.has(val)) {
        lastMenuSort.value = val;
      }
    }
);

watch(
    () => props.order,
    (val) => {
      menuOrder.value = val;
    }
);

// 3. “想看”筛选状态（支持外部传入和监听同步）
const isWatchlistOnly = ref(props.watchlist);
watch(
    () => props.watchlist,
    (val) => {
      isWatchlistOnly.value = val;
    }
);

const isMenuSortActive = computed(() => SORT_MENU_KEYS.has(activeSort.value));

const currentMenuItem = computed(
    () => SORT_MENU_ITEMS.find((item) => item.key === lastMenuSort.value) || SORT_MENU_ITEMS[0]
);

// 点击 评分 / 随机（互斥单选）
function selectSimpleSort(type) {
  activeSort.value = type;
  menuOrder.value = 'DESC';
  isMenuOpen.value = false;

  emit('update:sort', type);
  emit('update:order', 'DESC');
  emit('sort-change', { sort: type, order: 'DESC' });

  if (type === 'rating') emit('rating'); // 👈 新增
  if (type === 'random') emit('random');
}

// 点击下拉菜单里的选项（互斥单选）
function selectMenuSort(key) {
  if (activeSort.value === key) {
    menuOrder.value = menuOrder.value === 'DESC' ? 'ASC' : 'DESC';
  } else {
    activeSort.value = key;
    lastMenuSort.value = key;
    menuOrder.value = 'DESC';
    isMenuOpen.value = false;
  }

  emit('update:sort', activeSort.value);
  emit('update:order', menuOrder.value);
  emit('sort-change', { sort: activeSort.value, order: menuOrder.value });
}

// 切换“想看”独立开关
function toggleWatchlist() {
  isWatchlistOnly.value = !isWatchlistOnly.value;
  emit('update:watchlist', isWatchlistOnly.value);
  emit('watchlist', isWatchlistOnly.value);
}

// 左侧自定义菜单图标点击
function clickOption() {
  emit('option-click');
}

// 点击页面其他任何地方时关闭下拉菜单
function onDocumentPointerDown(e) {
  if (
      isMenuOpen.value &&
      dropdownRef.value &&
      !dropdownRef.value.contains(e.target)
  ) {
    isMenuOpen.value = false;
  }
}

// 全局快捷键：'/' 聚焦搜索框，'Esc' 关闭下拉菜单
function onGlobalKeydown(e) {
  if (e.key === 'Escape' && isMenuOpen.value) {
    isMenuOpen.value = false;
    return;
  }
  const tag = e.target?.tagName;
  if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
    e.preventDefault();
    searchInputRef.value?.focus();
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onGlobalKeydown);
});

onUnmounted(() => {
  clearTimeout(searchTimer);
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  window.removeEventListener('keydown', onGlobalKeydown);
});

// 也暴露出去，方便通过 ref 直接读取当前状态
defineExpose({
  searchText: innerSearch,
  activeSort,
  menuOrder,
  isWatchlistOnly,
  isRating: computed(() => activeSort.value === 'rating'),
  isRandom: computed(() => activeSort.value === 'random'),
  focusSearch: () => searchInputRef.value?.focus(),
});
</script>

<template>
  <header class="top-toolbar">
    <!-- 你自定义的左侧图标按钮 -->
    <a
        @click.prevent="clickOption"
        href="javascript:void(0)"
        rel="nofollow"
        class="app-option app-btn text-base topp leading-6 font-medium text-nord6 hover:text-primary focus:outline-none"
    >
      <svg t="1763953514984" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="17062" width="16" height="16">
        <path d="M0 477.866667h382.293333a95.675733 95.675733 0 0 0 95.573334-95.573334V0H95.573333A95.675733 95.675733 0 0 0 0 95.573333V477.866667zM409.6 68.266667v310.272a31.061333 31.061333 0 0 1-31.061333 31.061333H68.266667V99.328A31.061333 31.061333 0 0 1 99.328 68.266667H409.6z m68.266667 955.733333H95.573333A95.675733 95.675733 0 0 1 0 928.426667V546.133333h382.293333a95.675733 95.675733 0 0 1 95.573334 95.573334V1024zM68.266667 614.4v310.272a31.061333 31.061333 0 0 0 31.061333 31.061333H409.6v-310.272a31.061333 31.061333 0 0 0-31.061333-31.061333H68.266667z m477.866666 409.6h382.293334a95.675733 95.675733 0 0 0 95.573333-95.573333V546.133333H641.706667a95.675733 95.675733 0 0 0-95.573334 95.573334V1024z m409.6-409.6v310.272a31.061333 31.061333 0 0 1-31.061333 31.061333H614.4v-310.272a31.061333 31.061333 0 0 1 31.061333-31.061333H955.733333z m36.420267-512H577.979733C560.401067 102.4 546.133333 87.108267 546.133333 68.266667s14.267733-34.133333 31.8464-34.133334h414.173867c17.578667 0 31.8464 15.291733 31.8464 34.133334s-14.267733 34.133333-31.8464 34.133333z m0 170.666667H577.979733C560.401067 273.066667 546.133333 257.774933 546.133333 238.933333s14.267733-34.133333 31.8464-34.133333h414.173867c17.578667 0 31.8464 15.291733 31.8464 34.133333s-14.267733 34.133333-31.8464 34.133334z m0 170.666666H577.979733c-17.578667 0-31.8464-15.291733-31.8464-34.133333s14.267733-34.133333 31.8464-34.133333h414.173867c17.578667 0 31.8464 15.291733 31.8464 34.133333s-14.267733 34.133333-31.8464 34.133333z" p-id="17063" fill="#666"></path>
      </svg>
    </a>

    <!-- 1. 左侧：搜索框 -->
    <div class="search-box" :class="{ focused: isSearchFocused }">
      <svg class="icon search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>

      <input
          ref="searchInputRef"
          v-model="searchText"
          type="text"
          class="search-input"
          placeholder="搜番号 / 标题 / 女优 / 片商 / 分类"
          @focus="isSearchFocused = true"
          @blur="isSearchFocused = false"
          @keydown.enter="handleSearchEnter"
          @keydown.esc="searchInputRef?.blur()"
      />

      <kbd class="kbd-slash" title="按 / 快速搜索" @click="searchInputRef?.focus()">/</kbd>
    </div>

    <!-- 2. 中间：单选排序组（评分 / 热门 / 推荐 + 排序下拉） -->
    <div class="sort-section">
      <!-- 三合一胶囊：评分 / 热门 / 推荐 -->
      <div class="pill-group">
        <button
            type="button"
            class="group-item"
            :class="{ active: activeSort === 'rating' }"
            @click="selectSimpleSort('rating')"
        >
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
          <span>评分</span>
        </button>

      </div>

      <!-- 下拉排序按钮 + 弹出菜单 -->
      <div class="sort-dropdown" ref="dropdownRef">
        <button
            type="button"
            class="pill-btn sort-trigger"
            :class="{ 'is-active': isMenuSortActive, 'is-muted': !isMenuSortActive }"
            @click="isMenuOpen = !isMenuOpen"
        >
          <!-- 未选中菜单项时，显示 "▽ 排序" -->
          <template v-if="!isMenuSortActive">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            <span>排序</span>
          </template>

          <!-- 选中菜单项时，显示对应图标 + 文字 + 升降序箭头 -->
          <template v-else>
            <svg v-if="currentMenuItem.key === 'releasedate'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <svg v-else-if="currentMenuItem.key === 'created_at'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <svg v-else-if="currentMenuItem.key === 'file_size'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <line x1="22" y1="12" x2="2" y2="12" />
              <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
              <line x1="6" y1="16" x2="6.01" y2="16" />
              <line x1="10" y1="16" x2="10.01" y2="16" />
            </svg>
            <svg v-else-if="currentMenuItem.key === 'num'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <line x1="4" y1="9" x2="20" y2="9" />
              <line x1="4" y1="15" x2="20" y2="15" />
              <line x1="10" y1="3" x2="8" y2="21" />
              <line x1="16" y1="3" x2="14" y2="21" />
            </svg>
            <svg v-else class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>

            <span>{{ currentMenuItem.label }}</span>

            <svg
                class="icon arrow-icon"
                :class="{ asc: menuOrder === 'ASC' }"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
            >
              <path d="M12 5v14" />
              <path d="m19 12-7 7-7-7" />
            </svg>
          </template>

          <svg
              class="icon chevron-icon"
              :class="{ open: isMenuOpen }"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <!-- 弹出下拉菜单 -->
        <Transition name="menu-fade">
          <div v-if="isMenuOpen" class="sort-menu" role="menu">
            <button
                v-for="item in SORT_MENU_ITEMS"
                :key="item.key"
                type="button"
                role="menuitem"
                class="sort-menu-item"
                :class="{ active: activeSort === item.key }"
                @click="selectMenuSort(item.key)"
            >
              <span class="menu-item-left">
                <svg v-if="item.key === 'releasedate'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <svg v-else-if="item.key === 'created_at'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <svg v-else-if="item.key === 'file_size'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="22" y1="12" x2="2" y2="12" />
                  <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
                  <line x1="6" y1="16" x2="6.01" y2="16" />
                  <line x1="10" y1="16" x2="10.01" y2="16" />
                </svg>
                <svg v-else-if="item.key === 'num'" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="4" y1="9" x2="20" y2="9" />
                  <line x1="4" y1="15" x2="20" y2="15" />
                  <line x1="10" y1="3" x2="8" y2="21" />
                  <line x1="16" y1="3" x2="14" y2="21" />
                </svg>
                <svg v-else class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>

                <span>{{ item.label }}</span>
              </span>

              <span v-if="activeSort === item.key" class="menu-item-order">
                <span>{{ menuOrder === 'DESC' ? item.descText : item.ascText }}</span>
                <svg
                    class="icon arrow-icon"
                    :class="{ asc: menuOrder === 'ASC' }"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                  <path d="M12 5v14" />
                  <path d="m19 12-7 7-7-7" />
                </svg>
              </span>
            </button>
          </div>
        </Transition>
      </div>
    </div>

    <!-- 3. 右侧：随机（属单选排序组） + 想看（独立开关） + 其他按钮 -->
    <div class="action-section">
      <button
          type="button"
          class="pill-btn"
          :class="{ 'is-active': activeSort === 'random' }"
          @click="selectSimpleSort('random')"
      >
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <rect width="18" height="18" x="3" y="3" rx="3" />
          <circle cx="8.5" cy="8.5" r="1" fill="currentColor" />
          <circle cx="15.5" cy="8.5" r="1" fill="currentColor" />
          <circle cx="12" cy="12" r="1" fill="currentColor" />
          <circle cx="8.5" cy="15.5" r="1" fill="currentColor" />
          <circle cx="15.5" cy="15.5" r="1" fill="currentColor" />
        </svg>
        <span>随机</span>
      </button>

      <button
          type="button"
          class="circle-btn"
          title="添加视频"
          @click="emit('add-video')"
      >
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      </button>

      <button
          type="button"
          class="circle-btn"
          title="修改视频"
          @click="emit('edit-video')"
      >
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
<!--      <button-->
<!--          type="button"-->
<!--          class="pill-btn watchlist-btn"-->
<!--          :class="{ 'is-active': isWatchlistOnly }"-->
<!--          @click="toggleWatchlist"-->
<!--      >-->
<!--        <svg-->
<!--            class="icon"-->
<!--            viewBox="0 0 24 24"-->
<!--            :fill="isWatchlistOnly ? 'currentColor' : 'none'"-->
<!--            stroke="currentColor"-->
<!--            stroke-width="1.9"-->
<!--            stroke-linecap="round"-->
<!--            stroke-linejoin="round"-->
<!--        >-->
<!--          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />-->
<!--        </svg>-->
<!--        <span>想看</span>-->
<!--      </button>-->

      <!-- <button type="button" class="pill-btn" @click="emit('playlists')">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <line x1="3" y1="6" x2="3.01" y2="6" />
          <line x1="3" y1="12" x2="3.01" y2="12" />
          <line x1="3" y1="18" x2="3.01" y2="18" />
        </svg>
        <span>片单</span>
      </button> -->

      <!-- <button type="button" class="pill-btn" @click="emit('submit')">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
        <span>提交</span>
      </button> -->

      <button type="button" class="circle-btn" title="个人中心" @click="emit('profile')">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      </button>

      <button type="button" class="circle-btn" title="设置" @click="emit('settings')">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>
    </div>
  </header>
</template>

<style scoped>
.top-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  background: #0e0f12;
  color: #e5e7eb;
  font-size: 13px;
  user-select: none;
}

.app-option {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}

.icon {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

.search-box {
  flex: 1;
  min-width: 220px;
  max-width: 480px;
  height: 38px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px 0 14px;
  background: #16171c;
  border: 1px solid #282a33;
  border-radius: 9999px;
  transition: border-color 0.15s ease;
}

.search-box.focused {
  border-color: #4b5060;
}

.search-icon {
  color: #6b7280;
}

.search-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  color: #f3f4f6;
  font-size: 13px;
}

.search-input::placeholder {
  color: #717582;
}

.kbd-slash {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: #1d1f26;
  border: 1px solid #2f323d;
  color: #717582;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

/* 2. 中间排序区域 */
.sort-section {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.pill-group {
  height: 38px;
  padding: 3px;
  display: flex;
  align-items: center;
  gap: 2px;
  background: #16171c;
  border: 1px solid #282a33;
  border-radius: 9999px;
  box-sizing: border-box;
}

.group-item {
  height: 30px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: #9ca3af;
  font-size: 13px;
  cursor: pointer;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.group-item:hover {
  color: #e5e7eb;
  background: rgba(255, 255, 255, 0.06);
}

.group-item.active {
  color: #f45873;
  background: rgba(244, 88, 115, 0.14);
}

/* 下拉容器与触发按钮 */
.sort-dropdown {
  position: relative;
}

.sort-trigger.is-muted {
  color: #9ca3af;
}
.sort-trigger.is-muted:hover {
  color: #e5e7eb;
}

.arrow-icon {
  width: 13px;
  height: 13px;
  transition: transform 0.15s ease;
}

.arrow-icon.asc {
  transform: rotate(180deg);
}

.chevron-icon {
  width: 13px;
  height: 13px;
  opacity: 0.75;
  transition: transform 0.15s ease;
}

.chevron-icon.open {
  transform: rotate(180deg);
}

/* 弹出下拉菜单卡片 */
.sort-menu {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  min-width: 196px;
  padding: 6px;
  background: #17181e;
  border: 1px solid #2b2d36;
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
  z-index: 1000;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sort-menu-item {
  width: 100%;
  height: 38px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #d1d5db;
  font-size: 13.5px;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.sort-menu-item:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
}

.sort-menu-item.active {
  background: rgba(244, 88, 115, 0.14);
  color: #f45873;
  font-weight: 500;
}

.menu-item-left,
.menu-item-order {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.menu-item-order {
  gap: 4px;
  font-size: 12.5px;
}

/* 展开动画 */
.menu-fade-enter-active,
.menu-fade-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}
.menu-fade-enter-from,
.menu-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

/* 3. 右侧操作区 */
.action-section {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.pill-btn {
  height: 38px;
  padding: 0 14px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #16171c;
  border: 1px solid #282a33;
  border-radius: 9999px;
  color: #e5e7eb;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.pill-btn:hover {
  background: #1f2128;
  border-color: #3a3d49;
}

.pill-btn.is-active {
  color: #f45873;
  background: rgba(244, 88, 115, 0.14);
  border-color: rgba(244, 88, 115, 0.65);
}

.pill-btn.is-active:hover {
  background: rgba(244, 88, 115, 0.22);
  border-color: rgba(244, 88, 115, 0.85);
}

.circle-btn {
  width: 38px;
  height: 38px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #16171c;
  border: 1px solid #282a33;
  border-radius: 50%;
  color: #e5e7eb;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.circle-btn:hover {
  background: #1f2128;
  border-color: #3a3d49;
}
</style>