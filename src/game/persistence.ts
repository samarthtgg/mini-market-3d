export type PricingTier = 'loss' | 'maintain' | 'profit' | 'very-high'
export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export type GameSave = {
  version: 1
  day?: number
  dayElapsed?: number
  electricityDebt?: number
  cash: number
  firstFloorUnlocked?: boolean
  petrolUnlocked?: boolean
  fuelLitres?: number
  tyreStock?: number
  pumpAttendantSeconds?: number
  guardSeconds?: number
  cctvOn?: boolean
  inventoryLoss?: number
  parkingLevel?: number
  pumpDisabled?: string[]
  revenue: number
  served: number
  level: number
  shopOpen: boolean
  player: { x: number; z: number; yaw: number; avatarYaw: number; pitch: number; camera: 'first' | 'third' }
  stock: { id: string; qty: number; price: number; tier: PricingTier }[]
  fixtures: { id: string; x: number; z: number; yaw: number; products: string[]; house?: boolean; upper?: boolean }[]
  droppedFixtures: { id: string; x: number; z: number; yaw: number; products: string[]; upper?: boolean }[]
  deliveries: { id: string; qty: number }[]
  carrying: { id: string; qty: number; opened?: boolean } | null
  dropped: { id: string; qty: number; x: number; z: number; opened?: boolean }[]
  carryingFixture: string | null
  decorations?: { id:string; x:number; z:number; yaw:number; house?: boolean }[]
  house?: { fridge: string[]; shelf: string[] }
  needs?: { hunger: number; thirst: number; energy: number; hygiene: number }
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
    const playerX = Math.max(-80, Math.min(80, finite(player.x)))
    const playerZ = Math.max(-25, Math.min(70, finite(player.z, 9)))
    const house = record(data.house) ? data.house : undefined
    const needs = record(data.needs) ? data.needs : undefined
    const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter(record).slice(0, 200) : []
    const playerCamera = player.camera === 'first' ? 'first' : 'third'
    return {
      version: 1,
      day: Math.max(1, Math.min(100000, integer(data.day, 1))),
      dayElapsed: Math.max(0, Math.min(1799, finite(data.dayElapsed))),
      electricityDebt: Math.min(1_000_000_000, integer(data.electricityDebt)),
      cash: Math.max(0, Math.min(1_000_000_000, finite(data.cash, 250))),
      firstFloorUnlocked: data.firstFloorUnlocked === true,
      petrolUnlocked: data.petrolUnlocked === true,
      fuelLitres: Math.max(0, Math.min(1000, Math.round(finite(data.fuelLitres)))),
      tyreStock: Math.max(0, Math.min(40, integer(data.tyreStock, 6))),
      pumpAttendantSeconds: Math.min(3600, Math.max(0, finite(data.pumpAttendantSeconds))),
      guardSeconds: Math.min(3600, Math.max(0, finite(data.guardSeconds))),
      cctvOn: data.cctvOn === true,
      inventoryLoss: integer(data.inventoryLoss),
      parkingLevel: Math.max(1, Math.min(3, integer(data.parkingLevel, 1))),
      pumpDisabled: Array.isArray(data.pumpDisabled) ? data.pumpDisabled.filter((id): id is string => typeof id === 'string').slice(0, 12) : [],
      revenue: integer(data.revenue),
      served: integer(data.served),
      level: Math.max(1, Math.min(3, integer(data.level, 1))),
      shopOpen: data.shopOpen !== false,
      player: {
        x: playerX,
        z: playerZ,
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
        house: item.house === true,
        upper: item.upper === true,
      }] : []),
      droppedFixtures: list(data.droppedFixtures).flatMap(item => typeof item.id === 'string' ? [{
        id: item.id.slice(0, 48), x: finite(item.x), z: finite(item.z), yaw: finite(item.yaw),
        products: Array.isArray(item.products) ? item.products.filter((id): id is string => typeof id === 'string').slice(0, 200) : [],
        upper: item.upper === true,
      }] : []),
      deliveries: list(data.deliveries).flatMap(item => typeof item.id === 'string' && integer(item.qty) > 0 ? [{ id: item.id.slice(0, 48), qty: Math.min(1000, integer(item.qty)) }] : []),
      carrying: record(data.carrying) && typeof data.carrying.id === 'string' && typeof data.carrying.qty === 'number' && Number.isInteger(data.carrying.qty) && data.carrying.qty >= 0 ? { id: data.carrying.id.slice(0,48), qty: Math.min(1000,data.carrying.qty), opened: data.carrying.opened === true } : null,
      dropped: list(data.dropped).flatMap(item => typeof item.id === 'string' && typeof item.qty === 'number' && Number.isInteger(item.qty) && item.qty >= 0 ? [{ id: item.id.slice(0, 48), qty: Math.min(1000, item.qty), x: finite(item.x), z: finite(item.z), opened: item.opened === true }] : []),
      carryingFixture: data.carryingFixture === 'shelf' || data.carryingFixture === 'fridge' || data.carryingFixture === 'produce' ? data.carryingFixture : null,
      decorations: list(data.decorations).flatMap(item => typeof item.id === 'string' && typeof item.x === 'number' && typeof item.z === 'number' ? [{id:item.id.slice(0,64),x:item.house === true ? finite(item.x) : Math.max(-14,Math.min(14,finite(item.x))),z:item.house === true ? finite(item.z) : Math.max(-14.7,Math.min(13.2,finite(item.z))),yaw:finite(item.yaw),house:item.house === true}] : []),
      house: house ? {
        fridge: Array.isArray(house.fridge) ? house.fridge.filter((id): id is string => typeof id === 'string').slice(0, 60) : [],
        shelf: Array.isArray(house.shelf) ? house.shelf.filter((id): id is string => typeof id === 'string').slice(0, 60) : [],
      } : undefined,
      needs: needs ? {
        hunger: Math.max(0, Math.min(100, finite(needs.hunger, 100))),
        thirst: Math.max(0, Math.min(100, finite(needs.thirst, 100))),
        energy: Math.max(0, Math.min(100, finite(needs.energy, 100))),
        hygiene: Math.max(0, Math.min(100, finite(needs.hygiene, 100))),
      } : undefined,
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
