<script setup>
import CommonWindow from "./CommonWindow.vue";
import {computed, onMounted, ref, watch} from "vue";
import './actor-listview.scss'
import {getElectronAPI} from "../utils/index.js";

const props = defineProps({
  modelValue:Boolean,
});
const visible = computed(() => props.modelValue);
const emit = defineEmits(['search-click']);
const actors = ref({});

onMounted(async () => {
  // const actorMap = await getElectronAPI().getActors();
  // actors.value = actorMap;
});

function clickActor(name){
  emit('search-click', 'actor', name);
  hideView();
}

watch(visible,async (newValue)=>{
  if(newValue){
    const actorMap = await getElectronAPI().getActors();
    actors.value = actorMap;
  }
})

function hideView(){

}

// const emit = defineEmits(['close-click','search-click']);

</script>

<template>
  <CommonWindow :id="'Actor'" :title="'角色列表'" :width="900" :min-height="700" v-model="visible">
    <div class="actor-list-c common-scrollbar">
      <div class="actor-list ">
        <div class="actor-item app-btn" v-for="(value, key) in actors" :title="key" :key="key" @click="clickActor(key)">
          <img class="actor-head" :src="`file:///${value.head}`" v-img-error="'./images/norole.jpg'"/>
          <div class="actor-name">{{key}}</div>
        </div>
      </div>
    </div>
  </CommonWindow>
</template>

<style scoped>

</style>