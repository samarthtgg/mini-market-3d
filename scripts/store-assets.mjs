// Builds Google Play listing images in store/play from the app icon, brand font and game captures.
import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const root = process.cwd()
const out = path.join(root, 'store/play')
await mkdir(path.join(out, 'screenshots'), { recursive: true })

// Let sharp's SVG renderer find the bundled brand font.
const fontConf = path.join(os.tmpdir(), 'marketday-fonts.conf')
await writeFile(
  fontConf,
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${path.join(root, 'public/fonts')}</dir><cachedir>${path.join(os.tmpdir(), 'marketday-fc-cache')}</cachedir></fontconfig>`,
)
process.env.FONTCONFIG_FILE = fontConf
const { default: sharp } = await import('sharp')

const icon = await sharp(path.join(root, 'build/icon.png')).resize(212, 212).png().toBuffer()

// Feature graphic: 1024 x 500, icon and title on the left, gameplay capture on the right.
const featureSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0a4038"/><stop offset="1" stop-color="#177a66"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="500" fill="url(#bg)"/>
  <circle cx="930" cy="60" r="190" fill="#ffffff" fill-opacity="0.05"/>
  <circle cx="60" cy="470" r="150" fill="#d7f36b" fill-opacity="0.08"/>
  <text x="58" y="378" font-family="Manus CC0" font-size="68" font-weight="700" fill="#fff9ed">MARKET DAY</text>
  <text x="60" y="428" font-family="Manus CC0" font-size="30" fill="#d7f36b">Supermarket 3D</text>
  <rect x="548" y="64" width="436" height="372" rx="30" fill="#000000" fill-opacity="0.25"/>
  <rect x="560" y="52" width="420" height="372" rx="26" fill="#fff9ed"/>
</svg>`
const shot = await sharp(path.join(root, 'shots/after-start.png'))
  .resize(400, 350, { fit: 'cover', position: 'centre' })
  .png()
  .toBuffer()
const base = await sharp(Buffer.from(featureSvg)).png().toBuffer()
await sharp(base)
  .composite([
    { input: icon, left: 58, top: 52 },
    { input: shot, left: 570, top: 63 },
  ])
  .png({ compressionLevel: 9 })
  .toFile(path.join(out, 'feature-graphic.png'))
console.log('wrote store/play/feature-graphic.png')

// Play icon: 512 x 512, 32-bit PNG with no transparency (full-bleed lime tile).
await sharp(path.join(root, 'assets/icon-only.png')).resize(512, 512).flatten({ background: '#d7f36b' }).png().toFile(path.join(out, 'icon-512.png'))
console.log('wrote store/play/icon-512.png')

// Phone screenshots, 1280 x 720 (16:9), framed on the game colours.
const shots = ['after-start.png', 'checkout-scan.png', 'car-v7-exterior.png', 'drive-cam-v8.png']
for (const name of shots) {
  const source = path.join(root, 'shots', name)
  const resized = await sharp(source).resize(1280, 720, { fit: 'contain', background: '#0d3d35' }).png().toBuffer()
  await sharp(resized).png({ compressionLevel: 9 }).toFile(path.join(out, 'screenshots', name.replace('.png', '-1280x720.png')))
  console.log('wrote store/play/screenshots/' + name.replace('.png', '-1280x720.png'))
}
