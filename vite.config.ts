import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'
import topLevelAwait from 'vite-plugin-top-level-await'
import { createHash } from 'node:crypto'

function buildVersion() {
  let id = 'dev'
  return {
    name: 'build-version',
    apply: 'build' as const,
    generateBundle(_: unknown, bundle: Record<string, { fileName: string }>) {
      id = createHash('sha256').update(Object.keys(bundle).sort().join('|')).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: id }) })
    },
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string) {
        const tag = '<meta name="btd-build" content="' + id + '" />\n' +
          '    <script>\n' +
          '      (function () {\n' +
          '        var meta = document.querySelector(\'meta[name="btd-build"]\')\n' +
          '        var current = meta && meta.getAttribute(\'content\')\n' +
          '        if (!current || current === \'dev\') return\n' +
          '        fetch(\'./version.json\', { cache: \'no-store\' }).then(function (r) { return r.ok ? r.json() : null }).then(function (v) {\n' +
          '          if (!v || !v.build || v.build === current) return\n' +
          '          var key = \'btd.reload.\' + v.build\n' +
          '          try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, \'1\') } catch (e) {}\n' +
          '          var url = new URL(location.href)\n' +
          '          url.searchParams.set(\'v\', v.build)\n' +
          '          location.replace(url.toString())\n' +
          '        }).catch(function () {})\n' +
          '      })()\n' +
          '    </script>'
        return html.replace('</head>', '    ' + tag + '\n  </head>')
      },
    },
  }
}

export default defineConfig({
  base: './',
  // The installed TLA transform fails on dynamic imports in SWC. Keep native await in builds.
  plugins: [wasm(), { ...topLevelAwait(), apply: 'serve' }, buildVersion()],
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
