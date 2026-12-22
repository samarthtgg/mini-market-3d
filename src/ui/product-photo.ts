import type { StockItem } from '../game/game'

export type ProductPhoto = Pick<StockItem, 'id' | 'name' | 'color' | 'form'>

const xml = (value: string): string => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!)

const packageShape = (form: ProductPhoto['form'], color: string): string => {
  const label = `<rect x="39" y="52" width="42" height="25" rx="4" fill="#fff9e9"/><path d="M45 59h30M45 64h22M45 70h27" stroke="#29463c" stroke-width="2" stroke-linecap="round" opacity=".65"/>`
  switch (form) {
    case 'bottle': return `<path d="M52 25h16v9l7 7v42q0 8-8 8H53q-8 0-8-8V41l7-7z" fill="url(#pack)"/><rect x="54" y="19" width="12" height="8" rx="2" fill="#f2c14f"/><path d="M46 45q14 5 28 0" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>${label}`
    case 'can': return `<rect x="41" y="27" width="38" height="61" rx="8" fill="url(#pack)"/><ellipse cx="60" cy="29" rx="18" ry="5" fill="#e8ece5" stroke="#8b938a" stroke-width="2"/><ellipse cx="60" cy="86" rx="18" ry="5" fill="#b8c0b7" opacity=".8"/>${label}`
    case 'carton': return `<path d="M43 35 56 23h18l9 12v48q0 6-6 6H49q-6 0-6-6z" fill="url(#pack)"/><path d="M43 35h40M56 23v12" fill="none" stroke="#fff" stroke-width="2" opacity=".8"/>${label}`
    case 'jar': return `<rect x="43" y="35" width="34" height="52" rx="9" fill="url(#pack)"/><rect x="41" y="29" width="38" height="10" rx="3" fill="#d9ded1"/><path d="M48 45h24" stroke="#fff" stroke-width="3" opacity=".65"/>${label}`
    case 'tub': return `<path d="M42 40h36l-4 44q-1 6-7 6H53q-6 0-7-6z" fill="url(#pack)"/><rect x="39" y="34" width="42" height="9" rx="4" fill="#f2d071"/><path d="M47 48h26" stroke="#fff" stroke-width="3" opacity=".8"/>${label}`
    case 'produce': return `<ellipse cx="48" cy="60" rx="19" ry="21" fill="url(#pack)"/><ellipse cx="70" cy="64" rx="18" ry="19" fill="${color}"/><ellipse cx="60" cy="46" rx="16" ry="18" fill="${color}" opacity=".87"/><path d="M59 32q-1-11 8-14M60 30q-12-8-17-3q5 9 16 8" fill="#4d8c4d" stroke="#397448" stroke-width="2"/><circle cx="43" cy="52" r="5" fill="#fff" opacity=".22"/>`
    case 'loaf': return `<path d="M37 75q0-11 9-17 2-20 14-24 13 4 15 24 9 6 9 17v9H37z" fill="url(#pack)"/><path d="M52 48q6-8 12 0M58 44q6-7 12 0" fill="none" stroke="#f6e0aa" stroke-width="3" stroke-linecap="round"/>${label}`
    case 'hat': return `<path d="M37 66q4-9 12-10l5-20q2-8 12-8t12 8l5 20q9 2 12 10-2 8-14 8H47q-10-1-10-8z" fill="url(#pack)"/><path d="M44 65q16 8 42 0" fill="none" stroke="#f3e4c5" stroke-width="3" opacity=".85"/>`
    case 'cap': return `<path d="M39 67q3-24 23-25 19 1 21 21-12-6-25 0l-5 9H39z" fill="url(#pack)"/><path d="M57 65q23-8 37 2-12 9-34 7" fill="${color}" stroke="#fff" stroke-width="2"/><path d="M48 52q12 7 24 0" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>`
    case 'bag': return `<path d="m42 27 7 4h22l7-4 8 11-5 8-3 39q0 7-7 7H49q-7 0-7-7l-3-39-5-8z" fill="url(#pack)"/><path d="M49 31h22M43 45q17 5 34 0" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>${label}`
    case 'sachet': return `<path d="m39 27 42 0 5 8-4 51q0 7-7 7H47q-7 0-7-7l-5-51z" fill="url(#pack)"/><path d="M39 35h42M42 82h37" stroke="#fff" stroke-width="3" opacity=".75"/>${label}`
    case 'box': return `<path d="m39 38 21-14 21 14v44L60 94 39 82z" fill="url(#pack)"/><path d="M39 38 60 52l21-14M60 52v42" fill="none" stroke="#fff" stroke-width="2" opacity=".8"/>${label}`
    default: return `<path d="m39 38 21-14 21 14v44L60 94 39 82z" fill="url(#pack)"/><path d="M39 38 60 52l21-14M60 52v42" fill="none" stroke="#fff" stroke-width="2" opacity=".8"/>${label}`
  }
}

const cache = new Map<string, string>()

/** A small, SKU-specific illustrated packshot for the supplier catalog. */
export function productPhoto(product: ProductPhoto): string {
  const cached = cache.get(product.id)
  if (cached) return cached
  const color = /^#[\da-f]{6}$/i.test(product.color) ? product.color : '#69a98a'
  const shortName = xml(product.name.trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 18))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="bg" x2=".9" y2="1"><stop stop-color="#fffdf6"/><stop offset="1" stop-color="#e8f0e5"/></linearGradient><linearGradient id="pack" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".72"/><stop offset=".28" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity=".78"/></linearGradient><filter id="shadow" x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#20372b" flood-opacity=".2"/></filter></defs><rect x="3" y="3" width="114" height="114" rx="20" fill="url(#bg)"/><ellipse cx="60" cy="97" rx="30" ry="6" fill="#20372b" opacity=".13"/><g filter="url(#shadow)">${packageShape(product.form, color)}</g><text x="60" y="108" text-anchor="middle" font-family="Arial,sans-serif" font-size="7" font-weight="700" fill="#345248">${shortName}</text></svg>`
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  cache.set(product.id, dataUri)
  return dataUri
}
