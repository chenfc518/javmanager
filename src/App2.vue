<script setup>
import {ref, onMounted, customRef, h, nextTick, provide, onBeforeUnmount, Transition, computed} from "vue";
import {
  addFavorite, checkActorAndDownloadImage,
  createCustomRef,
  formatSecondsToTime, getElectronAPI, getElectronConfig, getFullVideoPaths,
  getImageUrl, getMPV,
  getUrlParam, isFavorite, removeFavorite,
  setUrlParams
} from './utils'
import MovieDetails from "./components/MovieDetails.vue";
import Setting from "./components/Setting.vue";
import bus, {DATABASE_CLEARED, REMOVE_FAVORITE, SCAN_FINISHED, UPDATE_PLAYLIST} from "./utils/eventBus.js"
import eventBus from "./utils/eventBus.js";
import PersonCenter from "./components/PersonCenter.vue";
import AppOptions from "./components/AppOptions.vue";
import ActorListView from "./components/ActorListView.vue";
import TopToolbar from "./components/TopToolbar.vue";
import MediaGridPage from "./components/MediaGridPage.vue";

const movies = ref([]);
const urlSearch = getUrlParam('search') || "";
const searchInput = createCustomRef(urlSearch);
const pageSize = 12;
const pageArr = ref([]);
// console.log(route)
let page = getUrlParam('page') || 1;
const currentPage = createCustomRef(page, (page) => {
  if(page <= 1){
    setUrlParams({page:null});
  }else{
    setUrlParams({page:page});
  }
});
const totalPages = ref(0);
const hasNextPage = ref(false);
const hasPreviousPage = ref(false);
const totalMovies = ref(0);
const personCenterVisible = ref(false);
const movie_detail_show = ref(false);
const movie_detail_data = ref({});

const optionVisible = ref(false);
const showDropdown = ref(null)
const searchHistory = ref([]);
const actorVisible = ref(false);

const director = createCustomRef(getUrlParam('director')||'', (_value) => {
  if(!_value){
    setUrlParams({director:null});
  }else{
    setUrlParams({director:_value});
  }
});
const maker = createCustomRef(getUrlParam('maker')||'', (_value) => {
  if(!_value){
    setUrlParams({maker:null});
  }else{
    setUrlParams({maker:_value});
  }
});
const publisher = createCustomRef(getUrlParam('publisher')||'', (_value) => {
  if(!_value){
    setUrlParams({publisher:null});
  }else{
    setUrlParams({publisher:_value});
  }
});
const year = createCustomRef(getUrlParam('year')||0, (_value) => {
  if(!_value){
    setUrlParams({year:null});
  }else{
    setUrlParams({year:_value});
  }
});
const actor = createCustomRef(getUrlParam('actor')||'', (_value) => {
  if(!_value){
    setUrlParams({actor:null});
  }else{
    setUrlParams({actor:_value});
  }
});
const tag = createCustomRef(getUrlParam('tag')||'', (_value) => {
  if(!_value){
    setUrlParams({tag:null});
  }else{
    setUrlParams({tag:_value});
  }
});

let _sortBy = localStorage.getItem('sortBy') || 'created_at';
const sortBy = createCustomRef(_sortBy, (_value) => {
  localStorage.setItem('sortBy', _value);
  if(_value === 'created_at'){
    setUrlParams({sortBy:null});
  }else{
    setUrlParams({sortBy:_value});
  }
});
let _sortOrder = localStorage.getItem('sortOrder') || 'DESC';
const sortOrder = createCustomRef(_sortOrder, (_value) => {
  localStorage.setItem('sortOrder', _value);
});
//1有码，2无码,3无码流出,0所有
const unc_type = createCustomRef(getUrlParam('unc_type') || '', (_value) => {
  if(!_value){
    setUrlParams({unc_type:null});
  }else{
    setUrlParams({unc_type:_value});
  }
});
const suren_tag = createCustomRef(getUrlParam('suren') || '', (_value) => {
  if(!_value){
    setUrlParams({suren:null});
  }else{
    setUrlParams({suren:_value});
  }
});

const filtersMap = {
  all: '所有',
  single: '单体作品',
  multiple: '多人作品',
  srt: '中文字幕'
}

//'all',single,multiple,srt
const filters = createCustomRef(getUrlParam('filters') || 'all', (_value) => {
  if(!_value || _value === 'all'){
    // console.log(_value)
    setUrlParams({filters:null});
  }else{
    setUrlParams({filters:_value});
  }
});

onMounted(async () => {
  await requestMovieData();
  checkActorAndDownloadImage();
  bus.on(DATABASE_CLEARED, requestMovieData);
  bus.on(SCAN_FINISHED, requestMovieData);
  bus.on(REMOVE_FAVORITE, onRemoveFavorite)
});

async function requestMovieData() {
  // await getSelectFolder();
  const elCfg = await getElectronConfig();
  favoriteList.value = elCfg.favoriteList;
  const res = await getMovies();
  if(res.ok){
    const data = await res.json();
    movies.value = data.data;
    const pageInfo = data.pagination;
    currentPage.value = pageInfo.currentPage;
    hasNextPage.value = pageInfo.hasNext;
    hasPreviousPage.value = pageInfo.hasPrev;
    totalMovies.value = pageInfo.total;
    totalPages.value = pageInfo.totalPages;
    calcPageBar();
  }
}

async function getMovies() {
  const current = currentPage.value;
  let search = searchInput.value || '';
  search = search.trim();
  // return await fetch(window.get_api_url(
  //     `api/movies?page=${current}&pageSize=${
  //       pageSize}&search=${search}&sortBy=${
  //       sortBy.value}&sortOrder=${sortOrder.value
  //     }&filters=${filters.value}&suren=${suren_tag.value}&unc_type=${
  //       unc_type.value}&director=${director.value}&maker=${maker.value}&tag=${tag.value}&publisher=${
  //       publisher.value}&actor=${actor.value}`));

  return await fetch(window.get_api_url(`api/movies`),{
    method: 'POST',                   // 请求方法
    headers: {
      'Content-Type': 'application/json'  // 告诉服务器你发送的是 JSON
    },
    body: JSON.stringify({             // body 必须是字符串
      page:current,pageSize: pageSize,
      search:search,sortBy:sortBy.value,sortOrder:sortOrder.value,
      filters:filters.value,suren:suren_tag.value,unc_type:unc_type.value,
      director:director.value,maker:maker.value,
      tag:tag.value,publisher:publisher.value,actor:actor.value,
      year: year.value
    })
  })
}

const minTotalPage = 13;

const hideDropdown = () => {
  // console.log("hahah")
  showDropdown.value = null
}

function calcPageBar(){
  pageArr.value = [];
  if(totalPages.value <= minTotalPage){
    for(let i=1; i<=totalPages.value; i++){
      pageArr.value.push(i);
    }
  }else{
    if(currentPage.value<=7){
      for(let i=1;i<=13;i++){
        if(i<=10){
          pageArr.value.push(i);
        }else if(i===11){
          pageArr.value.push('...');
        }else if(i===12){
          pageArr.value.push(totalPages.value - 1);
        }else{
          pageArr.value.push(totalPages.value);
        }
      }
    }else if(currentPage.value> totalPages.value - 7){
      pageArr.value.push(1);
      pageArr.value.push(2);
      pageArr.value.push('...');
      for(let i = totalPages.value - 9; i <=totalPages.value;i++){
        pageArr.value.push(i);
      }
    }else{
      pageArr.value.push(1);
      pageArr.value.push(2);
      pageArr.value.push('...');
      for(let i = currentPage.value - 3; i<=currentPage.value + 3;i++){
        pageArr.value.push(i);
      }
      pageArr.value.push('...');
      pageArr.value.push(totalPages.value-1);
      pageArr.value.push(totalPages.value);

    }
  }
}

let common_class = "absolute rounded-lg py-1 text-nord5 bg-red-800 bg-opacity-75 common-corner "; //srt-corner {{sdfds}}
function getLeftCorner(data){
  const tags = data.tags;
  let _cls = ''
  let str = '';
  if(tags.includes(str = '无码流出')){
    _cls = 'unc-corner';
  }else if(tags.includes(str = "无码")){
    _cls = 'u-corner';
  }else if(tags.includes(str = "破解")){
    _cls = 'pj-corner';
  }
  else{
    _cls = 'has-corner'
    str = '有码';
  }

  let cls = common_class + _cls;

  return h('a',{class:cls},str);
}

function getRightCorner(data){
  const tags = data.tags;
  let str = '';
  let _cls = '';
  _cls = 'srt-corner';


  return h('a',{class:common_class + _cls},'中文字幕');
}

function checkSrt(data){
  return data.tags.includes('中文字幕');
}

const viewDetails = async (data) => {
  movie_detail_data.value = data;
  await nextTick();
  movie_detail_show.value = true;
}

const sortNameMap = {
  created_at:"最近更新",
  releasedate: '发行日期',
  random: '随机显示'
}

/*下面的方法涉及数据查询 */
function prePage(){
  let page = currentPage.value - 1;
  if(page < 1){
    return;
  }
  currentPage.value -= 1;
  setUrlParams({page:page});
  requestMovieData();
}

function filterMovie(type){
  hideDropdown();
  if(filters.value !== type){
    currentPage.value = 1;
  }
  filters.value = type;

  requestMovieData();
}

function nextPage(){
  let page = currentPage.value + 1;
  if(page > totalPages.value){
    return;
  }
  currentPage.value += 1;
  setUrlParams({page:page});
  requestMovieData();
}

function setCurrentPage(param){
  let page = param.currentTarget.getAttribute('data-page');
  page = parseInt(page);
  currentPage.value = page;
  setUrlParams({page:page});
  requestMovieData();
}

function sortMovies(type){

  hideDropdown();

  if(type === 'releasedate' ){
    let sv = sortOrder.value;
    sortOrder.value = sv === 'DESC' ? 'ASC' : 'DESC';
  }

  // console.log(type, sortOrder.value)
  sortBy.value = type;
  requestMovieData();

}

function onInputEnter(){
  if(!searchInput.value || !searchInput.value.trim()){
    return;
  }
  let _value = searchInput.value;
  resetParams();
  searchInput.value = _value;
  setUrlParams({search: searchInput.value});
  requestMovieData();
}

function topSearch(type){
  resetParams();
  hideDropdown();

  switch (type){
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
function onDetailClose(){
  movie_detail_show.value = false;
}

const setting_show = ref(false);
provide('onSettingClose', onSettingClose);
function onSettingClose(){
  setting_show.value = false;
}

function showSetting(){
  setting_show.value = true;
}

function resetParams(){
  searchInput.value = '';
  currentPage.value = 1;
  filters.value = 'all';
  setUrlParams({search:''});
  unc_type.value = '';
  suren_tag.value = '';

  director.value = '';
  maker.value = '';
  publisher.value = '';
  year.value = 0;
  actor.value = '';
  tag.value = '';
}


function onDetailSearch(type, value){
  resetParams();
  switch (type){
    case 'director':
      director.value = value;
      break;
    case 'publisher':
      publisher.value = value;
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
  //topSearch(null);
}
async function onPlayMovie(mv){
  //testVideo
  const testVideo = 'G:\\pic_backup\\朋友游戏R4.Tomodachi.Game.R4.S01E01.2022.Amazon.WEB-DL.1080p.H264.DDP-HDCTV.mkv';
  const videoPaths = getFullVideoPaths(mv);
  // console.log(videoPaths);
  await getMPV().createWindow({
    videoPaths: videoPaths,
  });

  eventBus.emit(UPDATE_PLAYLIST);
}

async function onRemoveFavorite(){
  const elCfg = await getElectronConfig();
  favoriteList.value = elCfg.favoriteList;
}

onBeforeUnmount(() => {
  bus.off(DATABASE_CLEARED, requestMovieData);
  bus.off(SCAN_FINISHED, requestMovieData);
  bus.off(REMOVE_FAVORITE, onRemoveFavorite);
});

function closeWindow(){
  getElectronAPI().closeWindow();
}
function minWindow(){
  getElectronAPI().minWindow();
}
function maxWindow(){
  getElectronAPI().maxWindow();
}
function showPersonCenter(){
  personCenterVisible.value = true;
}
provide('onPersonClose', onPersonClose);
function onPersonClose(){
  personCenterVisible.value = false;
}


function hideOption(){
  optionVisible.value = false;
}

function showOption(){
  optionVisible.value = true;
}

provide('onActorClose', hideActorView);
function hideActorView(){
  actorVisible.value = false;
}
function showActorView(){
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
async function restoreVideoWindow(){
  if(restoreVideoId){
    const ok = await getElectronAPI().restoreVideoWindow(restoreVideoId);
    if (ok) {
      btnRestoreVideoVisible.value = false;
    }
  }
}
</script>

<template>
  <MovieDetails v-model="movie_detail_show" :movie_data="movie_detail_data"
                @close-click="onDetailClose" @search-click="onDetailSearch"></MovieDetails>
  <Setting v-model="setting_show"/>
  <PersonCenter v-model="personCenterVisible"/>
  <AppOptions v-model="optionVisible" :onHide="hideOption"
              :detailSearch="onDetailSearch"
              :topSearch="topSearch"
              :showActor="showActorView"/>
  <ActorListView v-model="actorVisible" @search-click="onDetailSearch"/>
  <div class="relative app-container">

    <TopToolbar/>
    <div class="nav-c z-max w-full bg-gradient-to-b from-darkest" >
      <div class="app-tt-c flex justify-between items-center px-4">


        <nav class="flex space-x-4 items-center home-top-right">
          <div @click='showPersonCenter' class="relative app-btn topp top-person top-person-set commom-btn">
            <svg t="1762059403275" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="9919" width="32" height="32"><path d="M788.8 288c0 153.6-123.2 276.8-276.8 276.8S235.2 441.6 235.2 288 358.4 12.8 512 12.8 788.8 134.4 788.8 288zM864 1012.8H136c-32 0-46.4-24-46.4-56 0-190.4 139.2-340.8 324.8-340.8h171.2c185.6 0 347.2 152 347.2 342.4v-3.2c1.6 32-36.8 56-68.8 57.6z" fill="#ffffff" p-id="9920"></path></svg>
          </div>
          <div @click.prevent="showSetting" class="relative app-btn topp top-set top-person-set commom-btn">
            <svg t="1762059433170" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="11023" width="32" height="32"><path d="M890.53893 559.569946c2.114575-16.294021 3.482653-32.587042 3.482653-49.999309 0-17.288351-1.61691-33.582371-3.482653-49.999309l107.461589-84.078346c9.701463-7.587887 12.313703-21.393584 6.094893-32.588041l-101.864361-176.241244c-6.094893-11.192458-19.90059-15.297692-31.094048-11.192458l-126.864515 50.993639c-26.492149-20.397256-55.098873-37.187942-86.068005-49.999309L638.801558 21.392585C637.185646 9.079882 626.612771 0 613.802403 0H409.948765c-12.686452 0-23.384243 9.203798-25.000154 21.392585l-19.402926 135.072984c-31.094048 12.686452-59.575856 30.099718-86.068005 49.999309l-126.864515-50.994638c-11.815039-4.601899-24.999155 0-31.094048 11.194457L19.655755 342.90594c-6.715475 11.193458-3.481654 24.999155 6.094893 32.587042l107.46159 84.078346c-2.114575 16.293021-3.482653 33.083707-3.482653 49.999309 0 16.914602 1.61691 33.581372 3.482653 49.999309L25.626732 643.648292C15.92427 651.235179 13.313029 665.040877 19.531839 676.234334l101.864361 176.241244c6.093894 11.194457 19.90059 15.298691 31.094048 11.194457l126.864515-50.995638c26.492149 20.398255 55.097874 37.18994 86.068005 50.000309l19.401926 135.072984c1.61691 12.188787 12.189786 21.392585 25.000154 21.392585h203.852639c12.686452 0 23.383244-9.203798 25.000154-21.392585l19.401926-135.072984c31.094048-12.686452 59.576855-30.099718 86.069005-49.99931l126.864515 50.994639c11.815039 4.601899 24.999155 0 31.093049-11.194457L1003.970496 676.234334c6.094893-11.193458 3.482653-24.999155-6.093893-32.586042l-107.337673-84.078346zM511.938042 688.050372c-98.381708 0-178.355819-79.974111-178.355819-178.355819s79.974111-178.355819 178.355819-178.355818S690.293861 411.312846 690.293861 509.694553s-79.974111 178.355819-178.355819 178.355819z m0 0" fill="#ffffff" p-id="11024"></path></svg>
          </div>
        </nav>

      </div>
    </div>

    <div class="flex flex-col justify-center content-center text-center py-16">


<!--    </div>-->
    <MediaGridPage/>
    <!-- 列表 过滤条-->
    <div class="content-with-search px-4 mx-auto">
      <!--过滤条-->
      <div class="flex justify-between mb-6">
        <div class="relative">
          <a @click="showDropdown = 'filters'" href="javascript:void(0)" class="text-nord6 group inline-flex
          items-center text-base leading-6 font-medium hover:text-primary focus:outline-none">
            <span>显示: {{filtersMap[filters]}}</span>
            <svg v-show="showDropdown !== 'filters'" class="ml-1 h-5 w-5 text-nord6
            group-hover:text-primary" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"
                 aria-hidden="true">
              <path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd"></path>
            </svg>
            <svg v-show="showDropdown === 'filters'" class="ml-1 h-5 w-5 text-nord6 group-hover:text-primary"
                 xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"
                 aria-hidden="true" style="display: none;">
              <path fill-rule="evenodd" d="M14.707 12.707a1 1 0 01-1.414 0L10 9.414l-3.293 3.293a1 1 0 01-1.414-1.414l4-4a1 1 0 011.414 0l4 4a1 1 0 010 1.414z" clip-rule="evenodd"></path>
            </svg>
          </a>
          <div v-if="showDropdown === 'filters'" v-click-outside="hideDropdown"
               class="left-0 z-max origin-top-right absolute mt-2 w-56 rounded-md shadow-lg">
            <div class="rounded-md text-nord0 bg-nord5 shadow-xs">

              <div class="py-1">
                <a @click="filterMovie('single')" href="javascript:void(0)"
                   class="text-nord0 block px-4 py-2 text-sm leading-5 hover:bg-nord4">
                  单体作品
                </a>
                <a @click="filterMovie('multiple')" href="javascript:void(0)"
                   class="text-nord0 block px-4 py-2 text-sm leading-5 hover:bg-nord4">
                  多人作品
                </a>
                <a @click="filterMovie('srt')" href="javascript:void(0)"
                   class="text-nord0 block px-4 py-2 text-sm leading-5 hover:bg-nord4">
                  中文字幕
                </a>
              </div>
            </div>
          </div>
        </div>
        <div class="relative">
          <a @click.prevent="showDropdown = 'sort'" href="javascript:void(0)" class="text-nord6 group inline-flex
          items-center text-base leading-6 font-medium hover:text-primary focus:outline-none">
            <span>排序：{{sortNameMap[sortBy]}}</span>
            <svg v-show="showDropdown !== 'sort'" class="ml-1 h-5 w-5 text-nord6 group-hover:text-primary" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd"></path></svg>
            <svg v-show="showDropdown === 'sort'" class="ml-1 h-5 w-5 text-nord6 group-hover:text-primary" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" style="display: none;"><path fill-rule="evenodd" d="M14.707 12.707a1 1 0 01-1.414 0L10 9.414l-3.293 3.293a1 1 0 01-1.414-1.414l4-4a1 1 0 011.414 0l4 4a1 1 0 010 1.414z" clip-rule="evenodd"></path></svg>
          </a>
          <div v-if="showDropdown === 'sort'" v-click-outside="hideDropdown"
               class="right-0 z-max origin-top-right absolute mt-2 w-56 rounded-md shadow-lg"
          >
            <div class="rounded-md text-nord0 bg-nord5 shadow-xs">
              <div class="py-1">
                <a @click.prevent="sortMovies('created_at')" href="javascript:void(0)" class="text-nord0 block px-4 py-2 text-sm leading-5 hover:bg-nord4">最近更新</a>
                <a @click.prevent="sortMovies('releasedate')" href="javascript:void(0)"  class="text-nord0 block px-4 py-2 text-sm leading-5 hover:bg-nord4">发行日期({{sortOrder === 'DESC' ? '从旧到新' : '从新到旧'}})</a>
                <a @click.prevent="sortMovies('random')" href="javascript:void(0)" class="text-nord0 block px-4 py-2 text-sm leading-5 hover:bg-nord4">随机显示</a>
              </div>
            </div>
          </div>
        </div>
      </div>
      <!--过滤条end-->

      <!--列表正文-->
      <div class="list-scroll">
        <div class="grid md:grid-cols-4 xl:grid-cols-4 xl:grid-cols-5 xl:grid-cols-6 gap-5">
          <div v-for="(mv, index) in movies" :key="index">
            <div class="thumbnail group">
              <div class=" relative aspect-w-16 aspect-h-9 rounded overflow-hidden shadow-lg">
                <a href="javascript:void(0)" :title="mv.title" >
                  <img class="w-full" :key="'img-' + index"
                       :src="getImageUrl(mv.webfanart, mv.serialnumber)" referrerpolicy="no-referrer"/>
                </a>
                <div>
                  <Component :is="getLeftCorner(mv)"></Component>
                </div>

                <div v-if="checkSrt(mv)">
                  <Component :is="getRightCorner(mv)"></Component>
                </div>

                <a @click.prevent="viewDetails(mv)" :title="mv.title">
                  <div class="app-btn-bg">
                    <span title="播放视频" @click.stop="onPlayMovie(mv)" class="time-play-btn absolute">
                      <svg t="1761979187932" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="5216" width="32" height="32"><path d="M510.3 98.2c-229.2 0-415.1 185.8-415.1 415S281 928.3 510.3 928.3s415.1-185.8 415.1-415.1c0-229.2-185.9-415-415.1-415z m163.8 448.1L446.5 679.1c-3.3 1.9-6.7 2.8-10.1 2.8-10.5 0-20.1-8.4-20.1-20.1V396.2c0-11.7 9.6-20.1 20.1-20.1 3.4 0 6.8 0.9 10.1 2.8l227.6 132.8c13.3 7.7 13.3 26.9 0 34.6z" fill="#3259CE" p-id="5217"></path></svg>
                            {{formatSecondsToTime(mv.duration > 100 ? mv.duration : mv.runtime * 60)}}
                    </span>

                    <span class="btn-fav" title="收藏" @click.stop="onAddFavorite(mv)">
                      <svg v-show="!_isFavorite(mv)" t="1763895517467" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="6486" width="32" height="32"><path d="M772.544 938.688a50.24 50.24 0 0 1-21.952-4.736L512 808.64l-238.592 125.312a52.288 52.288 0 0 1-50.24-3.136 47.36 47.36 0 0 1-18.816-45.44l45.504-266.24L56.768 431.168a50.24 50.24 0 0 1-12.544-48.64c6.272-17.152 20.416-29.696 37.696-31.296l266.88-39.168 119.232-241.216a47.296 47.296 0 0 1 42.368-26.624c18.88 0 34.56 9.408 42.432 26.624l119.296 241.28 266.88 39.104c17.216 3.2 32.896 15.68 37.632 31.36a43.968 43.968 0 0 1-12.608 48.576l-193.024 187.968 45.504 266.24a46.08 46.08 0 0 1-18.816 45.44c-4.736 4.736-14.144 7.872-25.152 7.872zM512 706.816c7.872 0 15.68 1.6 21.952 4.736l175.808 92.416-32.96-195.84a47.296 47.296 0 0 1 14.144-42.24l142.848-139.456-197.76-28.16c-15.744-1.6-28.288-12.544-36.16-25.088L512 196.16l-87.872 178.56a44.032 44.032 0 0 1-36.16 25.088l-197.76 28.16 142.848 139.456a51.968 51.968 0 0 1 14.08 42.24l-32.896 195.84 175.808-92.416A36.096 36.096 0 0 1 512 706.816z" fill="#ffffff" p-id="6487"></path></svg>
                      <svg v-show="_isFavorite(mv)" t="1763895584779" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="6933" id="mx_n_1763895584780" width="32" height="32"><path d="M977.066667 405.333333c-4.266667-17.066667-17.066667-25.6-34.133334-29.866666l-273.066666-38.4-123.733334-247.466667c-8.533333-21.333333-34.133333-29.866667-55.466666-17.066667-8.533333 4.266667-12.8 12.8-17.066667 17.066667L354.133333 332.8l-273.066666 42.666667c-17.066667 0-29.866667 12.8-38.4 29.866666-4.266667 17.066667 0 34.133333 12.8 42.666667L251.733333 640l-46.933333 273.066667c-4.266667 21.333333 12.8 46.933333 34.133333 51.2 8.533333 0 17.066667 0 25.6-4.266667l243.2-128 243.2 128c4.266667 4.266667 12.8 4.266667 21.333334 4.266667s17.066667-4.266667 25.6-8.533334c12.8-8.533333 21.333333-25.6 17.066666-42.666666l-42.666666-273.066667 196.266666-192c12.8-12.8 17.066667-29.866667 8.533334-42.666667z" p-id="6934" fill="#f4ea2a"></path></svg>
                    </span>
                  </div>
                </a>
              </div>
              <div class="my-2 text-sm text-nord4 truncate">
                <!--todo 去掉注释-->
                              <a class="text-secondary group-hover:text-primary" :title="mv.title">
                                {{mv.title}}
                              </a>
              </div>
            </div>
          </div>
        </div>
      </div>
      <!--列表正文end-->

      <!--分页条-->
      <div class="app-pagebar-c">
        <nav class="app-bottom-pagebar flex items-center justify-between mt-6">
          <div class="flex justify-between flex-1 md:hidden">
            <a href="" class="invisible relative inline-flex items-center px-4 py-2 text-sm
          font-medium text-nord4 rounded-lg leading-5 bg-nord2 active:bg-nord1 transition ease-in-out duration-150">
              Previous
            </a>
            <form action="" method="GET" class="relative">
              <input type="hidden" name="sort" value="released_at">
              <input x-ref="currentPage"  type="text" name="page" value="1"
                     class="bg-nord1 appearance-none w-28 border-2 border-nord3
                   rounded-lg px-3 py-2 text-nord4 leading-5 focus:outline-none
                   focus:text-nord9 focus:bg-nord0 focus:ring-0 focus:border-nord9" maxlength="4">
              <div class="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
              <span class="text-gray-500 sm:text-sm" id="price-currency">
                  / 2000
              </span>
              </div>
            </form>
            <a href="" class=" relative inline-flex items-center px-4 py-2 text-sm font-medium
          text-nord4 rounded-lg
          leading-5 bg-nord2 active:bg-nord1 transition ease-in-out duration-150">
              Next
            </a>
          </div>

          <div class="hidden md:flex-1 md:flex md:items-center md:justify-center">
          <span class="relative z-0 inline-flex shadow-sm">
            <a @click="prePage" v-if="hasPreviousPage" href="javascript:void(0)" rel="prev"
               class="relative inline-flex items-center px-2 py-2
               text-sm font-medium text-nord4 rounded-lg leading-5 hover:bg-nord1
               active:bg-nord1 transition ease-in-out duration-150"
               aria-label="pagination.previous">
                  <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                      <path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd"></path>
                  </svg>
            </a>
            <template v-for="page in pageArr" :key="page">
              <span v-if="currentPage === page" aria-current="page">
                <span class="relative inline-flex items-center px-4 py-2 -ml-px
                text-sm font-medium rounded-lg text-nord6 bg-primary cursor-default leading-5">{{page}}</span>
              </span>
              <span v-else-if="page === '...'" aria-disabled="true">
                <span class="relative inline-flex items-center px-4 py-2 -ml-px text-sm font-medium text-nord4 cursor-default leading-5">...</span>
              </span>
              <a @click="setCurrentPage" :data-page="page" v-else href="javascript:void(0)" class="relative inline-flex items-center px-4 py-2 -ml-px
              text-sm font-medium text-nord4 leading-5 rounded-lg
              hover:bg-nord1 focus:z-10 focus:outline-none active:bg-nord1
              transition ease-in-out duration-150" >
                {{page}}
              </a>

              </template>
              <a @click="nextPage" v-if="hasNextPage" href="javascript:void(0)" rel="next" class="relative inline-flex items-center px-2
              py-2 -ml-px text-sm font-medium text-nord4 rounded-lg
              leading-5 hover:bg-nord1 active:bg-nord1 transition
              ease-in-out duration-150" aria-label="Next &amp;raquo;">
                <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                    <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"></path>
                </svg>
              </a>
          </span>
          </div>
        </nav>
      </div>
      <!--分页条end-->
    </div>
    <!-- 列表end-->
    <div v-show="btnRestoreVideoVisible" class="btn-restore-video notify-btn" title="恢复视频窗口" @click="restoreVideoWindow">
      <div class="btn-restore-div1">
        <svg t="1764818209900" class="icon" viewBox="0 0 1029 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="8780" id="mx_n_1764818209900" width="32" height="32"><path d="M413.806023 11.797383q268.00576-53.985849 461.636717 139.068061c23.466533 23.338301 44.432534 48.72832 62.898003 76.170058q27.762319 41.162607 47.125414 86.877465 106.43291 251.848475-44.176069 480.166302-150.480746 228.25371-423.936384 229.664266-273.455638 1.410557-426.308685-225.304364Q-61.808027 571.72425 41.996118 318.785799q103.804145-253.002567 371.874022-306.988416z m402.329222 805.299605q125.667773-125.667773 125.731889-303.397908V513.570847q-0.128232-177.66602-125.731889-303.269676-125.667773-125.667773-303.333792-125.860122-177.730136 0-303.397909 125.667773-125.667773 125.667773-125.731889 303.397909 0 177.794252 125.667773 303.462025 125.667773 125.667773 303.397908 125.667773 177.730136 0.064116 303.397909-125.539541zM384.697264 344.560516c0-21.222466 13.913218-30.006387 30.96813-19.619561L692.455075 494.015403c17.119028 10.450942 17.054912 27.441738 0 37.828564L415.665394 700.790182c-17.119028 10.450942-30.96813 1.667021-30.96813-19.61956v-336.610106z" p-id="8781" fill="#ffffff"></path></svg>
      </div>
      <div>
        <svg t="1764818156439" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="8321" width="32" height="32"><path d="M256 256V64h704v704H768v192H64V256h192z m80 0h432v432h112V144H336v112z m-192 80v544h544V336H144z" fill="#ffffff" p-id="8322"></path></svg>
      </div>

<!--      <div>-->

<!--      </div>-->
    </div>
  </div>

</template>



<style scoped></style>
