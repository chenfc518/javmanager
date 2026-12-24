import { createApp } from 'vue'
// import App from './App.vue'
// 引入 viewer 核心和样式
import 'viewerjs/dist/viewer.css'
import Viewer from 'v-viewer'
import {getMPV, getUrlParam} from "./utils/index.js";

// const {index_type} = await getMPV().getParams();
const urlParams = new URLSearchParams(window.location.search);
const index_type = urlParams.get('index_type'); // 'value1'
const api_url = 'http://127.0.0.1:1101/';
window.jav = {
    api_url: api_url
}

window.get_api_url = function (api){
    return window.jav.api_url + api;
}
window.get_cache_img_url = function (url){
    return `${api_url}cache_images/${url}`;
}

let app_component;
if(index_type === 'mpv_player'){
    app_component = await import('./MPVPlayer.vue');
}else{
    await import('./app.scss');
    app_component = await import('./App.vue');
}

const App = app_component.default;

const app = createApp(App);
app.use(Viewer);

if(index_type === 'mpv_player'){
    // app.config.devtools = false
    window.__VUE_DEVTOOLS_HOST__ = null
}

const clickOutsideDirective = {
    mounted(el, binding) {
        el.__clickOutsideHandler__ = (event) => {
            if (!(el === event.target || el.contains(event.target))) {
                // console.log(el)
                // console.log(binding.value)
                binding.value(event)
            }
        }
        setTimeout(() => {
            document.addEventListener('click', el.__clickOutsideHandler__)
        },50)
    },
    unmounted(el) {
        // console.log("unbind")
        document.removeEventListener('click', el.__clickOutsideHandler__)
        el.__clickOutsideHandler__ = null
    }
}

app.directive('click-outside', clickOutsideDirective);

app.directive('wheel-listener', {
    mounted(el, binding) {
        el.addEventListener('wheel', binding.value, { passive: false })
    },
    unmounted(el,binding) {
        // console.log("删除")
        el.removeEventListener('wheel', binding.value)
    }
})

app.directive('img-error', {
    mounted(el, binding) {
        el.onerror = () => {
            el.src = binding.value
        }
    }
})

app.mount('#app');
