import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: ['tesseract.js'] },
  worker: { format: 'es' },
  css: { postcss: { plugins: [tailwindcss()] } },
})
