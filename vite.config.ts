import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

/** Serves `api/analyze-civic.ts` under the dev server so AI auto-detect can be
 *  tried locally. Put ANTHROPIC_API_KEY in `.env.local` (git-ignored, no VITE_
 *  prefix, so it is never bundled into the browser code). In production the same
 *  file runs as a Vercel function. */
function civicAiDevApi(env: Record<string, string>): Plugin {
  return {
    name: 'civic-ai-dev-api',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        // connect strips the mount path, so '/api/analyze-civic' arrives as '/analyze-civic'
        const route = (req.url ?? '').split('?')[0]
        const handlers: Record<string, { file: string; fn: string }> = {
          '/analyze-civic': { file: '/api/analyze-civic.ts', fn: 'analyzeCivic' },
          '/analyze-traffic': { file: '/api/analyze-traffic.ts', fn: 'analyzeTraffic' },
          '/analyze-authenticity': { file: '/api/analyze-authenticity.ts', fn: 'analyzeAuthenticity' },
          '/analyze-id': { file: '/api/analyze-id.ts', fn: 'analyzeId' },
        }
        const target = handlers[route]
        if (!target) return next()
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify(body))
        }
        const chunks: Buffer[] = []
        let size = 0
        req.on('data', (c: Buffer) => {
          size += c.length
          if (size > 6_000_000) {
            send(413, { error: 'too_large' })
            req.destroy()
            return
          }
          chunks.push(c)
        })
        req.on('end', async () => {
          try {
            for (const k of ['ANTHROPIC_API_KEY', 'CIVIC_AI_MODEL', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'AI_PROVIDER']) {
              if (env[k]) process.env[k] = env[k]
            }
            let body: unknown
            if (chunks.length) {
              try {
                body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
              } catch {
                return send(400, { error: 'bad_json' })
              }
            }
            const mod = await server.ssrLoadModule(target.file)
            const out = await (mod[target.fn] as (m: string, ip: string, b: unknown) => Promise<{ status: number; body: unknown }>)(
              req.method ?? 'GET',
              req.socket.remoteAddress ?? 'local',
              body,
            )
            send(out.status, out.body)
          } catch (e) {
            console.error('[civic-ai-dev-api]', e)
            send(500, { error: 'failed' })
          }
        })
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), civicAiDevApi(env)],
    resolve: {
      alias: { '@': path.resolve(__dirname, 'src') },
    },
    // maplibre-gl starts its own web worker from a file next to it. Pre-bundling would leave that file behind,
    // so in dev it is served straight from node_modules (the production build handles it on its own).
    optimizeDeps: { exclude: ['maplibre-gl'] },
    server: {
      host: true,
      // lets a Cloudflare quick tunnel (https://<random>.trycloudflare.com) reach the dev server
      allowedHosts: ['.trycloudflare.com'],
      // the app uses the camera (report photos) and location (Nearby). Allowed for this site only, microphone stays off.
      headers: { 'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()' },
      port: 5173,
      strictPort: false,
      open: false,
    },
    build: {
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
            motion: ['framer-motion'],
          },
        },
      },
    },
  }
})
