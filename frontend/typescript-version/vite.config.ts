import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'
import vuetify from 'vite-plugin-vuetify'
import svgLoader from 'vite-svg-loader'

// https://vitejs.dev/config/
/**
 * Cổng backend, chỉ dùng cho proxy của dev server.
 *
 * Đọc thẳng PORT trong `backend/.env` để đổi cổng một chỗ là đủ — trước đây
 * cổng 5000 bị chôn ở cả `vite.config.ts` và `src/utils/api.ts`, đổi PORT là
 * frontend gọi sai cổng mà không báo lỗi gì rõ ràng.
 */
const backendPort = (() => {
  if (process.env.VITE_BACKEND_PORT) return Number(process.env.VITE_BACKEND_PORT)

  try {
    const raw = readFileSync(fileURLToPath(new URL('../../backend/.env', import.meta.url)), 'utf8')
    const hit = raw.match(/^\s*PORT\s*=\s*(\d+)/m)

    if (hit) return Number(hit[1])
  }
  catch {
    // Không có backend/.env (ví dụ build riêng frontend) thì dùng mặc định
  }

  return 5000
})()

const backendTarget = `http://127.0.0.1:${backendPort}`

export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),

    // Docs: https://github.com/vuetifyjs/vuetify-loader/tree/master/packages/vite-plugin
    vuetify({
      styles: {
        configFile: 'src/assets/styles/variables/_vuetify.scss',
      },
    }),
    Components({
      dirs: ['src/@core/components', 'src/components'],
      dts: true,
      resolvers: [
        componentName => {
          // Auto import `VueApexCharts`
          if (componentName === 'VueApexCharts')
            return { name: 'default', from: 'vue3-apexcharts', as: 'VueApexCharts' }
        },
      ],
    }),

    // Docs: https://github.com/antfu/unplugin-auto-import#unplugin-auto-import
    AutoImport({
      imports: ['vue', 'vue-router', '@vueuse/core', '@vueuse/math', 'pinia'],
      vueTemplate: true,

      // ℹ️ Disabled to avoid confusion & accidental usage
      ignore: ['useCookies', 'useStorage'],
    }),
    svgLoader(),
  ],
  define: { 'process.env': {} },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@core': fileURLToPath(new URL('./src/@core', import.meta.url)),
      '@layouts': fileURLToPath(new URL('./src/@layouts', import.meta.url)),
      '@images': fileURLToPath(new URL('./src/assets/images/', import.meta.url)),
      '@styles': fileURLToPath(new URL('./src/assets/styles/', import.meta.url)),
      '@configured-variables': fileURLToPath(new URL('./src/assets/styles/variables/_template.scss', import.meta.url)),
    },
  },
  server: {
    // 0.0.0.0 để máy khác trong mạng LAN mở được bằng IP của máy này
    host: '0.0.0.0',
    port: 5173,
    cors: true,

    // Trình duyệt chỉ nói chuyện với MỘT origin (chính trang này), vite chuyển
    // tiếp sang backend. Nhờ vậy `src/utils/api.ts` không cần biết IP hay cổng
    // của backend, và cookie cổng vào không bị rơi vì khác origin.
    proxy: {
      '/api': { target: backendTarget },
      '/uploads': { target: backendTarget },

      // ws: true là bắt buộc, nếu không Socket.IO chỉ chạy được polling
      '/socket.io': { target: backendTarget, ws: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 5000,
  },
  optimizeDeps: {
    exclude: ['vuetify'],
    entries: [
      './src/**/*.vue',
    ],
  },
})
