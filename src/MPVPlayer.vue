<script setup>
import {ref, watch, onMounted, onBeforeUnmount, reactive, computed, Transition} from 'vue';
import './mpv-player.scss'
import './assets/fontawesome/css/all.min.css'
import {
  createCustomRef,
  formatSecondsToTime, getElectronAPI,
  getFileName,
  getMPV,
  getRandomItemNoRepeat,
  getUrlParam,
  throttle
} from "./utils/index.js";
import PlayList from "./components/PlayList.vue";
import RandomPicker from "./utils/RandomPicker.js";
import eventBus, {UPDATE_PLAYLIST} from "./utils/eventBus.js";
import MsgBox from "./components/MsgBox.vue";

const isPlaying = ref(true);
const currentTime = ref(0);
const duration = ref(0);
const volume = createCustomRef(60, (value) => {
  const mediaQuery = window.matchMedia('(max-width: 600px)');
  if (mediaQuery.matches) {
    updateVolumeProgress(false);
  } else {
    updateVolumeProgress(true);
  }

  if(inited){
    volumeTipsVisible.value = true;
  }
});
const shotNotice = ref(false);
const playbackRate = ref(1.0);
const noticeboxVisible = ref(false);
const noticeMsg = ref("");

const isFullScreen = ref(false);
const bottomVisible = ref(false);
const divStyle = reactive({
  width: '0'
});
const volumeProgressStyle = reactive({style: {}});
const playList = createCustomRef([], (value) => {
  randomPicker.setItems(value);
});
const randomPicker = new RandomPicker([]);
let volumeTipsTimer = null;
const volumeTipsVisible = createCustomRef(false, async (value) => {
  if(value){
    if(volumeTipsTimer){
      clearTimeout(volumeTipsTimer);
    }
    volumeTipsTimer = setTimeout(() => {volumeTipsVisible.value = false}, 3000);
  }
});

function checkWidth() {
  if (window.innerWidth <= 600) {
    updateVolumeProgress(false);
  } else {
    updateVolumeProgress(true);
  }
}

function updateVolumeProgress(isLargeScreen){
  let offset = 4;
  const value = volume.value;
  if(value < 1){
    offset = 8;
  }
  if (!isLargeScreen) {
    // let reverse = 100-value;
    volumeProgressStyle.style = {height : `${value}%`};

  } else {
    // console.log('莱西')
    volumeProgressStyle.style = {width:`calc(${value}% + ${offset}px)`};
  }
}
window.addEventListener('resize', checkWidth);
checkWidth();
const pContainer = ref(null);
const progressHandle = ref(null);
const videoFileName = ref('');
const isMute = ref(false);
const rateMenuVisible = ref(false);
const playListVisible = ref(false);
const playType = ref(1);
const playlistCountStyle = computed(() => {
  const count = playList.value.length;
  let style = {};
  if(count <= 0){
    style.display = 'none';
  }else if(count < 10){
    style.fontSize = '7px';
  }else if(count <= 99){
    style.fontSize = '6px';
  }else{
    style.fontSize = '5px';
  }

  return style;
});

const defaultSeek = 5;
let isDragging = false;
let isHeaderDragging = false;
let isBorderDragging = false;
let tempVolume = 0;

const updateStatus = async () => {
  isFullScreen.value = await getMPV().getFullScreen();
};

const toggle = async () => {
  isFullScreen.value = await getMPV().toggleFullScreen();
};

async function handleKeyDown(event) {
  switch (event.key) {
    case 'ArrowLeft':
      rewind();
      break;
    case 'ArrowRight':
      fastForward();
      break;

  }
}

async function handleKeyUp(event) {

  switch (event.key) {
    case ' ':
      console.log(event.key)
      togglePlay();
      break;
    case 'Escape':
      isFullScreen.value = await getMPV().getFullScreen();
      if (isFullScreen.value) {
        await toggle();
      }
      break;
    case 'F11':
      await toggle();
      break;

  }
}

const onHandleKeyDown = throttle(handleKeyDown, defaultSeek + 50, false);

let inited = false;
onMounted(async () => {
  window.addEventListener('keydown', onHandleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  eventBus.on(UPDATE_PLAYLIST, updatePlayList);
  getMPV().onPlaylistUpdated?.(updatePlayList);

  const config = await getMPV().getInitParams();
  playList.value = config.playList;
  isMute.value = config.isMute;
  volume.value = config.volume;
  playbackRate.value = config.playSpeed;
  playType.value = config.playType;
  // console.log(config)
  await updateStatus();

  const has_video = getUrlParam('has_video');
  shotNotice.value = (has_video !== 'yes');

  setTimeout(() => {
    eventBus.emit(UPDATE_PLAYLIST);
  },2000);

  inited = true;
});
onBeforeUnmount(() => {
  stopTimer();
  window.removeEventListener('resize', checkWidth);
  window.removeEventListener('keydown', onHandleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
  eventBus.off(UPDATE_PLAYLIST, updatePlayList);
});
async function updatePlayList(){
  const config = await getMPV().getInitParams();
  playList.value = config.playList;
}
// 切换播放状态
const togglePlay = () => {
  isPlaying.value = !isPlaying.value;
  isPlaying.value ? playVideo() : pauseVideo();
};
// 设置播放速度
const setPlaybackRate = (rate) => {
  playbackRate.value = rate;
  hideRateMenu();
  // console.log('setsppeed', rate);
  getMPV().setSpeed(rate);
};

const closeWindow = () => {
  getMPV().closeVideoWindow();
}
const pauseVideo = () => {
  getMPV().pauseVideo();
  stopTimer();
}
const playVideo = () => {
  getMPV().playVideo();
  startTimer();
}
async function switchVideoByPath(videoPath) {
  let result = await getMPV().switchVideo(videoPath);
  if(!result.success){
    noticeMsg.value = result.error || '切换视频失败！';
    noticeboxVisible.value = true;
    hasMPV.value = false;
  }
}

const fastForward = () => {
  getMPV().fastForward(defaultSeek);
}
const hasMPV = ref(false);
const rewind = () => {
  getMPV().rewind(defaultSeek);
}
let videoTimer = null;
const startTimer = () => {
  stopTimer();
  videoTimer = setInterval(async () => {
    await updatePlaybackStatus();
  },100);
}
const updatePlaybackStatus = async () =>{
  const playStatus = await getMPV().getPlaybackStatus();
  if(playStatus && playStatus.success){
    const data = playStatus.status;
    currentTime.value = data.currentTime;
    duration.value = data.duration;
    isPlaying.value = !data.paused;
    hasMPV.value = !!data.hasMPV;
    videoFileName.value = data.filename;
    // console.log(data)
    checkNextPlay(data);
    updateTimeBar();
  }
}
const showPlayListBtn = ref(false);
let isHandlingEnd = false;
const checkNextPlay = async (data) => {
  if (isHandlingEnd) return;

  const duration = Math.trunc(data.duration);
  const _currentTime = Math.trunc(data.currentTime);

  if(duration > 0 && _currentTime >= duration && data.paused){
    isHandlingEnd = true;
    try {
      switch (playType.value){
        case 1://单个播放，结束视频
            await getMPV().stopVideo();
          break;
        case 2://顺序播放
        case 3://3.列表循环
            let index = playList.value.findIndex(v => v.filePath === videoFileName.value);
            // console.log('GGGGG')
            if(index < 0 || (index >= playList.value.length - 1 && playType.value === 2)){
              await getMPV().stopVideo();
            }else{
              let _index = index + 1;
              if(index >= playList.value.length - 1){
                _index = 0;
              }
              const videoData = playList.value[_index];
              if(videoData && videoData.filePath){
                // await getMPV().switchVideo(videoData.filePath);
                await switchVideoByPath(videoData.filePath);
              }
            }
          break;
        case 4: //4.单个循环
            await getMPV().replay();
          break;
        case 5://5.随机播放
            const videoData = randomPicker.pick();
            if(videoData && videoData.filePath){
              // await getMPV().switchVideo(videoData.filePath);
              await switchVideoByPath(videoData.filePath);
            }
          break;

      }
    } finally {
      isHandlingEnd = false;
    }
  }else if(duration === 0 && _currentTime >= duration && data.paused){
    const playStatus = await getMPV().getPlaybackStatus();
    hasMPV.value = !!playStatus?.status?.hasMPV;
    if(!hasMPV.value){
      currentTime.value = 0;
      shotNotice.value = true;
    }
  }
}
const showVideoFileName = computed(() => {return (getFileName(videoFileName.value) || 'JPV视频播放器')})
const updateTimeBar = () => {
  const _currentTime = currentTime.value;
  const _duration = duration.value;
  divStyle.width = _duration > 0 ? ((_currentTime / _duration) * 100) + '%' : '0%';
}
const noVideoTip = computed(() => {return '这里好空啊，放点视频进来吧～'});

const stopTimer = () => {
  if(videoTimer){
    clearInterval(videoTimer);
    videoTimer = null;
  }
}

if(isPlaying.value){
  setTimeout(() => {
    startTimer();
  },1000)
}
function getProgress(event,refContainer){
  // 获取容器元素
  const container = refContainer.value;
  const rect = container.getBoundingClientRect(); // 获取 div 的位置和尺寸
  let percent = 0;
  if(rect.width > rect.height){
    const offsetX = event.clientX - rect.left;
    percent = offsetX / rect.width;
  }else{
    const offsetY = event.clientY - rect.top;
    percent = 1-offsetY / rect.height;
  }
  // console.log(percent)
  if (percent < 0) percent = 0;
  if (percent > 1) percent = 1;
  // 根据百分比计算视频时间
  return percent;
}
const seekVideo = async (event) => {
  const percent = getProgress(event, pContainer);
  const newTime = percent * duration.value;
  currentTime.value = newTime;
  stopTimer();
  updateTimeBar();
  await getMPV().seekVideo(newTime);
  await new Promise(r => setTimeout(r, 50));
  startTimer();
}

// 鼠标移动时更新进度
function handleMove(event) {
  if (!isDragging) return;
  // getProgress(event, pContainer);

  const percent = getProgress(event, pContainer);
  const newTime = percent * duration.value;
  currentTime.value = newTime;
  stopTimer();
  updateTimeBar();
  getMPV().seekVideo(newTime);
}
const onHandleMove = throttle(handleMove,20);
// 鼠标松开 → 停止拖动
async function stopDrag() {
  isDragging = false;
  progressHandle.value.classList.remove('progress-handle-move');
  window.removeEventListener('mousemove', onHandleMove);
  window.removeEventListener('mouseup', stopDrag);
  await new Promise(r => setTimeout(r, 50));
  startTimer();
}
// 鼠标按下 → 开始拖动
function startDrag(event) {
  isDragging = true;
  progressHandle.value.classList.add('progress-handle-move');
  // 在 window 上监听，确保拖出元素仍能响应
  window.addEventListener('mousemove', onHandleMove);
  window.addEventListener('mouseup', stopDrag);
}
function handleBorderDrag(e) {
  if(!isBorderDragging) return;
  startDragX = e.screenX;
  startDragY = e.screenY;

  if(edge === 'left' || edge === 'right'){
    if(e.movementX === 0){
      return;
    }
  }else if(edge === 'bottom' || edge === 'top'){
    if(e.movementY === 0){
      return;
    }
  }
  getMPV().borderDrag(
      e.movementX,
      e.movementY,
      edge
  );
}
const onhandleBorderDrag = throttle(handleBorderDrag,8);
function stopBorderDrag(){
  if(!isBorderDragging) return;
  isBorderDragging = false;
  getMPV().borderDragEnd();
  window.removeEventListener('mousemove', onhandleBorderDrag);
  window.removeEventListener('mouseup', stopBorderDrag);
}

let startDragX = 0;
let startDragY = 0;
let edge = '';
function startBorderDrag(e, type){
  if(isFullScreen.value) return;
  isBorderDragging = true;
  startDragX = e.screenX;
  startDragY = e.screenY;
  edge = type;
  getMPV().borderDragStart();
  window.addEventListener('mousemove', onhandleBorderDrag);
  window.addEventListener('mouseup', stopBorderDrag);
}

function startTopDrag(e){
  startBorderDrag(e, 'top')
}

function startLeftDrag(e){
  startBorderDrag(e, 'left')
}

function startRightDrag(e){
  startBorderDrag(e, 'right')
}

function startBottomDrag(e){
  startBorderDrag(e, 'bottom')
}


const fullscreenBtnStyle = computed(() => {
  return `fas ${isFullScreen.value ? 'fa-compress' : 'fa-expand'}`;
});

const volumeStyles = computed(() => {
  // fas fa-volume-up
  if(isMute.value){
    return 'fas fa-volume-xmark'
  }else{
    if(volume.value > 50){
      return 'fas fa-volume-up';
    }
    return 'fas fa-volume-down';
  }
});

async function onToggleMute(){
  isMute.value = !isMute.value;
  await getMPV().setMute(isMute.value);
  if(isMute.value){
    volume.value = 0;
  }else{
    volume.value = await getMPV().getVolume();
  }
}

const toggleMute = throttle(onToggleMute,300);
const volumeContainer = ref(null);
function handleVolumeMove(event){
  if(!isDraggingVolume){
    return;
  }
  _setVolume(event);
}
function _setVolume(event){
  if(isMute.value)return;
  const percent = getProgress(event, volumeContainer);
  const newVolume = Math.round(percent * 100);
  volume.value = newVolume;
  getMPV().setVolume(newVolume);
}
const onHandleVolumeMove = throttle(handleVolumeMove,10);
function stopVolumeDrag(){
  window.removeEventListener('mousemove', onHandleVolumeMove);
  window.removeEventListener('mouseup', stopVolumeDrag);
  isDraggingVolume = false;
}

let isDraggingVolume = false;
function startDragVolume(){
  if(isDraggingVolume || isMute.value) return;
  isDraggingVolume = true;
  window.addEventListener('mousemove', onHandleVolumeMove);
  window.addEventListener('mouseup', stopVolumeDrag);
}
function setVolume(event){
  _setVolume(event);
}

function showRateMenu(){
  rateMenuVisible.value = true;
}

let cancelHideRateMenu = false;
async function hideRateMenu(){
  // await new Promise(resolve => setTimeout(resolve, 500));
  // if(!cancelHideRateMenu){
  rateMenuVisible.value = false;
  // }
}

async function onDeleteItem(value){
  let arr = playList.value;
  const newArr = arr.filter(item => item.filePath !== value.filePath);
  playList.value = newArr;
  // console.log(value)
  await getMPV().deleteVideoFromList(value.filePath);
  const playStatus = await getMPV().getPlaybackStatus();
  hasMPV.value = !!playStatus?.status?.hasMPV;
}

async function onClearPlayList(){
  playList.value = [];
  await getMPV().clearPlayList();
  const playStatus = await getMPV().getPlaybackStatus();
  hasMPV.value = !!playStatus?.status?.hasMPV;
}

async function openFile(){
  const result = await getElectronAPI().openFile();
  if (result && result.success) {
    const config = await getMPV().getInitParams();
    playList.value = config.playList;
    videoFileName.value = result.videoPath;
  } else {
  }
}

async function onSetType(type){
  playType.value = type;
  getMPV().setPlayType(type);
}

function showListBtn(){
  showPlayListBtn.value = true;
}

function hideListBtn(){
  showPlayListBtn.value = false;
}

function showPlayList(){
  playListVisible.value = true;
}

function onHidePlayList(){
  playListVisible.value = false;
}

function showBottom(){
  if(isFullScreen.value){
    bottomVisible.value = true;
  }
}
function hideBottom() {
  if(isFullScreen.value){
    bottomVisible.value = false;
  }
}

function closeMsgBox(){
  noticeboxVisible.value = false;
}

function minWindow(){
  getMPV().minWindow();
}

</script>

<template>
  <MsgBox :visible="noticeboxVisible" :options="{title:'提示',msg:noticeMsg,type:2,onClick:closeMsgBox}"></MsgBox>
  <PlayList v-model="playListVisible"
            :play-list="playList"
            :play-type="playType"
            :current-file="videoFileName"
            :onDeleteItem="onDeleteItem"
            :onClearPlayList="onClearPlayList"
            :onOpenFile="openFile"
            :onSetType="onSetType"
            :onHidePlayList="onHidePlayList"
            :onSwitchVideo="switchVideoByPath"
            :isFullScreen="isFullScreen"
  />
  <div class="player">
    <div class="player-header-c">
      <div class="player-header" v-show="!isFullScreen">
        <div class="video-title">{{showVideoFileName}}</div>
        <div class="window-controls">
          <div class="control-btn window-close mpv-window-min" title="最小化" @click.prevent="minWindow"></div>
          <div class="control-btn window-close" title="关闭" @click.prevent="closeWindow"></div>
        </div>
        <Transition name="fade-volume-tip"><div v-if="volumeTipsVisible" class="volume-tips">音量：{{volume}}%</div></Transition>
      </div>
    </div>
    <div v-if="!hasMPV && shotNotice" class="no-video-tip" :class="{active:!hasMPV && shotNotice}">
      <div>{{noVideoTip}}</div>
      <div class="btn-open-folder" @click="openFile">
        <div><svg t="1762590049600" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="6280" width="32" height="32"><path d="M42.666667 768V213.333333a128 128 0 0 1 128-128h167.68l7.936 0.256a128 128 0 0 1 98.986666 57.344h-0.042666l34.304 50.773334 0.256 0.426666 3.2 4.266667a42.666667 42.666667 0 0 0 32.853333 14.933333H853.333333l12.672 0.64A128 128 0 0 1 981.333333 341.333333v426.666667a128 128 0 0 1-128 128H170.666667a128 128 0 0 1-128-128z m320-344.106667c0-49.493333 53.461333-79.701333 95.445333-55.765333l4.053333 2.517333 196.224 130.773334 6.656 5.12a64.042667 64.042667 0 0 1 0 96.298666l-6.656 5.077334-196.224 130.816c-42.538667 28.330667-99.498667-2.133333-99.498666-53.290667v-261.546667z m85.333333 221.696L584.362667 554.666667 448 463.701333v181.888zM128 768a42.666667 42.666667 0 0 0 42.666667 42.666667h682.666666a42.666667 42.666667 0 0 0 42.666667-42.666667V341.333333a42.666667 42.666667 0 0 0-38.442667-42.453333L853.333333 298.666667h-337.066666v-0.042667a128 128 0 0 1-107.477334-57.173333l-34.56-51.157334-0.256-0.426666a42.666667 42.666667 0 0 0-30.336-18.858667L338.346667 170.666667H170.666667a42.666667 42.666667 0 0 0-42.666667 42.666666v554.666667z" p-id="6281" fill="#ffffff"></path></svg></div>
        <div>打开文件</div>
      </div>
    </div>
    <div class="player-controls-c" @mouseover="showBottom" @mouseout="hideBottom">
      <div class="progress-out-container" v-show="!isFullScreen || bottomVisible" :class="{active:!hasMPV}" @click.prevent="seekVideo" ref="pContainer">
        <div class="progress-container">
          <div class="progress-bar" :style="divStyle">
            <div class="progress-handle" ref="progressHandle" @mousedown.prevent="startDrag"></div>
          </div>
        </div>
      </div>
      <div class="player-controls" v-show="!isFullScreen || bottomVisible">
        <div class="control-buttons">
          <div class="left-controls">
            <div class="time-display">
              <div>{{ formatSecondsToTime(currentTime) }}</div>
              <div>/</div>
              <div>{{ formatSecondsToTime(duration) }}</div>
            </div>
          </div>

          <div class="center-controls">
            <div class="control-icon center-control-icon" @click.prevent="rewind">
              <i class="fas fa-step-backward"></i>
            </div>
            <div class="control-icon play-btn" @click="togglePlay">
              <i :class="isPlaying ? 'fas fa-pause' : 'fas fa-play'"></i>
            </div>
            <div class="control-icon center-control-icon" @click.prevent="fastForward">
              <i class="fas fa-step-forward"></i>
            </div>
          </div>

          <div class="right-controls">
            <div class="volume-container">
              <div class="control-icon" @click="toggleMute">
<!--                down low high up off-->
                <i :class="volumeStyles"></i>
              </div>
              <div class="volume-container-min">
                <div class="volume-slider-container" @click.prevent="setVolume">
                  <div class="volume-slider" ref="volumeContainer">
                    <div class="volume-level" :style="volumeProgressStyle.style">
                      <div class="volume-handle" @mousedown="startDragVolume"></div>
                    </div>

                  </div>
                </div>
              </div>
            </div>

            <div class="playback-rate control-icon-rate" @mouseenter="showRateMenu" @mouseleave="hideRateMenu">
              <span>{{ playbackRate }}x</span>
              <div class="rate-menu-container" v-show="rateMenuVisible" @mouseenter.stop="showRateMenu"  @mouseleave.stop="hideRateMenu">
                <div class="rate-menu" >
                  <div class="rate-item" :class="{ active: playbackRate === 6.0 }" @click="setPlaybackRate(6.0)">6.0x</div>
                  <div class="rate-item" :class="{ active: playbackRate === 5.0 }" @click="setPlaybackRate(5.0)">5.0x</div>
                  <div class="rate-item" :class="{ active: playbackRate === 4.0 }" @click="setPlaybackRate(4.0)">4.0x</div>
                  <div class="rate-item" :class="{ active: playbackRate === 3.0 }" @click="setPlaybackRate(3.0)">3.0x</div>
                  <div class="rate-item" :class="{ active: playbackRate === 2.0 }" @click="setPlaybackRate(2.0)">2.0x</div>
                  <div class="rate-item" :class="{ active: playbackRate === 1.5 }" @click="setPlaybackRate(1.5)">1.5x</div>
                  <div class="rate-item" :class="{ active: playbackRate === 1.0 }" @click="setPlaybackRate(1.0)">1.0x</div>
                  <div class="rate-item" :class="{ active: playbackRate === 0.5 }" @click="setPlaybackRate(0.5)">0.5x</div>
                </div>
              </div>
            </div>

            <div class="playlist-btn control-icon" @click="showPlayList">
              <i class="fas fa-list"></i>
              <div class="playlist-count" :style="playlistCountStyle">{{ playList.length }}</div>
            </div>

            <div class="control-icon fullscreen-btn" title="全屏" @click="toggle">
              <i :class="fullscreenBtnStyle"></i>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="resize-border left" @mousedown="startLeftDrag"></div>
    <div class="resize-border right" @mousedown="startRightDrag"></div>
    <div class="resize-border top" :class="{'content-color':isFullScreen}" @mousedown="startTopDrag"></div>
    <div class="resize-border bottom" v-show="!isFullScreen" @mousedown="startBottomDrag"></div>
    <div class="right-show-plbtn" @mouseenter="showListBtn" @mouseleave="hideListBtn">
      <div class="right-playlist-btn" :class="{active:showPlayListBtn}" @click="showPlayList">
        <svg t="1762607030858" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="13390" width="16" height="16"><path d="M700.269 930.666c-14.331 0-27.677-5.512-37.657-15.529l-365.34-365.99c-1.337-1.306-2.38-2.417-3.234-3.607l-2.16-2.723c-10.653-10.703-15.888-23.296-15.888-36.627 0-13.571 5.351-26.26 15.053-35.73l367.853-363.953c9.951-9.813 23.238-15.222 37.401-15.222 13.848 0 26.931 5.25 36.832 14.769 9.841 9.549 15.507 22.867 15.506 36.518 0 13.484-5.365 26.259-15.134 35.969l-331.846 328.283 336.081 336.964c9.607 9.666 14.915 22.296 14.915 35.619 0 13.958-5.673 27.055-15.937 36.876-9.768 9.271-22.734 14.381-36.444 14.381z" fill="#ffffff" p-id="13391"></path></svg>
      </div>
    </div>
  </div>
</template>

<style scoped>

</style>