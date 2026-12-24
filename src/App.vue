<script setup>
import { ref, onMounted, h, nextTick, provide, onBeforeUnmount, computed, defineAsyncComponent } from "vue";
import {
  checkActorAndDownloadImage,
  createCustomRef,
  getElectronAPI,
  getElectronConfig,
  getFullVideoPaths,
  getMPV,
  getObjectType,
  getUrlParam,
  setUrlParams
} from './utils'
import MovieDetails from "./components/MovieDetails.vue";
import AppToast from './components/AppToast.vue';
import bus, {
  DATABASE_CLEARED,
  REMOVE_FAVORITE,
  SCAN_FINISHED,
  UPDATE_PLAYLIST
} from "./utils/eventBus.js"
import AppOptions from "./components/AppOptions.vue";
import TopToolbar from "./components/TopToolbar.vue";
import MediaGridPage from "./components/MediaGridPage.vue";
import WindowControls from "./components/WindowControls.vue";
import BackToTop from "./components/BackToTop.vue";
import { toast } from "./utils/toast.js";

const Setting = defineAsyncComponent(() => import("./components/Setting.vue"));
const AddVideoModal = defineAsyncComponent(() => import("./components/AddVideoModal.vue"));
const EditVideoModal = defineAsyncComponent(() => import("./components/EditVideoModal.vue"));
const PersonCenter = defineAsyncComponent(() => import("./components/PersonCenter.vue"));
const ActorListView = defineAsyncComponent(() => import("./components/ActorListView.vue"));
const FilterModal = defineAsyncComponent(() => import("./components/FilterModal.vue"));

const movies = ref([]);
const urlSearch = getUrlParam('search') || "";
const searchInput = createCustomRef(urlSearch, (value) => {
  setUrlParams({ search: (value || "") });
});
const pageSize = 60;
const pageArr = ref([]);
let page = getUrlParam('page') || 1;
const currentPage = createCustomRef(page, (page) => {
  if (page <= 1) {
    setUrlParams({ page: null });
  } else {
    setUrlParams({ page: page });
  }
});

const totalPages = ref(0);
const hasNextPage = ref(false);
const hasPreviousPage = ref(false);
const totalMovies = ref(0);
const personCenterVisible = ref(false);
const movie_detail_show = ref(false);
const movie_detail_data = ref({});
const favoriteList = ref([]);
const optionVisible = ref(false);
const showDropdown = ref(null);
const actorVisible = ref(false);

const director = createCustomRef(getUrlParam('director') || '', (_value) => {
  setUrlParams({ director: _value || null });
});
const maker = createCustomRef(getUrlParam('maker') || '', (_value) => {
  setUrlParams({ maker: _value || null });
});
const publisher = createCustomRef(getUrlParam('publisher') || '', (_value) => {
  setUrlParams({ publisher: _value || null });
});
const year = createCustomRef(getUrlParam('year') || 0, (_value) => {
  setUrlParams({ year: _value || null });
});
const actor = createCustomRef(getUrlParam('actor') || '', (_value) => {
  setUrlParams({ actor: _value || null });
});
const tag = createCustomRef(getUrlParam('tag') || '', (_value) => {
  setUrlParams({ tag: _value || null });
});

// 在 App.vue 里用两个计算属性自动拆分：
// 1. 下载列表：type 是 'ltx' 的记录
const myDownloadsList = computed(() =>
    favoriteList.value.filter((item) => item.type === 'download')
);

// 2. 收藏列表：type 不是 'ltx' 的记录
const myFavoritesList = computed(() =>
    favoriteList.value.filter((item) => item.type === 'favorite')
);
const mediaGridPageRef = ref(null);

let _sortBy = localStorage.getItem('sortBy') || 'created_at';
const sortBy = createCustomRef(_sortBy, (_value) => {
  localStorage.setItem('sortBy', _value);
  setUrlParams({ sortBy: _value === 'created_at' ? null : _value });
});

let _sortOrder = localStorage.getItem('sortOrder') || 'DESC';
const sortOrder = createCustomRef(_sortOrder, (_value) => {
  localStorage.setItem('sortOrder', _value);
});

const unc_type = createCustomRef(getUrlParam('unc_type') || '', (_value) => {
  setUrlParams({ unc_type: _value || null });
});
const suren_tag = createCustomRef(getUrlParam('suren') || '', (_value) => {
  setUrlParams({ suren: _value || null });
});

const filters = createCustomRef(getUrlParam('filters') || 'all', (_value) => {
  setUrlParams({ filters: (!_value || _value === 'all') ? null : _value });
});

// ================= 新增：FilterModal 高级筛选状态与统计数据 =================
const filterModalRef = ref(null);
const selectedFilterTags = ref([]);       // 多选分类 key 数组，如 ['c1=103', 'c1=107']
const selectedFilterPublisher = ref('');  // 弹窗选中的片商
const selectedFilterResources = ref([]);  // 多选资源数组，如 ['ed2k', 'subtitle']

const genresConfig = ref({});             // 缓存 electron config.genres 字典
const tagGroups = ref([]);                // 传给 FilterModal 的分组数据
const publishers = ref([]);               // 传给 FilterModal 的片商统计
const resourceStats = ref({ ed2k: 0, magnet: 0, subtitle: 0, downloaded: 0 });

let requestSeq = 0; // 请求防乱序序号

{

}
// 分类前缀到分组名称映射（可根据你 config.genres 的键前缀自由调整）
const GENRE_PREFIX_LABELS = {
  "all": "全部",
  "c1": "主题",
  "c2": "角色",
  "c3": "服装",
  "c4": "体型",
  "c5": "行为",
  "c6": "玩法",
  "c7": "其他"
};

// 根据 config.genres + 后端返回的 facets.tagCounts 组装 FilterModal 所需的分组结构
function updateTagGroupsFromFacets(tagCounts = {}) {
  const genres = genresConfig.value || {};
  const groupMap = new Map();
  const selectedSet = new Set(selectedFilterTags.value);

  for (const [key, names] of Object.entries(genres)) {
    const count = tagCounts[key] || 0;
    // 只展示当前结果中存在（>0）或已被勾选的标签，避免 1000 个 0 数量标签铺满界面
    if (count === 0 && !selectedSet.has(key)) continue;

    const prefix = key.includes('=') ? key.split('=')[0] : 'other';
    const groupLabel = GENRE_PREFIX_LABELS[prefix] || '分类';
    const displayName = Array.isArray(names) ? (names[0] || key) : String(names || key);

    if (!groupMap.has(prefix)) {
      groupMap.set(prefix, { key: prefix, label: groupLabel, items: [] });
    }
    groupMap.get(prefix).items.push({
      id: key,
      name: displayName,
      count,
    });
  }

  // 每组内部按数量从多到少排一下序
  const groups = Array.from(groupMap.values());
  for (const g of groups) {
    g.items.sort((a, b) => b.count - a.count);
  }
  tagGroups.value = groups;
}

// 传给 MediaGridPage 的当前已选筛选胶囊列表
const activeFilterChips = computed(() => {
  const chips = [];
  const genres = genresConfig.value || {};

  // 1. 分类标签
  for (const tagKey of selectedFilterTags.value) {
    const names = genres[tagKey];
    const label = Array.isArray(names) ? (names[0] || tagKey) : (names || tagKey);
    chips.push({ type: 'tag', key: tagKey, label });
  }

  // 2. 片商
  if (selectedFilterPublisher.value) {
    chips.push({
      type: 'publisher',
      key: selectedFilterPublisher.value,
      label: selectedFilterPublisher.value,
    });
  }

  // 3. 资源
  const resNameMap = { ed2k: 'ed2k', magnet: '磁力', subtitle: '字幕', downloaded: '已下载' };
  for (const r of selectedFilterResources.value) {
    chips.push({ type: 'resource', key: r, label: resNameMap[r] || r });
  }

  return chips;
});

// 在 FilterModal 中每次点选标签/片商/资源时，立刻刷新背后列表和统计
async function onFilterChange({ tags, publisher: pub, resources }) {
  selectedFilterTags.value = tags || [];
  selectedFilterPublisher.value = pub || '';
  selectedFilterResources.value = resources || [];
  currentPage.value = 1;
  await requestMovieData();
}

function openFilter() {
  filterModalRef.value?.open(); // 可传 'tags' | 'publisher' | 'resources'
}

// 用户每次勾选时实时查一遍符合总数，更新右下角“显示 X 部”
async function onFilterPreviewChange({ tags, publisher, resources }) {
  console.log('当前勾选:', tags, publisher, resources);
}

// 点“显示 X 部”正式应用筛选
function onFilterApply(filters) {
  console.log('应用筛选:', filters);
}

async function onFilterReset() {
  selectedFilterTags.value = [];
  selectedFilterPublisher.value = '';
  selectedFilterResources.value = [];
  resetParams();
  await requestMovieData();
}

// 在列表顶部点击筛选胶囊的 × 移除某一项
async function handleRemoveFilter(chip) {
  if (chip.type === 'tag') {
    selectedFilterTags.value = selectedFilterTags.value.filter((t) => t !== chip.key);
  } else if (chip.type === 'publisher') {
    selectedFilterPublisher.value = '';
  } else if (chip.type === 'resource') {
    selectedFilterResources.value = selectedFilterResources.value.filter((r) => r !== chip.key);
  }

  // 同步取消 FilterModal 弹窗里的对应勾选
  filterModalRef.value?.syncFilters?.({
    tags: selectedFilterTags.value,
    publisher: selectedFilterPublisher.value,
    resources: selectedFilterResources.value,
  });

  currentPage.value = 1;
  await requestMovieData();
}

function sortChange() {
  currentPage.value = 1;
  requestMovieData();
}

onMounted(async () => {
  const elCfg = await getElectronConfig();
  genresConfig.value = elCfg?.genres || {};
  // console.log(genresConfig.value);
  await requestMovieData();
  getMyDownloads();
  checkActorAndDownloadImage();
  bus.on(DATABASE_CLEARED, requestMovieData);
  bus.on(SCAN_FINISHED, onScanFinished);
  bus.on(REMOVE_FAVORITE, onRemoveFavorite);
});

function onScanFinished(payload) {
  if (payload?.resetPage) {
    currentPage.value = 1;
  }
  requestMovieData();
}

const isLoadingMovies = ref(true);
const hasLoadedOnce = ref(false);

async function requestMovieData() {
  const seq = ++requestSeq;
  isLoadingMovies.value = true;
  try {
    if (!genresConfig.value || Object.keys(genresConfig.value).length === 0) {
      const elCfg = await getElectronConfig();
      genresConfig.value = elCfg?.genres || {};
    }

    const res = await getMovies();
    if (seq !== requestSeq) return; // 丢弃过期旧请求的结果

    if (res.ok) {
      const data = await res.json();
      if (seq !== requestSeq) return;

      const list = data.data || [];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (item.resources && item.resources.length > 0) {
          try {
            item.resources = JSON.parse(item.resources);
            const rList = item.resources;
            for (let j = 0; j < rList.length; j++) {
              let r = rList[j];
              r.title = item.title;
              r.id = item.id;
              r.num = item.num;
            }
          } catch {
            item.resources = [];
          }
        } else {
          item.resources = [];
        }
      }
      movies.value = list;

      const pageInfo = data.pagination;
      if (pageInfo) {
        currentPage.value = pageInfo.currentPage;
        hasNextPage.value = pageInfo.hasNext;
        hasPreviousPage.value = pageInfo.hasPrev;
        totalMovies.value = pageInfo.total;
        totalPages.value = pageInfo.totalPages;
        calcPageBar();
      }

      // 同步更新 FilterModal 里的 1000 个标签统计、片商统计、资源统计
      if (data.facets) {
        updateTagGroupsFromFacets(data.facets.tagCounts);
        publishers.value = data.facets.publishers || [];
        resourceStats.value = data.facets.resourceStats || {
          ed2k: 0,
          magnet: 0,
          subtitle: 0,
          downloaded: 0,
        };
      }
    }
  } finally {
    if (seq === requestSeq) {
      isLoadingMovies.value = false;
      hasLoadedOnce.value = true;
    }
  }
}

async function getMovies() {
  const current = currentPage.value;
  let search = searchInput.value || '';
  search = search.trim();

  // 合并弹窗选中的片商与详情点击的片商
  const activePublisher = selectedFilterPublisher.value || publisher.value;

  return await fetch(window.get_api_url(`api/movies`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      page: current,
      pageSize: pageSize,
      search: search,
      sortBy: sortBy.value,
      sortOrder: sortOrder.value,
      filters: filters.value,
      suren: suren_tag.value,
      unc_type: unc_type.value,
      director: director.value,
      maker: maker.value,
      tag: tag.value,
      tags: selectedFilterTags.value,           // 👈 传入多选标签
      publisher: activePublisher,               // 👈 传入片商
      resources: selectedFilterResources.value, // 👈 传入资源筛选
      actor: actor.value,
      year: year.value,
      withFacets: true
      // targetTags: Object.keys(genresConfig.value || {})
    })
  });
}

async function getMyDownloads() {
  const result = await fetch(window.get_api_url('api/get_downloads'));
  if (result.ok) {
    favoriteList.value = await result.json();
  }
}

async function addDownload(obj) {
  // console.log(obj);
  await addDownloadTable(obj, 'download');
}

function batchDownload(list) {
  let arr = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item.vtype !== 'local') {
      arr.push({
        num: item.num,
        movie_id: item.id,
        link: item.videolist,
        title: item.title,
        file_size: item.file_size,
        type: item.vtype
      });
    }
  }

  if (arr.length === 0) {
    toast.info("所选影片暂无下载链接！");
    return;
  }
  addDownloadTable(arr, 'download');
}

function batchFavorite(list) {
  let arr = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    arr.push({
      num: item.num,
      movie_id: item.id,
      link: item.videolist,
      title: item.title,
      file_size: item.file_size,
      type: item.vtype
    });
  }
  addDownloadTable(arr, 'favorite');
}

async function addDownloadTable(obj, type) {
  if (getObjectType(obj) === 'Object') {
    obj = [obj];
  }
  // console.log(obj);
  const result = await fetch(window.get_api_url(`api/add_download`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: obj, type: type })
  });

  if (result.ok) {
    const data = await result.json();
    favoriteList.value = data.data;
    const download_result = data.result;
    const arr = download_result.data;
    if(arr && arr.length > 0) {
      let deleteCount = 0;
      let insertedCount = 0;
      for (let i = 0; i < arr.length; i++) {
        const _r = arr[i];
        if(_r.status === 'inserted'){
          insertedCount++;
        }else if(_r.status === 'deleted'){
          deleteCount++;
        }
      }

      let typeStr;
      if(insertedCount > 0 || deleteCount > 0) {
        if(deleteCount > insertedCount){
          //toast.success('操作成功！');
          typeStr = type === 'favorite' ? '已取消收藏' : '已删除下载';
        }else{
          typeStr = type === 'favorite' ? '已添加收藏' : '已添加下载';

        }

        toast.success(typeStr);
      }
    }else{
      toast.success('操作成功！');
    }

  }
}

function addFavorite(item) {
  addDownloadTable(item, 'favorite');
}

async function deleteDownload(obj) {
  if (typeof obj === 'object') {
    obj = [obj];
  }
  return await fetch(window.get_api_url(`api/delete_download`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(obj)
  });
}

const minTotalPage = 13;

const hideDropdown = () => {
  showDropdown.value = null;
};

function calcPageBar() {
  pageArr.value = [];
  if (totalPages.value <= minTotalPage) {
    for (let i = 1; i <= totalPages.value; i++) {
      pageArr.value.push(i);
    }
  } else {
    if (currentPage.value <= 7) {
      for (let i = 1; i <= 13; i++) {
        if (i <= 10) {
          pageArr.value.push(i);
        } else if (i === 11) {
          pageArr.value.push('...');
        } else if (i === 12) {
          pageArr.value.push(totalPages.value - 1);
        } else {
          pageArr.value.push(totalPages.value);
        }
      }
    } else if (currentPage.value > totalPages.value - 7) {
      pageArr.value.push(1);
      pageArr.value.push(2);
      pageArr.value.push('...');
      for (let i = totalPages.value - 9; i <= totalPages.value; i++) {
        pageArr.value.push(i);
      }
    } else {
      pageArr.value.push(1);
      pageArr.value.push(2);
      pageArr.value.push('...');
      for (let i = currentPage.value - 3; i <= currentPage.value + 3; i++) {
        pageArr.value.push(i);
      }
      pageArr.value.push('...');
      pageArr.value.push(totalPages.value - 1);
      pageArr.value.push(totalPages.value);
    }
  }
}

const viewDetails = async (data) => {
  movie_detail_data.value = data;
  await nextTick();
  movie_detail_show.value = true;
};

function filterMovie(type) {
  hideDropdown();
  if (filters.value !== type) {
    currentPage.value = 1;
  }
  filters.value = type;
  requestMovieData();
}

function clearSearch() {
  resetParams();
  requestMovieData();
}

function prePage() {
  let page = currentPage.value - 1;
  if (page < 1) return;
  mediaGridPageRef.value?.scrollToTop();
  currentPage.value -= 1;
  setUrlParams({ page: page });
  requestMovieData();
}

function nextPage() {
  let page = currentPage.value + 1;
  if (page > totalPages.value) return;
  mediaGridPageRef.value?.scrollToTop();
  currentPage.value += 1;
  setUrlParams({ page: page });
  requestMovieData();
}

function setCurrentPage(param) {
  let page = param.currentTarget.getAttribute('data-page');
  page = parseInt(page);
  mediaGridPageRef.value?.scrollToTop();
  currentPage.value = page;
  setUrlParams({ page: page });
  requestMovieData();
}

function onInputEnter() {
  if (!searchInput.value || !searchInput.value.trim()) {
    clearSearch();
    return;
  }
  let _value = searchInput.value;
  resetParams();
  searchInput.value = _value;
  setUrlParams({ search: searchInput.value });
  requestMovieData();
}

function topSearch(type) {
  resetParams();
  hideDropdown();

  switch (type) {
    case 'all':
      break;
    case 'srt':
      filters.value = 'srt';
      break;
    case 'has':
      filters.value = 'ym';
      break;
    case 'SIRO':
    case 'LUXU':
    case 'GANA':
    case 'MIUM':
    case 'ARA':
      suren_tag.value = type;
      break;
    case 'unc':
    case 'fc2':
    case 'heyzo':
    case 'tokyo':
      unc_type.value = type;
      break;
  }

  requestMovieData();
}

provide('onDetailClose', onDetailClose);
function onDetailClose() {
  movie_detail_show.value = false;
}

const setting_show = ref(false);
provide('onSettingClose', onSettingClose);
function onSettingClose() {
  setting_show.value = false;
}
function showSetting() {
  setting_show.value = true;
}

function resetParams() {
  searchInput.value = '';
  currentPage.value = 1;
  filters.value = 'all';
  setUrlParams({ search: '' });
  unc_type.value = '';
  suren_tag.value = '';

  director.value = '';
  maker.value = '';
  publisher.value = '';
  year.value = 0;
  actor.value = '';
  tag.value = '';

  // 👇 同步清空 FilterModal 的高级筛选状态
  selectedFilterTags.value = [];
  selectedFilterPublisher.value = '';
  selectedFilterResources.value = [];
  filterModalRef.value?.syncFilters?.({ tags: [], publisher: '', resources: [] });
}

function onDetailSearch(type, value) {
  resetParams();
  switch (type) {
    case 'director':
      director.value = value;
      break;
    case 'publisher':
      publisher.value = value;
      selectedFilterPublisher.value = value;
      filterModalRef.value?.syncFilters?.({
        tags: [],
        publisher: value,
        resources: [],
      });
      break;
    case 'actor':
      actor.value = value;
      break;
    case 'tag':
      tag.value = value;
      break;
    case 'maker':
      maker.value = value;
      break;
    case 'year':
      year.value = value;
      break;
  }
  hideActorView();
  onDetailClose();
  requestMovieData();
}

function searchActor(params) {
  onDetailSearch('actor', params);
}
function searchPublisher(params) {
  onDetailSearch('publisher', params);
}

async function onPlayMovie(mv) {
  const movie_id = mv.movie_id || mv.id;
  let item = mv;
  if(!mv.mvserialnumber && !mv.videolist){
    const result = await fetch(window.get_api_url("api/get_movie_byid?id=" + movie_id));
    if(result.ok) {
       item = await result.json();
    }
  }

  const videoPaths = getFullVideoPaths(item);
  // console.log(item);
  await getMPV().createWindow({
    videoPaths: videoPaths,
  });
  bus.emit(UPDATE_PLAYLIST);

  // if(result.ok) {
  //   const item = await result.json();
  //   const videoPaths = getFullVideoPaths(item);
  //   console.log(item);
  //   await getMPV().createWindow({
  //     videoPaths: videoPaths,
  //   });
  //   bus.emit(UPDATE_PLAYLIST);
  // }

}

async function onRemoveFavorite() {
  const elCfg = await getElectronConfig();
  favoriteList.value = elCfg.favoriteList;
}

onBeforeUnmount(() => {
  bus.off(DATABASE_CLEARED, requestMovieData);
  bus.off(SCAN_FINISHED, onScanFinished);
  bus.off(REMOVE_FAVORITE, onRemoveFavorite);
});

function closeWindow() {
  getElectronAPI().closeWindow();
}
function minWindow() {
  getElectronAPI().minWindow();
}
function maxWindow() {
  getElectronAPI().maxWindow();
}
function showPersonCenter() {
  personCenterVisible.value = true;
}
provide('onPersonClose', onPersonClose);
function onPersonClose() {
  personCenterVisible.value = false;
}

function hideOption() {
  optionVisible.value = false;
}
function showOption() {
  optionVisible.value = true;
}

provide('onActorClose', hideActorView);
function hideActorView() {
  actorVisible.value = false;
}
function showActorView() {
  actorVisible.value = true;
}

const btnRestoreVideoVisible = ref(false);
let restoreVideoId = null;
getElectronAPI().onVideoMinimized((event, params) => {
  btnRestoreVideoVisible.value = true;
  restoreVideoId = params.videoId;
});
getElectronAPI().onVideoClosed(() => {
  btnRestoreVideoVisible.value = false;
  restoreVideoId = null;
});
getElectronAPI().hideRestoreButton(() => {
  btnRestoreVideoVisible.value = false;
});
async function restoreVideoWindow() {
  if (restoreVideoId) {
    const ok = await getElectronAPI().restoreVideoWindow(restoreVideoId);
    if (ok) {
      btnRestoreVideoVisible.value = false;
    }
  }
}

// 处理单条删除
// 统一删除函数（支持单个 id 或 多个 id 数组）
async function executeDelete(ids, successTip) {
  const idArray = Array.isArray(ids) ? ids : [ids];
  if (idArray.length === 0) return;

  const res = await fetch(window.get_api_url('api/delete_download'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: idArray }),
  });

  if (res.ok) {
    const data = await res.json();
    if (data.success) {
      // 关键：接口会直接返回最新的全量列表，直接更新响应式变量！
      favoriteList.value = data.list;
      toast.success(successTip || `成功删除 ${data.deletedCount} 条记录`);
    }
  } else {
    toast.error('操作失败，请重试');
  }
}

// 1. 处理单个删除
async function handleDeleteSingle({ tab, item }) {
  const tip = tab === 'downloads' ? '已删除下载记录' : '已取消收藏';
  await executeDelete(item.id, tip);
}

// 2. 处理批量删除
async function handleDeleteBatch({ tab, ids }) {
  const tip = tab === 'downloads'
      ? `已批量删除 ${ids.length} 条下载`
      : `已批量取消 ${ids.length} 部收藏`;
  await executeDelete(ids, tip);
}

// 点击个人中心的标题时，弹出影片详情
async function onPersonCenterClickTitle(item) {
  // 1. 如果 item 里本身就已经包含了完整的影片信息，直接打开：
  if (item.num && item.webfanart) {
    viewDetails(item);
    return;
  }

  // 2. 如果 download_list 存的只是简要信息，用 movie_id 去数据库/接口查出该影片的完整信息再打开：
  const movieId = item.movie_id || item.id;
  try {
    const res = await fetch(window.get_api_url('api/get_movie_byid?id=' + movieId));
    if (res.ok) {
      item = await res.json();
      if (item && item.num) {
        viewDetails(item);
      }
    }
  } catch (err) {
    toast.error('获取影片失败！');
  }
}

const addVideoModalVisible = ref(false);
const editVideoModalVisible = ref(false);
const editInitialCode = ref('');

function openAddVideoModal(){
  addVideoModalVisible.value = true;
}

function openEditVideoModal(code = ''){
  editInitialCode.value = typeof code === 'string' ? code.trim() : '';
  editVideoModalVisible.value = true;
}

async function handleExtract(newCodes, allList) {
  if (!Array.isArray(newCodes) || newCodes.length === 0) return;

  for (const code of newCodes) {
    const targetItem = allList.find((item) => item.num === code);
    if (!targetItem) continue;

    targetItem.scraping = true;
    try {
      const res = await fetch(window.get_api_url('api/scrape_movie'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const json = await res.json();
      const movieData = json?.data;

      if (json?.success && movieData) {
        if (movieData.title || movieData.webfanart || movieData.javdb_url) {
          targetItem.scraped = true;
        }
        if (movieData.title) targetItem.title = movieData.title;
        if (movieData.releasedate) targetItem.releasedate = movieData.releasedate;
        if (movieData.actor) targetItem.actor = movieData.actor;
        if (movieData.subtitle_url) targetItem.subtitle_url = movieData.subtitle_url;
        if (movieData.webfanart) {
          targetItem.cover = movieData.webfanart;
          targetItem.webfanart = movieData.webfanart;
          targetItem.coverError = false;
        }
        targetItem.director = movieData.director || '';
        targetItem.maker = movieData.maker || '';
        targetItem.publisher = movieData.publisher || movieData.maker || '';
        targetItem.series = movieData.series || '';
        targetItem.rating = movieData.rating || 0;
        targetItem.tags = movieData.tags || '';
        targetItem.genre = movieData.genre || '';
        targetItem.runtime = movieData.runtime || 0;
        targetItem.webextrafanart = movieData.webextrafanart || '';
        targetItem.javdb_url = movieData.javdb_url || '';
      }
    } catch (err) {
      console.warn(`抓取 [${code}] 失败:`, err);
    } finally {
      targetItem.scraping = false;
    }
  }
}

async function handleSearchVideo(code, setFormCallback) {
  try {
    const res = await fetch(
      window.get_api_url(`api/find_movie_by_code?code=${encodeURIComponent(code)}`)
    );
    const json = await res.json();
    if (res.ok && json?.success && json?.data) {
      setFormCallback(json.data);
    } else {
      setFormCallback(null);
    }
  } catch (err) {
    toast.error('查询失败：' + (err?.message || '请检查后端服务！'));
  }
}

function handleAddOne(item) {
  console.log('添加单个:', item);
}

function handleAddAll(list) {
  console.log('全部添加:', list);
}

function handleUpdateVideo(item) {
  console.log('确认修改:', item);
}
</script>

<template>

  <Setting v-model="setting_show" />
  <PersonCenter
      v-model="personCenterVisible"
      :downloads="myDownloadsList"
      :favorites="myFavoritesList"
      @play="onPlayMovie"
      @click-title="onPersonCenterClickTitle"
      @delete-single="handleDeleteSingle"
      @delete-batch="handleDeleteBatch"
  />
  <MovieDetails
      v-model="movie_detail_show"
      :movie_data="movie_detail_data"
      @close-click="onDetailClose"
      @search-click="onDetailSearch"
  />
  <AppOptions
      v-model="optionVisible"
      :onHide="hideOption"
      :detailSearch="onDetailSearch"
      :topSearch="topSearch"
      :showActor="showActorView"
  />
  <ActorListView v-model="actorVisible" @search-click="onDetailSearch" />

  <!-- 👇 挂载筛选弹窗 -->
  <FilterModal
      ref="filterModalRef"
      :tag-groups="tagGroups"
      :publishers="publishers"
      :resource-stats="resourceStats"
      :matched-count="totalMovies"
      @change="onFilterChange"
      @apply="onFilterApply"
      @reset="onFilterReset"
  />
  <AddVideoModal
      v-model="addVideoModalVisible"
      @extract="handleExtract"
      @add-one="handleAddOne"
      @add-all="handleAddAll"
  />
  <EditVideoModal
      v-model="editVideoModalVisible"
      :initial-code="editInitialCode"
      @search-video="handleSearchVideo"
      @update-video="handleUpdateVideo"
      @close="editInitialCode = ''"
  />
  <div class="relative app-container">
    <div class="app-header">
      <div>JV管理器</div>
      <div class="app-window-controls">
        <WindowControls
            @maximize="maxWindow"
            @minimize="minWindow"
            @close="closeWindow"
        />
      </div>
    </div>

    <TopToolbar
        @option-click="showOption"
        @search="onInputEnter"
        @profile="showPersonCenter"
        @settings="showSetting"
        @sort-change="sortChange"
        @add-video="openAddVideoModal"
        @edit-video="openEditVideoModal"
        v-model="searchInput"
        v-model:sort="sortBy"
        v-model:order="sortOrder"
    />

    <MediaGridPage
        ref="mediaGridPageRef"
        class="scroll-content"
        :loading="isLoadingMovies || !hasLoadedOnce"
        :active-filters="activeFilterChips"
        @clear-search="clearSearch"
        @search-actor="searchActor"
        @search-publisher="searchPublisher"
        @play="onPlayMovie"
        @download="addDownload"
        @add-favorite="addFavorite"
        @batch-download="batchDownload"
        @batch-favorite="batchFavorite"
        @card-click="viewDetails"
        @remove-filter="handleRemoveFilter"
        @filter-toggle="openFilter"
        @edit-video="openEditVideoModal"
        v-model:list="movies"
        v-model:favorite-list="favoriteList"
        v-model:total="totalMovies"
    />

    <BackToTop />

    <!-- 分页条 -->
    <div v-if="movies && movies.length > 0" class="pagination-bar">
      <nav class="pg-dock" aria-label="分页导航">
        <a
            v-if="hasPreviousPage"
            href="javascript:void(0)"
            rel="prev"
            class="pg-btn pg-arrow"
            aria-label="上一页"
            @click="prePage"
        >
          <svg class="pg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </a>

        <template v-for="(page, idx) in pageArr" :key="`${page}-${idx}`">
          <span
              v-if="currentPage === page"
              aria-current="page"
              class="pg-btn pg-active"
          >
            {{ page }}
          </span>

          <span
              v-else-if="page === '...'"
              aria-disabled="true"
              class="pg-ellipsis"
          >
            ···
          </span>

          <a
              v-else
              href="javascript:void(0)"
              :data-page="page"
              class="pg-btn"
              @click="setCurrentPage"
          >
            {{ page }}
          </a>
        </template>

        <a
            v-if="hasNextPage"
            href="javascript:void(0)"
            rel="next"
            class="pg-btn pg-arrow"
            aria-label="下一页"
            @click="nextPage"
        >
          <svg class="pg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </a>
      </nav>
    </div>

    <div
        v-show="btnRestoreVideoVisible"
        class="btn-restore-video notify-btn"
        title="恢复视频窗口"
        @click="restoreVideoWindow"
    >
      <div class="btn-restore-div1">
        <svg t="1764818209900" class="icon" viewBox="0 0 1029 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="8780" width="32" height="32">
          <path d="M413.806023 11.797383q268.00576-53.985849 461.636717 139.068061c23.466533 23.338301 44.432534 48.72832 62.898003 76.170058q27.762319 41.162607 47.125414 86.877465 106.43291 251.848475-44.176069 480.166302-150.480746 228.25371-423.936384 229.664266-273.455638 1.410557-426.308685-225.304364Q-61.808027 571.72425 41.996118 318.785799q103.804145-253.002567 371.874022-306.988416z m402.329222 805.299605q125.667773-125.667773 125.731889-303.397908V513.570847q-0.128232-177.66602-125.731889-303.269676-125.667773-125.667773-303.333792-125.860122-177.730136 0-303.397909 125.667773-125.667773 125.667773-125.731889 303.397909 0 177.794252 125.667773 303.462025 125.667773 125.667773 303.397908 125.667773 177.730136 0.064116 303.397909-125.539541zM384.697264 344.560516c0-21.222466 13.913218-30.006387 30.96813-19.619561L692.455075 494.015403c17.119028 10.450942 17.054912 27.441738 0 37.828564L415.665394 700.790182c-17.119028 10.450942-30.96813 1.667021-30.96813-19.61956v-336.610106z" p-id="8781" fill="#ffffff" />
        </svg>
      </div>
      <div>
        <svg t="1764818156439" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="8321" width="32" height="32">
          <path d="M256 256V64h704v704H768v192H64V256h192z m80 0h432v432h112V144H336v112z m-192 80v544h544V336H144z" fill="#ffffff" p-id="8322" />
        </svg>
      </div>
    </div>
  </div>

  <AppToast />
</template>

<style scoped></style>