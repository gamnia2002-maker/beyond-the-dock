import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'
import topLevelAwait from 'vite-plugin-top-level-await'

export default defineConfig({
  base: './',
  // The installed TLA transform fails on dynamic imports in SWC. Keep native await in builds.
  plugins: [wasm(), { ...topLevelAwait(), apply: 'serve' }],
  optimizeDeps: { exclude: ['@dimforge/rapier3d'] },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      input: ['index.html', 'src/physics/cartonPhysics.ts'],
      preserveEntrySignatures: 'exports-only',
      output: { manualChunks: { scene: ['three'] } },
    },
  },
})
