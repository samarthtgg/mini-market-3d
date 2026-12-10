import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = relative => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')

const manifest = JSON.parse(read('../public/site.webmanifest'))

describe('Android installable app shell', () => {
  it('declares an immersive fullscreen Android app with a relative GitHub Pages-safe scope', () => {
    expect(manifest.display).toBe('fullscreen')
    expect(manifest.display_override).toEqual(['fullscreen', 'standalone'])
    expect(manifest.orientation).toBe('landscape')
    expect(manifest.start_url).toBe('./')
    expect(manifest.scope).toBe('./')
    const html = read('../index.html')
    expect(html).toContain('rel="manifest" href="./site.webmanifest"')
    expect(html).toContain('apple-mobile-web-app-capable')
    expect(html).toContain('mobile-web-app-capable')
  })

  it('provides install-size any-purpose icons and a maskable icon', () => {
    expect(manifest.icons).toEqual(expect.arrayContaining([
      expect.objectContaining({ sizes: '192x192', type: 'image/png', purpose: 'any' }),
      expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'any' }),
      expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'maskable' }),
    ]))
    for (const icon of manifest.icons) {
      const bytes = readFileSync(fileURLToPath(new URL(`../public/${icon.src.replace('./', '')}`, import.meta.url)))
      expect(bytes.toString('ascii', 1, 4)).toBe('PNG')
      expect(bytes.readUInt32BE(16)).toBe(Number(icon.sizes.split('x')[0]))
      expect(bytes.readUInt32BE(20)).toBe(Number(icon.sizes.split('x')[1]))
    }
  })

  it('registers a relative-scope worker that caches the app shell and static bundle offline', () => {
    const main = read('../src/main.ts')
    expect(main).toContain("navigator.serviceWorker.register('./sw.js', { scope: './' })")
    expect(main).toContain("window.addEventListener('beforeinstallprompt'")
    expect(main).toContain("case 'install': void installApp()")
    const worker = read('../public/sw.js')
    expect(worker).toContain("const CACHE_NAME = 'market-day-pwa-v3'")
    expect(worker).toContain("new URL('./', self.registration.scope)")
    expect(worker).toContain("request.mode === 'navigate'")
    expect(worker).toContain("caches.match(APP_ROOT.href)")
  })

  it('loads saved camera sensitivity and exposes a settings control', () => {
    const main = read('../src/main.ts')
    expect(main).toContain('input.sensitivity = save.data.sensitivity')
    expect(main).toContain('name="sensitivity" type="range"')
    expect(main).toContain("querySelector<HTMLOutputElement>('#sensitivityValue')")
    expect(main).toContain('save.data.sensitivity.toFixed(1)')
  })
})
