import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.NODE_ENV === 'production' ? '/option/' : '/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Cloudflare 터널(trycloudflare.com) 등 외부 도메인 접속 허용
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      '/api': { target: 'http://127.0.0.1:8713', ws: true },
    },
  },
})
