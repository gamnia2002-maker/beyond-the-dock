import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist-lab',
    rollupOptions: { input: 'physics-lab.html' },
  },
})
