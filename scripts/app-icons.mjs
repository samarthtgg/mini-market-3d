// Generates Market Day app icons for desktop, Android and the web from one vector mark.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const root = process.cwd()
const GREEN = '#0d6657'
const LIME = '#d7f36b'

const BG_GRADIENT = `
  <defs>
    <linearGradient id="lime" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#e6fa8f"/>
      <stop offset="1" stop-color="#c3e857"/>
    </linearGradient>
  </defs>`

// Bold geometric M, centered in the 512 x 512 mark box.
const M_PATH = 'M112 394V118H180L256 232L332 118H400V394H334V246L256 358L178 246V394Z'
const M = (transform = '') => `<path d="${M_PATH}" fill="${GREEN}"${transform ? ` transform="${transform}"` : ''}/>`

// Full-bleed square icon: lime tile with the M inside the adaptive safe zone.
function fullBleedSvg(size = 512) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${BG_GRADIENT}
    <rect width="512" height="512" fill="url(#lime)"/>
    ${M('translate(256 256) scale(0.86) translate(-256 -256)')}
  </svg>`
}

// Tile icon with transparent rounded corners, for desktop windows and shortcuts.
function tileSvg(size = 512) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${BG_GRADIENT}
    <rect x="8" y="8" width="496" height="496" rx="132" fill="url(#lime)"/>
    <rect x="8" y="8" width="496" height="496" rx="132" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="6"/>
    ${M('translate(256 256) scale(0.84) translate(-256 -256)')}
  </svg>`
}

function foregroundSvg(size = 1024) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
    ${M('translate(256 256) scale(0.78) translate(-256 -256)')}
  </svg>`
}

function backgroundSvg(size = 1024) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${BG_GRADIENT}
    <rect width="512" height="512" fill="url(#lime)"/>
  </svg>`
}

function splashSvg(size = 2732, dark = false) {
  const bg = dark ? '#173c37' : '#edf2e8'
  const bar = dark ? '#2f6f5f' : '#0d6657'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${BG_GRADIENT}
    <rect width="512" height="512" fill="${bg}"/>
    <rect x="166" y="148" width="180" height="180" rx="46" fill="url(#lime)"/>
    ${M('translate(256 238) scale(0.3) translate(-256 -256)')}
    <rect x="166" y="352" width="180" height="10" rx="5" fill="${bar}"/>
  </svg>`
}

async function png(svg, out, width) {
  const file = path.join(root, out)
  await mkdir(path.dirname(file), { recursive: true })
  await sharp(Buffer.from(svg)).resize(width, width).png({ compressionLevel: 9 }).toFile(file)
  console.log('wrote', out)
}

const tile = tileSvg(512)
const tileMarkup = tile.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')

await png(tile, 'build/icon.png', 512)
await png(tile, 'public/icons/icon-192.png', 192)
await png(tile, 'public/icons/icon-512.png', 512)
// Maskable web icon and Android source icons are full bleed.
await png(fullBleedSvg(), 'public/icons/icon-maskable-512.png', 512)
await png(fullBleedSvg(1024), 'assets/icon-only.png', 1024)
await png(foregroundSvg(1024), 'assets/icon-foreground.png', 1024)
await png(backgroundSvg(1024), 'assets/icon-background.png', 1024)
await png(splashSvg(), 'assets/splash.png', 2732)

await writeFile(
  path.join(root, 'public/favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${tileMarkup}</svg>\n`,
)
console.log('wrote public/favicon.svg')
