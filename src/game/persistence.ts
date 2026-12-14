export type PricingTier = 'loss' | 'maintain' | 'profit' | 'very-high'
import type { PaymentMethod } from './checkout'
export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export type GameSave = {
  version: 1
  day?: number
  electricityDebt?: number
  cash: number
  revenue: number
  served: number
  level: number
  shopOpen: boolean
  player: { x: number; z: number; yaw: number; avatarYaw: number; pitch: number; camera: 'first' | 'third' }
  stock: { id: string; qty: number; price: number; tier: PricingTier }[]
  fixtures: { id: string; x: number; z: number; yaw: number; products: string[] }[]
  droppedFixtures: { id: string; x: number; z: number; yaw: number; products: string[] }[]
  deliveries: { id: string; qty: number }[]
  carrying: { id: string; qty: number } | null
  dropped: { id: string; qty: number; x: number; z: number }[]
  carryingFixture: string | null
  cashRevenue?: number
  cardRevenue?: number
  mobileRevenue?: number
  transactionCount?: number
  reputation?: number
  transactionHistory?: { id: string; method: PaymentMethod; total: number; day: number }[]
}

export const GAME_SAVE_KEY = 'marketday.game.v1'
const finite = (value: unknown, fallback = 0): number => typeof value === 'number' && Number.isFinite(value) ? value : fallback
const integer = (value: unknown, fallback = 0): number => Math.max(0, Math.floor(finite(value, fallback)))
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const tier = (value: unknown): PricingTier => value === 'loss' || value === 'profit' || value === 'very-high' ? value : 'maintain'

export function parseGameSave(raw: string | null): GameSave | null {
  if (!raw) return null
  try {
    const data: unknown = JSON.parse(raw)
    if (!record(data) || data.version !== 1 || !record(data.player)) return null
    const player = data.player
    const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter(record).slice(0, 200) : []
    const playerCamera = player.camera === 'first' ? 'first' : 'third'
    return {
      version: 1,
      day: Math.max(1, Math.min(100000, integer(data.day, 1))),
      electricityDebt: Math.min(1_000_000_000, integer(data.electricityDebt)),
      cash: Math.max(0, Math.min(1_000_000_000, finite(data.cash, 250))),
      revenue: integer(data.revenue),
      cashRevenue: integer(data.cashRevenue),
      cardRevenue: integer(data.cardRevenue),
      mobileRevenue: integer(data.mobileRevenue),
      transactionCount: integer(data.transactionCount),
      reputation: Math.max(0, Math.min(100, integer(data.reputation, 100))),
      transactionHistory: list(data.transactionHistory).flatMap(item => typeof item.id === 'string' && (item.method === 'cash' || item.method === 'card' || item.method === 'contactless' || item.method === 'mobile') ? [{ id: item.id.slice(0, 80), method: item.method as PaymentMethod, total: Math.max(0, finite(item.total)), day: Math.max(1, integer(item.day, 1)) }] : []).slice(0, 100),
      served: integer(data.served),
      level: Math.max(1, Math.min(3, integer(data.level, 1))),
      shopOpen: data.shopOpen !== false,
      player: {
        x: Math.max(-14, Math.min(14, finite(player.x))),
        z: Math.max(-13.5, Math.min(13.0, finite(player.z, 9))),
        yaw: finite(player.yaw),
        avatarYaw: finite(player.avatarYaw, Math.PI),
        pitch: Math.max(-0.85, Math.min(1.05, finite(player.pitch, -0.06))),
        camera: playerCamera,
      },
      stock: list(data.stock).flatMap(item => typeof item.id === 'string' ? [{
        id: item.id.slice(0, 48), qty: integer(item.qty), price: Math.max(1, integer(item.price, 1)), tier: tier(item.tier),
      }] : []),
      fixtures: list(data.fixtures).flatMap(item => typeof item.id === 'string' ? [{
        id: item.id.slice(0, 48), x: finite(item.x), z: finite(item.z), yaw: finite(item.yaw),
        products: Array.isArray(item.products) ? item.products.filter((id): id is string => typeof id === 'string').slice(0, 200) : [],
      }] : []),
      droppedFixtures: list(data.droppedFixtures).flatMap(item => typeof item.id === 'string' ? [{
        id: item.id.slice(0, 48), x: finite(item.x), z: finite(item.z), yaw: finite(item.yaw),
        products: Array.isArray(item.products) ? item.products.filter((id): id is string => typeof id === 'string').slice(0, 200) : [],
      }] : []),
      deliveries: list(data.deliveries).flatMap(item => typeof item.id === 'string' && integer(item.qty) > 0 ? [{ id: item.id.slice(0, 48), qty: Math.min(1000, integer(item.qty)) }] : []),
      carrying: record(data.carrying) && typeof data.carrying.id === 'string' && integer(data.carrying.qty) > 0 ? { id: data.carrying.id.slice(0,48), qty: Math.min(1000,integer(data.carrying.qty)) } : null,
      dropped: list(data.dropped).flatMap(item => typeof item.id === 'string' && integer(item.qty) > 0 ? [{ id: item.id.slice(0, 48), qty: Math.min(1000, integer(item.qty)), x: finite(item.x), z: finite(item.z) }] : []),
      carryingFixture: data.carryingFixture === 'shelf' || data.carryingFixture === 'fridge' || data.carryingFixture === 'produce' ? data.carryingFixture : null,
    }
  } catch {
    return null
  }
}

export function browserStorage(): StorageLike | undefined {
  try { return globalThis.localStorage } catch { return undefined }
}

export function loadGameSave(storage: StorageLike | undefined = browserStorage()): GameSave | null {
  try { return parseGameSave(storage?.getItem(GAME_SAVE_KEY) ?? null) } catch { return null }
}

export function writeGameSave(save: GameSave, storage: StorageLike | undefined = browserStorage()): boolean {
  try { storage?.setItem(GAME_SAVE_KEY, JSON.stringify(save)); return !!storage } catch { return false }
}
