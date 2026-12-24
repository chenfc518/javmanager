<script setup>
import './app-options.scss'
import {computed, onMounted} from "vue";

const props = defineProps({
  modelValue: Boolean,
  onHide: Function,
  topSearch: Function,
  showActor: Function,
  detailSearch: Function,
});

const visible = computed(() => props.modelValue);

function hideOption(){
  props.onHide && props.onHide();
}

function topSearch(type){
  props.topSearch(type);
  hideOption();
}

function showActor(){
  props.showActor && props.showActor();
  hideOption();
}

const years = computed(() => {
  const currentYear = new Date().getFullYear();
  const arr = [];
  for(let i = currentYear;i>=2000;i--){
    arr.push(i);
  }
  return arr;
});

onMounted(async () => {
  // const result = await fetch('https://github.com/gfriends/gfriends/Filetree.json');
  // console.log(result);
});

function clickYear(year){
  props.detailSearch('year', year);
  hideOption();
}

</script>

<template>
  <Transition name="fade-ao">
    <div v-if="visible" class="ao-overlay" @click="hideOption"></div>
  </Transition>
  <Transition name="ao-sidebar">
    <div class="ao-container ao-sidebar common-scrollbar option-scroll" v-show="visible">

      <div class="">
        <div class="option-item">
          <a class="app-btn" @click.prevent="topSearch('all')" href="javascript:void(0)">全部</a>
        </div>

        <div class="option-item">
          <a class="app-btn" @click.prevent="topSearch('srt')" href="javascript:void(0)" >中文字幕</a>
        </div>

        <div class="option-item">
          <a class="app-btn" @click.prevent="topSearch('has')" href="javascript:void(0)">有码</a>
        </div>

        <div class="option-item">
          <a>无码影片</a>
          <div class="option-item-1">
            <a class="app-btn" @click.prevent="topSearch('unc')" href="javascript:void(0)">无码流出</a>
            <a class="app-btn" @click.prevent="topSearch('fc2')" href="javascript:void(0)">FC2</a>
            <a class="app-btn" @click.prevent="topSearch('heyzo')" href="javascript:void(0)">HEYZO</a>
            <a class="app-btn" @click.prevent="topSearch('tokyo')" href="javascript:void(0)">东京热</a>
          </div>
        </div>

        <div class="option-item">
          <a>素人</a>
          <div class="option-item-1">
            <a class="app-btn" @click.prevent="topSearch('SIRO')" href="javascript:void(0)" >SIRO</a>
            <a class="app-btn" @click.prevent="topSearch('LUXU')" href="javascript:void(0)" >LUXU</a>
            <a class="app-btn" @click.prevent="topSearch('GANA')" href="javascript:void(0)" >GANA</a>
            <a class="app-btn" @click.prevent="topSearch('MIUM')" href="javascript:void(0)" >PRESTIGE PREMIUM</a>
            <!--                  <a href="javascript:void(0)" class="text-nord0 block px-4 py-2 text-sm leading-5 hover:bg-nord4">S-CUTE</a>-->
            <a class="app-btn" @click.prevent="topSearch('ARA')" href="javascript:void(0)" >ARA</a>
          </div>
        </div>

        <div class="option-item">
          <a class="app-btn" @click="showActor" href="javascript:void(0)">演员</a>
        </div>

        <div class="option-item">
          <a>年份</a>
          <div class="option-item-1">
            <a class="app-btn" v-for="year in years" @click.prevent="clickYear(year)" href="javascript:void(0)" >{{year}}</a>

          </div>
        </div>

      </div>

    </div>
  </Transition>
</template>

<style scoped>

</style>