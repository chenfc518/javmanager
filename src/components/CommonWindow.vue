<script setup>

import {Transition,inject, computed} from "vue";
import "./common-window.scss"
import './scss/fade-bg.scss'

const props = defineProps({
  title:String,
  width:Number,
  id:String,
  height:Number,
  minHeight:Number,
  modelValue:Boolean
});
const onWindowClose = inject(`on${props.id}Close`);
const visible = computed(() => props.modelValue);

const styles = computed(() => {
  let obj = {};
  if(props.width){
    obj.width = props.width + 'px';
  }
  if(props.height){
    obj.height = props.height + 'px';
  }
  if(props.minHeight){
    obj.minHeight = props.minHeight + 'px';
  }

  return obj;
})

function stopClick(e){
  e.stopPropagation();
}

function handleClick(){
  onWindowClose && onWindowClose();
}
</script>

<template>
  <Transition name="fade-bg">
    <div class="movie-details-container" v-show="visible" @click="handleClick">
      <Transition name="pop-window">
        <div class="m-d-content" v-show="visible"  :style="styles" @click.stop="stopClick">
          <div class="md-top-t">
            <div class="md-top-t-title">{{props.title}}</div>
            <div @click="handleClick" class="btn-detail-close">
              <svg t="1761902342259" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="7122" width="48" height="48"><path d="M512 512m-512 0a512 512 0 1 0 1024 0 512 512 0 1 0-1024 0Z" fill="#EF4631" p-id="7123"></path><path d="M733.6 733.6c-16.7 16.7-43.7 16.6-60.2 0.1l-151-151-151 151c-16.6 16.6-43.4 16.6-60.2-0.1-16.7-16.7-16.6-43.7-0.1-60.2l151-151-151-151c-16.6-16.6-16.6-43.4 0.1-60.2 16.7-16.7 43.7-16.6 60.2-0.1l151 151 151-151c16.6-16.6 43.4-16.6 60.2 0.1 16.7 16.7 16.6 43.7 0.1 60.2l-151 151 151 151c16.6 16.6 16.7 43.4-0.1 60.2z" fill="#FFFFFF" p-id="7124"></path></svg>
            </div>
          </div>

          <div class="md-c-details hide-scrollbar">
            <slot></slot>
          </div>
        </div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped>

</style>