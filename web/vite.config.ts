import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 900 },
  server: {
    fs: { allow: ['..'] }, // the Python runtime lives outside web/
    proxy: { '/api': 'http://localhost:8000' },
  },
})
