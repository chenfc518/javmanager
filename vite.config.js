
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import {resolve } from 'path'

//https://ltxlib.dpdns.org/
// const __filename = fileURLToPath(import.meta.url)
// const __dirname = path.dirname(__filename)

// https://vite.dev/config/
export default defineConfig({
    plugins: [
        vue(),
        vueDevTools(),
    ],

    resolve: {
        alias: {
            // '@': fileURLToPath(new URL('./src', import.meta.url))
            'vue': 'vue/dist/vue.esm-bundler.js'
        },
    },
    base: './',
    root: '.',
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: resolve(__dirname, 'index.html')
            }
        }
    },
    server: {
        port: 5173
    }

})
