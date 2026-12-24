<script setup>
import './play-list.scss'
import {computed, defineComponent, onBeforeUnmount, onMounted, ref} from "vue";
import {getFileName, formatSecondsToTime, getMPV, throttle, getUrlParam} from "../utils/index.js";
import MsgBox from "./MsgBox.vue";
const props = defineProps({
  modelValue: Boolean,
  currentFile: String,
  playList: Array,
  playType: Number,
  onDeleteItem: Function,
  onClearPlayList: Function,
  onOpenFile: Function,
  onSetType:Function,
  onHidePlayList: Function,
  onSwitchVideo: Function,
  isFullScreen:Boolean,
});
const visible = computed(() => props.modelValue);
const currentFile = computed(() => props.currentFile);
const playList = computed(() => props.playList);
const onDelete = computed(() => props.onDeleteItem);
const onClearPlayList = computed(() => props.onClearPlayList);
const playType = computed(() => props.playType);
const isFullScreen = computed(() => props.isFullScreen);
function setPlayType(type){
  // playType.value = type;
  props.onSetType && props.onSetType(type);
}
const iconMap = {
  icon1 : {template:`<svg t="1762413137288" class="pl-single-svg" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="41672" width="32" height="32"><path d="M845.8752 295.8336V512a35.84 35.84 0 0 0 71.68 0V295.8336q0-78.4384-55.5008-133.9392-55.4496-55.5008-133.9392-55.5008H294.912q-78.4384 0-133.9392 55.5008T105.4208 295.8336v432.3328q0 78.4384 55.5008 133.9392t133.9392 55.5008H511.488a35.84 35.84 0 0 0 0-71.68H294.912q-48.8448 0-83.3024-34.5088-34.5088-34.5088-34.5088-83.2512V295.8336q0-48.7424 34.5088-83.2512 34.4576-34.5088 83.2512-34.5088h433.2544q48.7936 0 83.2512 34.5088 34.5088 34.5088 34.5088 83.2512zM295.936 420.352a35.84 35.84 0 0 0 35.84 35.84h358.4a35.84 35.84 0 1 0 0-71.68h-358.4a35.84 35.84 0 0 0-35.84 35.84z m358.2464 485.9904q-46.4384-24.4736-46.4384-77.0048V648.704q0-51.5072 45.1072-76.288 45.1584-24.7808 88.576 2.816l136.8576 86.9376q39.5264 25.1392 40.3456 71.9872 0.768 46.7968-37.888 73.3184L743.936 901.12q-43.3152 29.696-89.8048 5.2224z m25.2416-257.6896v180.736q0 9.216 8.192 13.568 8.192 4.3008 15.872-0.9216l136.7552-93.7472q6.8608-4.7104 6.656-12.9536-0.1024-8.2432-7.0656-12.6976l-136.8064-86.9376q-7.68-4.864-15.6672-0.512-7.936 4.4032-7.936 13.4656z" p-id="41673" fill="#aaaaaa"></path></svg>`},
  icon2 : {template:`<svg t="1762413835323" class="pl-seq-svg" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="85001" width="32" height="32"><path d="M79.36 135.68c0-15.36 10.24-20.48 23.04-12.8l161.28 92.16c12.8 7.68 12.8 17.92 0 25.6L102.4 332.8c-12.8 7.68-23.04 2.56-23.04-12.8V135.68z m865.28 87.04v15.36c0 15.36-12.8 28.16-28.16 28.16h-512c-15.36 0-28.16-12.8-28.16-28.16v-15.36c0-15.36 12.8-28.16 28.16-28.16h512c15.36 0 28.16 10.24 28.16 28.16z m0 322.56v15.36c0 15.36-12.8 28.16-28.16 28.16H107.52c-15.36 0-28.16-12.8-28.16-28.16v-15.36c0-15.36 12.8-28.16 28.16-28.16h811.52c12.8 0 25.6 12.8 25.6 28.16z m0 322.56v15.36c0 15.36-12.8 28.16-28.16 28.16H107.52c-15.36 0-28.16-12.8-28.16-28.16v-15.36c0-15.36 12.8-28.16 28.16-28.16h811.52c12.8 0 25.6 12.8 25.6 28.16z" p-id="85002" fill="#aaaaaa"></path></svg>`},
  icon3 : {template:`<svg t="1762414765948" class="pl-list-cir-svg" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="95892" width="32" height="32"><path d="M358.4 550.4a25.6 25.6 0 1 1 0-51.2h307.2a25.6 25.6 0 1 1 0 51.2H358.4zM358.4 704a25.6 25.6 0 1 1 0-51.2h307.2a25.6 25.6 0 1 1 0 51.2H358.4zM358.4 384a25.6 25.6 0 0 1 0-51.2h307.2a25.6 25.6 0 1 1 0 51.2H358.4z" fill="#aaaaaa" p-id="95893"></path><path d="M915.968 456.8064A908.4928 908.4928 0 0 1 919.7056 512l-34.9696-11.6736L766.1056 460.8l-47.616-18.8416a51.2 51.2 0 0 1 63.7952-29.696l78.6432 26.1632a358.5024 358.5024 0 0 0-604.8768-179.2L204.8 238.848a409.7024 409.7024 0 0 1 711.168 217.856zM106.0864 567.1936A908.4928 908.4928 0 0 1 102.4 512l35.0208 11.6736L256 563.2l47.616 18.8416a51.2 51.2 0 0 1-63.7952 29.696l-78.6432-26.1632a358.5024 358.5024 0 0 0 604.8768 179.2l51.2 20.3264a409.7024 409.7024 0 0 1-711.168-217.856z" fill="#aaaaaa" p-id="95894"></path></svg>`},
  icon4 : {template:`<svg t="1762413504278" class="pl-single-cir-svg" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="51156" width="32" height="32"><path d="M301.258667 832l62.698666 62.709333a32 32 0 1 1-45.248 45.248l-117.333333-117.333333a32 32 0 0 1 0-45.248l117.333333-117.333333a32 32 0 1 1 45.248 45.248L301.258667 768h471.317333A102.090667 102.090667 0 0 0 874.666667 665.909333V586.666667a32 32 0 0 1 64 0v79.242666C938.666667 757.642667 864.298667 832 772.576 832H301.258667z m250.816-640l-62.698667-62.709333A32 32 0 1 1 534.613333 84.053333l117.333334 117.333334a32 32 0 0 1 0 45.248l-117.333334 117.333333a32 32 0 1 1-45.248-45.248L552.074667 256H251.424A102.090667 102.090667 0 0 0 149.333333 358.090667V522.666667a32 32 0 0 1-64 0V358.090667C85.333333 266.357333 159.701333 192 251.424 192h300.650667zM874.666667 158.133333l-49.386667 35.242667a32 32 0 1 1-37.173333-52.106667l99.978666-71.317333C909.269333 54.826667 938.666667 69.973333 938.666667 96v261.333333a32 32 0 0 1-64 0V158.133333z" fill="#aaaaaa" p-id="51157"></path></svg>`},
  icon5 : {template:`<svg t="1762414282056" class="pl-random-svg" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="93905" width="32" height="32"><path d="M43.67 800.45C19.83 800.45 0 780.96 0 757.13c0-24.18 19.83-43.67 43.67-43.67H156.7c59.47 0 128.81-77.11 200.34-168.79l12.69 16.75c14.26 18.26 27.86 36.52 41.5 54.47-80.51 100.97-162.88 184.56-254.53 184.56H43.67z m972.6-520.82l-71.85 71.88v0.29l-71.82 71.85c-10.26 9.92-26.64 9.92-37.18 0-5.57-5.6-8.03-13.32-7.43-20.43v-98.48H721.16c-59.44 0-128.49 77.11-200.34 168.73l-12.37-16.69c-14.26-18.26-27.89-36.52-42.13-54.51 81.14-100.94 163.5-184.84 254.84-184.84h106.83V117.39c0-14.23 11.77-26.32 26.04-26.32 7.09 0 14.23 3.4 18.58 7.74l71.82 72.13 71.85 71.53c10.2 10.55 10.2 26.95 0.63 37.15h-0.64v0.01z m-55.13-18.58c-27.26-26.64-54.19-53.87-81.14-80.82v161.64c26.95-26.95 53.87-53.58 81.14-80.82z m55.13 514.34h0.63c9.57-10.23 9.57-26.95-0.63-36.87l-71.85-71.82-71.82-71.85c-4.34-4.94-11.49-8.03-18.58-8.03-14.26 0-26.04 11.77-26.04 26.01v100.63H721.15c-72.76 0-160.07-115.52-247.38-230.69C372.81 350.24 272.5 217.41 156.7 217.41H43.67C19.83 217.41 0 237.22 0 261.05c0 24.18 19.83 43.67 43.67 43.67H156.7c72.79 0 160.39 115.52 247.69 230.66 100.66 132.55 201.28 265.07 316.77 265.07h106.83v98.45c-0.6 7.46 1.86 14.89 7.43 20.46 10.55 10.2 26.92 10.2 37.18 0l71.82-72.16 71.85-71.81z m-55.13-18.26c-27.26 26.61-54.19 53.56-81.14 81.11V675.99l27.55 27.86 53.59 53.28z" fill="#aaaaaa" p-id="93906"></path></svg>`}
}
const currentIcon = computed(() => {
  switch (playType.value) {
    case 1:
      return iconMap.icon1;
    case 2:
      return iconMap.icon2;
    case 3:
      return iconMap.icon3;
    case 4:
      return iconMap.icon4;
    case 5:
      return iconMap.icon5;
  }
})
const titleTips = ['单个播放','顺序播放','列表循环','单个循环','随机播放'];
const titleTip = computed(() => {return titleTips[playType.value-1];});
const playTypeListVisible = ref(false);
const selectItemData = ref({});
const msgboxVisible = ref(false);

onMounted(async () => {
  window.addEventListener('click', hidePlayTypeList);
});
onBeforeUnmount(() => {
  window.removeEventListener('click', hidePlayTypeList);
});

function hidePlayTypeList(){
  playTypeListVisible.value = false;
}
function togglePlayTypeList(e){
  e.stopPropagation();
  playTypeListVisible.value = !playTypeListVisible.value;
}

function onSelectItem(value){
  selectItemData.value = value;
  // console.log(value)
  if (props.onSwitchVideo) {
    props.onSwitchVideo(value.filePath);
  } else {
    getMPV().switchVideo(value.filePath);
  }
  hidePlayList();
}
// const onSelectItem = throttle(selectItem, 500, true);

function deleteItem(value){
  onDelete.value && onDelete.value(value);
}

function clearPlayList(){
  if(!playList.value || !playList.value.length) return;
  msgboxVisible.value = true;
}

function handleMsgBoxClick(type){
  msgboxVisible.value = false;
  // console.log(type);
  if(type === 1){
    onClearPlayList.value && onClearPlayList.value();
    // getMPV().clearPlayList();
  }
}

function openFile(){
  props.onOpenFile && props.onOpenFile();
}

let isHiding = false;
async function hidePlayList(){
  // isHiding = true;
  // await new Promise(resolve => setTimeout(resolve, 3000));
  // if(!isHiding) return;
  props.onHidePlayList && props.onHidePlayList();
}

function cancelHide(){
  isHiding = false;
}
//@mouseleave="hidePlayList" @mouseenter="cancelHide"
</script>

<template>
<!--  <Transition name="fade-volume-tip">-->
  <MsgBox :visible="msgboxVisible" :options="{title:'提示',msg:'你确定要清空播放列表吗？',onClick:handleMsgBoxClick}"></MsgBox>
  <Transition name="fade-pl">
    <div v-if="visible" class="pl-overlay" :class="{active:isFullScreen}" @click="hidePlayList"></div>
  </Transition>
  <Transition name="sidebar">
    <div class="pl-container sidebar" :class="{active:isFullScreen}" v-if="visible" >
      <div class="pl-header">
        <div class="pl-header-left">
          <div class="pl-btn" title="关闭" @click="hidePlayList"><i class="fa-solid fa-xmark"></i></div>
        </div>
        <div class="pl-header-right">
          <div class="pl-btn" @click="togglePlayTypeList"><div class="pl-single-play current-icon" :title="titleTip"><component :is="currentIcon"/></div></div>
          <div class="pl-btn" title="添加文件" @click="openFile"><svg t="1762411283253" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="8616" width="32" height="32"><path d="M480 480V128a31.146667 31.146667 0 0 1 8.96-23.04 31.146667 31.146667 0 0 1 23.04-8.96 31.146667 31.146667 0 0 1 23.04 8.96c5.973333 6.016 8.96 13.696 8.96 23.04v352H896a31.146667 31.146667 0 0 1 23.04 8.96c5.973333 6.016 8.96 13.696 8.96 23.04a31.146667 31.146667 0 0 1-8.96 23.04 31.146667 31.146667 0 0 1-23.04 8.96h-352V896a31.146667 31.146667 0 0 1-8.96 23.04 31.146667 31.146667 0 0 1-23.04 8.96 31.146667 31.146667 0 0 1-23.04-8.96 31.146667 31.146667 0 0 1-8.96-23.04v-352H128a31.146667 31.146667 0 0 1-23.04-8.96 31.146667 31.146667 0 0 1-8.96-23.04 31.146667 31.146667 0 0 1 8.96-23.04 31.146667 31.146667 0 0 1 23.04-8.96h352z" fill="#aaaaaa" fill-opacity=".96" p-id="8617"></path></svg></div>
          <div class="pl-btn" title="清空列表" @click="clearPlayList"><svg t="1762411135917" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="7527" width="32" height="32"><path d="M430.873239 764.394366V349.746479c0-14.422535-10.816901-21.633803-21.633802-21.633803s-21.633803 10.816901-21.633803 21.633803v411.042253c0 14.422535 10.816901 21.633803 21.633803 21.633803s21.633803-7.211268 21.633802-18.028169z m393.014085 158.647888c0 25.239437-21.633803 46.873239-46.873239 46.873239h-504.788733c-25.239437 0-46.873239-21.633803-46.873239-46.873239V349.746479c0-14.422535-10.816901-21.633803-21.633803-21.633803s-21.633803 7.211268-21.633803 21.633803v573.295775c0 50.478873 39.661972 90.140845 90.140845 90.140845h504.788733c50.478873 0 90.140845-39.661972 90.140845-90.140845V349.746479c0-14.422535-10.816901-21.633803-21.633803-21.633803-14.422535 0-21.633803 10.816901-21.633803 21.633803v573.295775z m137.014084-731.943662h-158.647887V97.352113c0-50.478873-39.661972-90.140845-90.140845-90.140845H340.732394C290.253521 7.211268 250.591549 46.873239 250.591549 97.352113v90.140845H88.338028c-14.422535 3.605634-21.633803 10.816901-21.633803 25.239436 0 14.422535 10.816901 21.633803 21.633803 21.633803h872.56338c14.422535 0 21.633803-10.816901 21.633803-21.633803 0-14.422535-10.816901-21.633803-21.633803-21.633802z m-209.12676 0H293.859155V97.352113c0-25.239437 21.633803-46.873239 46.873239-46.87324h367.774648c25.239437 0 46.873239 21.633803 46.87324 46.87324v93.746479z m-90.140845 573.295774V349.746479c0-14.422535-10.816901-21.633803-21.633803-21.633803-14.422535 0-21.633803 10.816901-21.633803 21.633803v411.042253c0 14.422535 10.816901 21.633803 21.633803 21.633803 10.816901 3.605634 21.633803-7.211268 21.633803-18.028169z m0 0" fill="#aaaaaa" p-id="7528"></path></svg></div>
        </div>
      </div>
      <div class="pl-list-container">
        <div v-for="(item,idx) in playList" class="pl-list-item" :class="{active:item.filePath===currentFile}" :data-filepath="item.filePath" :key="idx" @dblclick="onSelectItem(item)">
          <div class="pl-list-filename">{{getFileName(item.filePath)}}</div>
          <div class="pl-list-duration">{{formatSecondsToTime(item.duration)}}</div>
          <div class="pl-list-delete" @click="deleteItem(item)"><i class="fa-solid fa-xmark"></i></div>
        </div>
      </div>

      <div class="pl-type-list" v-if="playTypeListVisible">
        <div class="pl-single-play pl-single-item" :class="{active: playType === 1}" @click="setPlayType(1)">
<!--          <div><svg t="1762413137288" class="pl-single-svg" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="41672" width="32" height="32"><path d="M845.8752 295.8336V512a35.84 35.84 0 0 0 71.68 0V295.8336q0-78.4384-55.5008-133.9392-55.4496-55.5008-133.9392-55.5008H294.912q-78.4384 0-133.9392 55.5008T105.4208 295.8336v432.3328q0 78.4384 55.5008 133.9392t133.9392 55.5008H511.488a35.84 35.84 0 0 0 0-71.68H294.912q-48.8448 0-83.3024-34.5088-34.5088-34.5088-34.5088-83.2512V295.8336q0-48.7424 34.5088-83.2512 34.4576-34.5088 83.2512-34.5088h433.2544q48.7936 0 83.2512 34.5088 34.5088 34.5088 34.5088 83.2512zM295.936 420.352a35.84 35.84 0 0 0 35.84 35.84h358.4a35.84 35.84 0 1 0 0-71.68h-358.4a35.84 35.84 0 0 0-35.84 35.84z m358.2464 485.9904q-46.4384-24.4736-46.4384-77.0048V648.704q0-51.5072 45.1072-76.288 45.1584-24.7808 88.576 2.816l136.8576 86.9376q39.5264 25.1392 40.3456 71.9872 0.768 46.7968-37.888 73.3184L743.936 901.12q-43.3152 29.696-89.8048 5.2224z m25.2416-257.6896v180.736q0 9.216 8.192 13.568 8.192 4.3008 15.872-0.9216l136.7552-93.7472q6.8608-4.7104 6.656-12.9536-0.1024-8.2432-7.0656-12.6976l-136.8064-86.9376q-7.68-4.864-15.6672-0.512-7.936 4.4032-7.936 13.4656z" p-id="41673" fill="#aaaaaa"></path></svg></div>-->
          <div><component :is="iconMap.icon1"/></div>
          <div>{{titleTips[0]}}</div>
        </div>
        <div class="pl-single-play pl-single-item pl-seq-item" :class="{active: playType === 2}" @click="setPlayType(2)">
          <div><component :is="iconMap.icon2"/></div>
          <div>{{titleTips[1]}}</div>
        </div>
        <div class="pl-single-play pl-single-item pl-list-cir" :class="{active: playType === 3}" @click="setPlayType(3)">
          <div><component :is="iconMap.icon3"/></div>
          <div>{{titleTips[2]}}</div>
        </div>
        <div class="pl-single-play pl-single-item" :class="{active: playType === 4}" @click="setPlayType(4)">
          <div><component :is="iconMap.icon4"/></div>
          <div>{{titleTips[3]}}</div>
        </div>
        <div class="pl-single-play pl-single-item" :class="{active: playType === 5}" @click="setPlayType(5)">
          <div><component :is="iconMap.icon5"/></div>
          <div>{{titleTips[4]}}</div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>

</style>