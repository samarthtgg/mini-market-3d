import * as THREE from 'three'
import { createShopperProfile, scoreProductForShopper, shopperItemCount, type ShopperProfile } from './customer-ai'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ITEMS_PER_CARTON, MAX_ORDER_CARTONS, productCatalog } from './catalog'
import { CityLife } from './city'
import { Town } from './town'
import { buildShopperModel } from './shopper-look'
import { bakeStaticGroup } from './geometry-bake'
import { FIRST_FLOOR, buildFirstFloor, buildStairs } from './first-floor'
import { PARKING, PARKING_CAPACITY, PARKING_EVENT, PARKING_UPGRADE_COST, SECURITY, USER_GRANT, buildCarMesh, buildLoadingDock, buildParkingLot, buildVanMesh, cartonPrice, paintParkingSign, PERSONAL_CAR_COLOR, randomCarColor, spinCarWheels, steerCarWheels, supplierById, type BoardTexture, type SupplierId } from './ventures'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import { browserStorage, loadGameSave, writeGameSave } from './persistence'
import { CASH_EVENT_AMOUNT, CASH_EVENT_KEY, startCashEvent } from './cash-event'
import type { GameSave, PricingTier, StorageLike } from './persistence'

export type Mode = 'attract' | 'playing' | 'paused'
export type Hint = 'move' | 'look' | 'jump' | 'dash' | 'cores'
export type Compass = { angle: number; distance: number; rise: number }
export type StockItem = { id: string; name: string; category: string; price: number; cost: number; qty: number; max: number; color: string; tier?: PricingTier; form?: 'bag'|'sachet'|'bottle'|'can'|'carton'|'jar'|'tub'|'box'|'loaf'|'produce'|'hat'|'cap'; unit?: string }
export const DAY_NIGHT = { daySeconds: 900, nightSeconds: 900, cycleSeconds: 1800 } as const
export const HOUSE_DOOR = { x: -8.5, z: 40.35 } as const
export const HOUSE_ROOM = { minX: -5.6, maxX: 5.6, minZ: 58.65, maxZ: 69.5 } as const
export const HOUSE_SPOTS = { bed: { x: -3.4, z: 60.4 }, wash: { x: 4.35, z: 61.4 }, exit: { x: 0, z: 69.4 }, fridge: { x: -4.75, z: 67.6 }, shelf: { x: 4.75, z: 67.6 } } as const
export const NEED_RATES = { hunger: 100 / 1320, thirst: 100 / 1050, energy: 100 / 1800, hygiene: 100 / 1560 } as const
export const NEED_KEYS = ['hunger', 'thirst', 'energy', 'hygiene'] as const
export const NEED_PENALTY_RATE = 0.4
const NEED_LABELS: Record<(typeof NEED_KEYS)[number], string> = { hunger: 'food', thirst: 'water', energy: 'energy', hygiene: 'hygiene' }
const NEED_WARNINGS: Record<(typeof NEED_KEYS)[number], string> = { hunger: 'You are hungry. Go home and eat from your house fridge or shelf.', thirst: 'You are thirsty. Go home and drink from your house fridge.', energy: 'You are tired. Go home and sleep in your bed to skip the night.', hygiene: 'You need a wash. Use the washroom in your house.' }
export function isNightAt(dayElapsed: number): boolean { const t = ((dayElapsed % DAY_NIGHT.cycleSeconds) + DAY_NIGHT.cycleSeconds) % DAY_NIGHT.cycleSeconds; return t >= DAY_NIGHT.daySeconds }
export function clockAt(dayElapsed: number): string { const t = ((dayElapsed % DAY_NIGHT.cycleSeconds) + DAY_NIGHT.cycleSeconds) % DAY_NIGHT.cycleSeconds; const minutes = (6 * 60 + Math.floor(t / DAY_NIGHT.cycleSeconds * 1440)) % 1440; return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}` }
export type DayReport = { day:number; sales:number; costs:number; profit:number; lostShoppers:number }
export type Snapshot = { day:number; isNight:boolean; clock:string; electricityDebt:number; waste:number; shopOpen: boolean; fridgeNearby: boolean; fridgeOpen: boolean; cash: number; revenue: number; served: number; customers: number; staff: number; cashierSeconds: number; cleanerSeconds: number; entranceDoorOpen: boolean; level: number; camera: string; driving: boolean; carView: string; restockerSeconds: number; stock: StockItem[]; order: string; prompt: string; checkout: { method: 'cash'|'card'; stage: 'scanning'|'payment'|'change'|'card-reader'; total: number; scannedTotal: number; paid: number; cashTendered: number; changeDue: number; changeGiven: number; cardEntry: string; itemsScanned:number; itemsTotal:number; lastItem: { name:string; price:number } | null; remaining: number; paymentApproved: boolean; paymentError: string; satisfaction: number; changeNotes: number[] } | null; cashierView: boolean; firstFloorUnlocked: boolean; upstairs: boolean; lastApproval: { method:'cash'|'card'; total:number; approved:boolean } | null; computerOpen: boolean; deliveries: { id: string; qty: number }[]; dropped: { id: string; qty: number }[]; carrying: { id: string; qty: number } | null; carryingCartonOpen:boolean; cartonBinNearby:boolean; carryingFixture: string | null; decorations:{id:string;name:string;cost:number;placed:number}[]; fixtures: { id: string; name: string; cost: number; placed: number }[]; shortage: { id: string; name: string } | null; inHouse: boolean; needs: { hunger: number; thirst: number; energy: number; hygiene: number }; cashEvent: { amount: number; endsAt: number; active: boolean } | null; dayReport: DayReport | null;parkingEvent: { amount: number; endsAt: number; active: boolean } | null; security: { cctvOn: boolean; guardSeconds: number; inventoryLoss: number; thiefActive: boolean }; parking: { level: number; spaces: number; parked: number; upgradeCost: number }; orders: { id: string; supplier: SupplierId; cartons: number; eta: number }[] }
type DeliveryPackage = { id: string; qty: number; mesh: THREE.Group }
type VanOrder = { id: string; supplier: SupplierId; cartons: number; eta: number }
type DeliveryVan = { mesh: THREE.Group; order: VanOrder; phase: 'in' | 'out'; t: number }
type ParkedCar = { mesh: THREE.Group; spot: number; state: 'in' | 'parked' | 'out'; path: THREE.Vector3[]; pathIndex: number; speed: number }
type PersonalCar = { mesh: THREE.Group; x: number; z: number; heading: number; speed: number; steer: number; pitch: number; roll: number }
type FixtureId = 'shelf' | 'fridge' | 'produce' | 'hatstand' | 'booktable' | 'bakerytable'
type DecorId = 'potted-palm' | 'hanging-ferns' | 'flower-vase' | 'welcome-rug' | 'checkout-runner-rug' | 'floor-lamp' | 'pendant-light' | 'fairy-lights' | 'wall-clock' | 'framed-art' | 'offer-poster' | 'chalkboard-menu' | 'wooden-bench' | 'round-plant-stand' | 'hanging-bunting' | 'window-decals' | 'mini-fountain' | 'aquarium-table' | 'mascot-statue' | 'festival-marigold-garland' | 'led-cove-strip' | 'festival-string-lights' | 'warm-fairy-curtain' | 'paper-lantern-string' | 'neon-open-sign' | 'track-spotlights' | 'arc-floor-lamp' | 'glowing-wall-sign' | 'cluster-pendant-lamps' | 'crystal-chandelier' | 'wall-sconce-light' | 'twin-wall-sconce' | 'triple-wall-sconce' | 'wall-floodlight' | 'mega-wall-floodlight'
type DecorDefinition = {id:DecorId;name:string;cost:number}
type PlacedDecor = {id:DecorId;mesh:THREE.Group;x:number;z:number;yaw:number;house?:boolean}
type DecorationPreview = {id:DecorId;mesh:THREE.Group;x:number;z:number;yaw:number;rotation:number;valid:boolean}
type FixtureDefinition = { id: FixtureId; name: string; cost: number; width: number; depth: number }
type DisplayedProduct = { id: string; mesh: THREE.Group }
type PlacedFixture = { id: FixtureId; name: string; mesh: THREE.Group; x: number; z: number; yaw: number; displayCount: number; displayedProducts: DisplayedProduct[]; house?: boolean; upper?: boolean }
type FixturePreview = { id:FixtureId; mesh:THREE.Group; x:number; z:number; yaw:number; rotation:number; valid:boolean; displayCount:number; displayedProducts:DisplayedProduct[]; origin?:{kind:'placed'|'dropped';x:number;z:number;yaw:number;upper?:boolean} }
type ShoppingStop = { id: string; fixture: PlacedFixture }
type Shopper = { aiOrder: number; root: THREE.Group; target: THREE.Vector3; path: THREE.Vector3[]; pathIndex: number; phase: 'shop'|'queue'|'leave'|'upstairs'|'arriving'|'to-store'|'to-car'; parkPath?: THREE.Vector3[]; parkIndex?: number; timer: number; basket: THREE.Group; basketProducts: THREE.Group[]; beltProducts: THREE.Group[]; scannedProducts: THREE.Group[]; items: string[]; satisfaction: number; paymentApproved?: boolean; paymentError?: string; upstairsTimer?: number; upstairsGoal?: THREE.Vector3; visitedUpstairs?: boolean; upperStops?: ShoppingStop[]; upperIndex?: number; shoppingPlan: ShoppingStop[]; shoppingIndex: number; scanned: number; checkoutStage?: 'scanning'|'payment'|'change'|'card-reader'; paymentMethod?: 'cash'|'card'; paymentTotal?: number; amountPaid?: number; cashTendered?: number; changeGiven?: number; changeNotes?: number[]; cardEntry?: string; checkoutSettled?: boolean; paymentProp?:THREE.Group; checkoutToken?:THREE.Group; changeProps?:THREE.Group[]; queueSlot: number; lane: number; arms: THREE.Group[]; legs: THREE.Group[]; animationTime: number; profile: ShopperProfile; head: THREE.Group; child?: THREE.Group; lookTimer: number; lookTarget: number; blockedTimer: number; queueTimer: number; progressTimer: number; recoveryFailures: number; repathCooldown: number; lastGoalDistance: number; avoidanceSide: number; velocity: THREE.Vector3; cheer: number }
type ScanAnimation = { mesh: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; elapsed: number; duration: number }
type StockAnimation = { mesh:THREE.Group; from:THREE.Vector3; to:THREE.Vector3; elapsed:number; duration:number; scale:number }
type CarView = 'COCKPIT'|'BONNET'|'CHASE'|'HIGH'|'FRONT'|'SIDE'
const CAR_VIEWS: CarView[] = ['COCKPIT','BONNET','CHASE','HIGH','FRONT','SIDE']
type CheckoutTransfer = { mesh:THREE.Group; from:THREE.Vector3; to:THREE.Vector3; elapsed:number; duration:number; onComplete?:()=>void }
export const products: StockItem[] = productCatalog
const fixtureCatalog: FixtureDefinition[] = [
 {id:'shelf',name:'Grocery shelf',cost:550,width:1.7,depth:1.25},
 {id:'fridge',name:'Display fridge',cost:750,width:2.1,depth:1.2},
 {id:'produce',name:'Produce stand',cost:450,width:1.7,depth:1.15},
 {id:'hatstand',name:'Premium Hat & Cap Stand',cost:680,width:1.55,depth:1.55},
 {id:'booktable',name:'Book Table',cost:420,width:1.7,depth:1.15},
 {id:'bakerytable',name:'Bakery Table',cost:480,width:1.9,depth:1.2}
]
export const decorCatalog:DecorDefinition[] = [{"id":"potted-palm","name":"Potted palm","cost":80},{"id":"hanging-ferns","name":"Hanging ferns","cost":60},{"id":"flower-vase","name":"Flower vase","cost":40},{"id":"welcome-rug","name":"Welcome rug","cost":70},{"id":"checkout-runner-rug","name":"Checkout runner rug","cost":90},{"id":"floor-lamp","name":"Floor lamp","cost":110},{"id":"pendant-light","name":"Pendant light","cost":130},{"id":"fairy-lights","name":"Fairy lights","cost":50},{"id":"wall-clock","name":"Wall clock","cost":60},{"id":"framed-art","name":"Framed art","cost":75},{"id":"offer-poster","name":"Offer poster","cost":35},{"id":"chalkboard-menu","name":"Chalkboard menu","cost":85},{"id":"wooden-bench","name":"Wooden bench","cost":120},{"id":"round-plant-stand","name":"Round plant stand","cost":65},{"id":"hanging-bunting","name":"Hanging bunting","cost":45},{"id":"window-decals","name":"Window decals","cost":40},{"id":"mini-fountain","name":"Mini fountain","cost":220},{"id":"aquarium-table","name":"Aquarium table","cost":260},{"id":"mascot-statue","name":"Mascot statue","cost":180},{"id":"festival-marigold-garland","name":"Festival marigold garland","cost":55},{"id":"led-cove-strip","name":"LED cove strip","cost":140},{"id":"festival-string-lights","name":"Festival string lights","cost":190},{"id":"warm-fairy-curtain","name":"Warm fairy curtain","cost":230},{"id":"paper-lantern-string","name":"Paper lantern string","cost":270},{"id":"neon-open-sign","name":"Neon open sign","cost":320},{"id":"track-spotlights","name":"Track spotlights","cost":350},{"id":"arc-floor-lamp","name":"Arc floor lamp","cost":400},{"id":"glowing-wall-sign","name":"Glowing fresh sign","cost":460},{"id":"cluster-pendant-lamps","name":"Cluster pendant lamps","cost":520},{"id":"crystal-chandelier","name":"Crystal chandelier","cost":680},{"id":"wall-sconce-light","name":"Wall sconce light","cost":720},{"id":"twin-wall-sconce","name":"Twin wall sconce","cost":840},{"id":"triple-wall-sconce","name":"Triple wall sconce","cost":960},{"id":"wall-floodlight","name":"Wall floodlight","cost":1100},{"id":"mega-wall-floodlight","name":"Mega wall floodlight","cost":1280}]
const mat=(color:string,roughness=.78)=>new THREE.MeshStandardMaterial({color,roughness})
const box=(w:number,h:number,d:number,color:string)=>new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color))
// Small procedural DataTextures (no DOM, no downloads) that add grain, brushed metal and price tags to fixtures.
const fixtureTexCache=new Map<string,THREE.DataTexture>()
function fixtureTexture(key:string,w:number,h:number,color:boolean,shade:(x:number,y:number)=>[number,number,number]):THREE.DataTexture{
 let tex=fixtureTexCache.get(key);if(tex)return tex
 const data=new Uint8Array(w*h*4)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const [r,g,b]=shade(x,y),i=(y*w+x)*4;data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=255}
 tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;tex.generateMipmaps=false;if(color)tex.colorSpace=THREE.SRGBColorSpace;tex.needsUpdate=true;fixtureTexCache.set(key,tex);return tex
}
const brushedMetalTexture=()=>fixtureTexture('fixture-brushed',64,64,false,(x,y)=>{const streak=Math.sin(y*2.9+Math.sin(x*.21)*1.3)*.5+.5,jitter=Math.abs(Math.sin(y*12.9898+x*78.233)*43758.5453)%1,g=Math.round(255*(.58+streak*.2+jitter*.22));return [g,g,g]})
const woodColorTexture=()=>fixtureTexture('fixture-wood',128,128,true,(x,y)=>{const wave=Math.sin(y*.42+Math.sin(x*.11)*2.2)*.5+.5,fine=Math.sin(y*1.7+x*.07+Math.sin(x*.05)*3)*.5+.5,v=.86-(Math.pow(wave,3)*.34+fine*.17)*.46;return [Math.round(255*v),Math.round(255*v*.95),Math.round(255*v*.86)]})
const woodBumpTexture=()=>fixtureTexture('fixture-wood-bump',128,128,false,(x,y)=>{const wave=Math.sin(y*.42+Math.sin(x*.11)*2.2)*.5+.5,fine=Math.sin(y*1.7+x*.07+Math.sin(x*.05)*3)*.5+.5,g=Math.round(255*(.42+Math.pow(wave,3)*.3+fine*.24));return [g,g,g]})
const paintNoiseTexture=()=>fixtureTexture('fixture-paint',64,64,false,(x,y)=>{const g=Math.round(196+(((x*37+y*53+x*y*11)%31)/31)*44);return [g,g,g]})
const drawSurfaceTexture=(size:number,draw:(x:CanvasRenderingContext2D,w:number)=>void,repeatX=1,repeatY=1)=>{const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');if(x){try{draw(x,size)}catch{}}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeatX,repeatY);t.anisotropy=4;return t}
const ceramicTileTexture=()=>drawSurfaceTexture(256,(x,w)=>{x.fillStyle='#b7b2a4';x.fillRect(0,0,w,w);const g=x.createLinearGradient(0,0,w,w);g.addColorStop(0,'#fbf8f0');g.addColorStop(.5,'#eae5da');g.addColorStop(1,'#d8d2c5');x.fillStyle=g;x.fillRect(5,5,w-10,w-10);for(let i=0;i<220;i++){const px=7+((i*97)%242),py=7+((i*151)%242);x.fillStyle=i%4?'rgba(255,255,255,.32)':'rgba(110,104,94,.14)';x.fillRect(px,py,1+(i%3),1+(i%2))}x.strokeStyle='rgba(255,255,255,.6)';x.lineWidth=2;x.strokeRect(6,6,w-12,w-12)})
const marketWallTexture=()=>drawSurfaceTexture(256,(x,w)=>{const g=x.createLinearGradient(0,0,0,w);g.addColorStop(0,'#fffdf6');g.addColorStop(.55,'#f3eee2');g.addColorStop(1,'#e2dbcc');x.fillStyle=g;x.fillRect(0,0,w,w);x.strokeStyle='rgba(150,140,120,.28)';x.lineWidth=2;for(const px of [0,128]){x.beginPath();x.moveTo(px+1,0);x.lineTo(px+1,w);x.stroke()}x.fillStyle='rgba(255,255,255,.35)';for(let i=0;i<140;i++){const px=(i*89)%w,py=(i*157)%w;x.fillRect(px,py,1+(i%2),1)}},8,2)
const priceRailTexture=()=>fixtureTexture('fixture-price-rail',256,16,true,(x,y)=>{const cell=Math.floor(x/32),cx=x%32,tags=[[217,74,61],[227,178,60],[63,154,97],[63,127,191]];if(y<5)return tags[cell%4] as [number,number,number];if(y>=7&&y<=9&&cx>=6&&cx<=26)return [56,66,64];if(y>=11&&y<=12&&cx>=9&&cx<=23)return [122,132,128];return [246,243,233]})
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
const CLEANER_ROUTE=[[-7,-8],[7,-8],[7,10],[-7,10],[0,-11],[0,11]] as const
const productLabelCache=new Map<string,THREE.MeshStandardMaterial>()
// Displayed goods share baked vertex-coloured bodies and a single material: two draw calls per
// product instead of one per part, and no geometry rebuild or GPU upload while restocking.
const sharedProductMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.02})
type ProductTemplate={parts:{geometry:THREE.BufferGeometry;material:THREE.Material}[]}
const productTemplateCache=new Map<string,ProductTemplate>()
let glowTextureCache:THREE.DataTexture|undefined
/** Soft radial falloff used for lamp pools, fairy-light halos and decoration glow. No DOM or download. */
function glowTexture():THREE.DataTexture{
 if(glowTextureCache)return glowTextureCache
 const size=64,data=new Uint8Array(size*size*4)
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const dx=(x+.5)/size*2-1,dy=(y+.5)/size*2-1,d=Math.min(1,Math.hypot(dx,dy)),a=Math.round(Math.pow(1-d,2.2)*255),i=(y*size+x)*4;data[i]=255;data[i+1]=255;data[i+2]=255;data[i+3]=a}
 glowTextureCache=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);glowTextureCache.magFilter=THREE.LinearFilter;glowTextureCache.minFilter=THREE.LinearFilter;glowTextureCache.needsUpdate=true;return glowTextureCache
}
const QUEUE_BASE_Z=8.65
const QUEUE_SPACING=1.25
// Keep fixtures far enough apart for a shopper (including the carried basket) to pass.
 // Navigation clearance is deliberately larger than the rendered body radius so routes
 // do not send shoppers through gaps that look open to a point-agent but are not traversable.
const SHOPPER_FIXTURE_CLEARANCE=.55
const SHOPPER_NAV_RADIUS=.34
const SHOPPER_INTERACTION_RADIUS=.62
export const inPlaceAvatarClips=(clips:THREE.AnimationClip[]):THREE.AnimationClip[]=>clips.map(clip=>{const copy=clip.clone();copy.tracks=copy.tracks.filter(track=>!/^Root\.(position|quaternion|scale)$/.test(track.name));return copy})
export const AVATAR_MODEL_FORWARD_YAW = -Math.PI / 2
export const headingFromVelocity = (x:number,z:number,fallback:number):number=>Math.hypot(x,z)<.001?fallback:Math.atan2(x,z)
export const shouldSuppressVeryHighDemand = (roll:number,isShortageProduct:boolean):boolean=>!isShortageProduct&&roll<.98

export class Game {
 mode:Mode='attract'; reducedMotion=false; cameraMode:'first'|'third'='third'
 readonly scene=new THREE.Scene(); readonly camera=new THREE.PerspectiveCamera(68,1,.1,120)
 private player=new THREE.Vector3(0,0,9); private yaw=0; private avatarYaw=Math.PI; private moveVelocity=new THREE.Vector3(); private fallbackArms:THREE.Group[]=[]; private fallbackLegs:THREE.Group[]=[]; private pitch=-.06; private cameraAim=new THREE.Vector3(); private cameraReady=false; private gaitPhase=0; private t=0; private spawn=5; private shoppers:Shopper[]=[]
 private cash=250; private shopOpen=false; private revenue=0; private served=0; private staff=0; private cashierSeconds=0; private cashierMesh?:THREE.Group; private stockReservations=new Map<string,number>(); private level=1; private activeCustomer:Shopper|null=null; private cleanerSeconds=0; private cleanerMesh?:THREE.Group; private cleanerElapsed=0; private cleanerWaypoint=0; private carView:CarView='COCKPIT'; private restockerSeconds=0; private restockerMesh?:THREE.Group; private restockerPath:THREE.Vector3[]=[]; private restockerPathIndex=0; private restockerState:'idle'|'to-dock'|'to-shelf'|'stocking'|'to-bin'|'throwing'='idle'; private restockerWait=0; private restockerTimer=0; private restockerParcel?:{id:string;qty:number;mesh:THREE.Group}; private restockerFixture?:PlacedFixture; private restockerThrow?:{mesh:THREE.Group;from:THREE.Vector3;to:THREE.Vector3;t:number}; private stairLockToastAt=-10; private cashEvent?:{endsAt:number;amount:number;active:boolean}; private readonly scannerBeams=new Map<number,THREE.Mesh>(); private scanAnimations:ScanAnimation[]=[]; private stockAnimations:StockAnimation[]=[]; private checkoutTransfers:CheckoutTransfer[]=[]; private readonly cashDrawers=new Map<number,THREE.Group>(); private readonly posTerminals=new Map<number,THREE.Group>(); private cartonReturnBin?:THREE.Group; private cartonReturnZone?:THREE.Group
 private readonly storage:StorageLike|undefined=browserStorage(); private hasLoadedSave=false; private autosaveElapsed=0; private publishElapsed=0; private shortageElapsed=0; private shortageProductId?:string
 private readonly basePrices=new Map(products.map(p=>[p.id,p.price])); private readonly priceTiers=new Map<string,PricingTier>(products.map(p=>[p.id,'maintain']))
 private model?:THREE.Group; private avatarMixer?:THREE.AnimationMixer; private idleAction?:THREE.AnimationAction; private walkAction?:THREE.AnimationAction; private activeAction?:THREE.AnimationAction; private modelBaseY=0; private shopBoardTexture?:THREE.CanvasTexture; private shopBoardContext?:CanvasRenderingContext2D; private entranceDoors:THREE.Group[]=[]; private entranceDoorOpen=0; private obstacles:{x:number;z:number;w:number;d:number}[]=[]
 private readonly playerMesh=new THREE.Group(); private readonly firstPersonCarryRig=new THREE.Group(); private nextShopperOrder=1; private snapshotCache=''; private day=1; private daySales=0; private dayCosts=0; private dayLostShoppers=0; private dayReport?:DayReport; private dayElapsed:number=DAY_NIGHT.daySeconds; private electricityDebt=0; private readonly dayLength=DAY_NIGHT.cycleSeconds; private inHouse=false; private needs={hunger:100,thirst:100,energy:100,hygiene:100}; private needWarned={hunger:false,thirst:false,energy:false,hygiene:false}; private wasteMeshes:THREE.Group[]=[]; private wasteGeneration=0; private thiefCooldown=300; private thief?:{root:THREE.Group;target:THREE.Vector3;path:THREE.Vector3[];pathIndex:number;elapsed:number;repath:number;targetFixture:PlacedFixture;stolen:{id:string;fixture:PlacedFixture;mesh:THREE.Group}[];exiting:boolean};  private parkingLevel=1; private parkedCars:ParkedCar[]=[]; private shopperCars=new Map<Shopper,ParkedCar>(); private parkingSign?:BoardTexture; private parkingFreeShown=-1;
 private guardSeconds=0; private guardMesh?:THREE.Group; private cctvOn=false; private inventoryLoss=0; private guardElapsed=0; private guardCatch=0;
 private vanOrders:VanOrder[]=[]; private deliveryVans:DeliveryVan[]=[];
 private personalCar?:PersonalCar; private driving=false; private savedCar?:{x:number;z:number;heading:number};
 private parkingEvent?:{endsAt:number;amount:number;active:boolean}; private parkingBoom?:THREE.Group; private parkingBoomRaise=0; private parkingLampMats:THREE.MeshStandardMaterial[]=[]; private parkingPoolMats:THREE.MeshBasicMaterial[]=[];
 private computerOpen=false;
 private deliveries:DeliveryPackage[]=[]; private droppedPackages:DeliveryPackage[]=[]; private thrownPackages:{mesh:THREE.Group;velocity:THREE.Vector3;age:number}[]=[]; private thrownFixtures:{id:FixtureId;mesh:THREE.Group;velocity:THREE.Vector3;age:number;displayCount:number;displayedProducts:DisplayedProduct[];upper?:boolean}[]=[]; private droppedFixtures:{id:FixtureId;mesh:THREE.Group;x:number;z:number;yaw:number;displayCount:number;displayedProducts:DisplayedProduct[];upper?:boolean}[]=[]; private carrying?:DeliveryPackage; private carryMesh?:THREE.Group; private carryHands?:THREE.Group; private carryingFixture?:FixtureId; private placedDecor:PlacedDecor[]=[]; private carryingDecoration?:DecorId; private previewDecoration?:DecorationPreview; private decorationPreviewMarker?:THREE.Group; private previewFixture?:FixturePreview; private fixturePreviewMarker?:THREE.Group; private fixtures:PlacedFixture[]=[]
 private hemiLight!:THREE.HemisphereLight; private sunLight!:THREE.DirectionalLight; private readonly skyColor=new THREE.Color('#d6e6e7'); private readonly daySky=new THREE.Color('#cfe6f5'); private readonly nightSky=new THREE.Color('#02040b'); private readonly dayHemi=new THREE.Color('#f4fbff'); private readonly nightHemi=new THREE.Color('#0e1730'); private readonly dayGround=new THREE.Color('#87715a'); private readonly nightGround=new THREE.Color('#040509'); private readonly daySun=new THREE.Color('#fff1d2'); private readonly nightSun=new THREE.Color('#1b2742'); private readonly skyTopDay=new THREE.Color('#3a8fd9'); private readonly skyTopNight=new THREE.Color('#040814'); private readonly skySunDay=new THREE.Color('#ffe9a8'); private readonly skySunNight=new THREE.Color('#8fa6d6'); private skyDome?:THREE.Mesh; private skyUniforms?:{top:{value:THREE.Color};horizon:{value:THREE.Color};sun:{value:THREE.Color};night:{value:number};time:{value:number}}; private nightFactor=0; private lastNightApplied=-1; private lastNightPhase=false; private lastUpstairs=false; private roadLampPools:THREE.MeshBasicMaterial[]=[]; private roadLampGlass?:THREE.MeshStandardMaterial; private roadLampHalo?:THREE.MeshBasicMaterial; private ceilingLights:THREE.PointLight[]=[]; private ceilingLampMaterial?:THREE.MeshStandardMaterial; private switchboardLamp?:THREE.MeshStandardMaterial; private ceilingLightsOn=true; private ceilingLightLevel=1; private houseGroup=new THREE.Group(); private houseFixtures:PlacedFixture[]=[]; private houseObstacles:{x:number;z:number;w:number;d:number}[]=[]; private city?:CityLife; private town?:Town; private townObstacles:{x:number;z:number;w:number;d:number}[]=[]; private cashierView=false; private cashierLane:number|null=null; private firstFloorUnlocked=false; private upstairs=false; private firstFloor?:THREE.Group; private upstairsObstacles:{x:number;z:number;w:number;d:number}[]=[]; private readonly counterMeshes:THREE.Mesh[]=[]; private readonly registerState=new Map<number,{ctx:CanvasRenderingContext2D;texture:THREE.CanvasTexture;line:string;sub:string;amount:number;price:number;lastName:string;lastPrice:number}>(); private readonly terminalState=new Map<number,{ctx:CanvasRenderingContext2D;texture:THREE.CanvasTexture}>(); private readonly bagStations=new Map<number,THREE.Group>(); private readonly drawerOpen=new Map<number,number>(); private readonly scratchForward=new THREE.Vector3(); private readonly scratchRight=new THREE.Vector3(); private readonly scratchDelta=new THREE.Vector3(); private readonly scratchEye=new THREE.Vector3(); private readonly scratchLook=new THREE.Vector3(); private readonly scratchTarget=new THREE.Vector3(); private readonly scratchCamDesired=new THREE.Vector3(); private readonly raycaster=new THREE.Raycaster(); private readonly pointerPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-1.28); private drag?:{mesh:THREE.Group;shopper:Shopper;lane:number}; private pendingPayment?:Shopper; private pointerStart={x:0,y:0}; private pointerMoved=false; private lastApproval?:{method:'cash'|'card';total:number;approved:boolean;until:number}; private stairsGroup?:THREE.Group
 constructor(private renderer:Renderer,private input:Input,private audio:Audio,private onUpdate:(s:Snapshot)=>void,private toast:(s:string)=>void){
  this.scene.background=this.skyColor; this.scene.fog=new THREE.Fog(this.skyColor,90,900); this.camera.far=1100; this.camera.updateProjectionMatrix()
  this.hemiLight=new THREE.HemisphereLight('#f4fbff','#87715a',1.0); this.scene.add(this.hemiLight); this.makeSkyDome()
  const sun=new THREE.DirectionalLight('#fff1d2',1.5); sun.position.set(-14,24,9); sun.castShadow=true; sun.shadow.mapSize.set(this.renderer.shadowMapSize,this.renderer.shadowMapSize); sun.shadow.bias=-.0005; sun.shadow.normalBias=.05; sun.shadow.radius=4; sun.shadow.blurSamples=8; sun.shadow.camera.left=-48; sun.shadow.camera.right=48; sun.shadow.camera.top=48; sun.shadow.camera.bottom=-48; sun.shadow.camera.near=1; sun.shadow.camera.far=120; sun.target.position.set(0,0,0); this.scene.add(sun.target); this.scene.add(sun); this.sunLight=sun
  const rim=new THREE.DirectionalLight('#9cc7ff',0.45); rim.position.set(12,16,-18); this.scene.add(rim)
  this.scene.add(this.camera)
  this.firstPersonCarryRig.name='firstPersonCarryRig';this.firstPersonCarryRig.position.set(.02,-.28,-1.35);this.camera.add(this.firstPersonCarryRig); this.makeStore(); this.restoreGame(loadGameSave(this.storage)); this.updateDayNight(0,true); this.makeShopStatusBoard(); this.makeSupplierComputer();   this.makeDeliveryPoint();
  this.makeVentures();
  if(this.parkingLevel>=3&&this.claimParkingEvent()){this.persistGameState();this.toast(`Parking grand opening reward: +₹${PARKING_EVENT.amount.toLocaleString('en-IN')} added permanently to your cash.`)}
  this.grantUserCash();
  this.makeAvatar();
  // Bake the static store shell and street furniture to cut draw calls. Groups stay separate so
  // fixtures, shoppers, doors, signs with live screens and effects keep animating.
  bakeStaticGroup(this.scene,{plainStandard:true,skip:mesh=>mesh.parent!==this.scene||this.counterMeshes.includes(mesh)||mesh.userData.dynamic===true})
  if(this.carrying&&this.carryMesh)this.mountCarriedParcel(this.carryMesh); if(this.carryingFixture){const id=this.carryingFixture as FixtureId;this.previewFixture={id,mesh:this.makeFixtureMesh(id,true),x:this.player.x,z:this.player.z,yaw:this.yaw,rotation:0,valid:false,displayCount:0,displayedProducts:[]};this.updateFixturePreview()} this.camera.position.set(0,5,18); this.publish()
  if(typeof window!=='undefined')window.addEventListener('pagehide',()=>this.persistGameState())
  // The saved and synchronized model is staged through WebDev Storage; primitive avatar remains a resilient fallback.
  const managerModelUrl=import.meta.env.VITE_MANAGER_MODEL_URL||'/manus-storage/public/game/sha256/4ae9f19fce3fd6628aa39f43ff569e685b2c3356debbd9049471d536b2282aca.glb'
  new GLTFLoader().load(managerModelUrl,g=>{const bounds=new THREE.Box3().setFromObject(g.scene),height=Math.max(.1,bounds.getSize(new THREE.Vector3()).y),visual=new THREE.Group();visual.name='avatarTravelFacingRoot';g.scene.rotation.y=AVATAR_MODEL_FORWARD_YAW;g.scene.scale.setScalar(1.72/height);visual.add(g.scene);this.model=visual;this.modelBaseY=-bounds.min.y*g.scene.scale.y;visual.visible=false;visual.traverse(o=>{if((o as THREE.Mesh).isMesh){o.castShadow=true;o.frustumCulled=false}});this.scene.add(visual);if(this.carrying&&this.carryMesh)this.mountCarriedParcel(this.carryMesh);if(g.animations.length){const inPlaceClips=inPlaceAvatarClips(g.animations);this.avatarMixer=new THREE.AnimationMixer(visual);const idle=inPlaceClips.find(a=>/idle/i.test(a.name))??inPlaceClips[0],walk=inPlaceClips.find(a=>/walk/i.test(a.name));this.idleAction=this.avatarMixer.clipAction(idle);this.walkAction=walk?this.avatarMixer.clipAction(walk):undefined;this.idleAction.play();this.activeAction=this.idleAction}},undefined,()=>{})
 }
 getStats():Snapshot{return this.snapshot()}
 debugShoppers():{
  aiOrder:number;phase:Shopper['phase'];x:number;z:number;target:{x:number;y:number;z:number};targetDistance:number;withinReach:boolean;
  pathLength:number;pathIndex:number;speed:number;blockedTimer:number;progressTimer:number;recoveryFailures:number;repathCooldown:number;
  shoppingIndex:number;planLength:number;itemCount:number;scannedCount:number;browseTimer:number;queueTimer:number;checkoutStage:Shopper['checkoutStage'];cashierSeconds:number;
  rootVisible:boolean;rootAttached:boolean
 }[]{return this.shoppers.map(c=>({
  aiOrder:c.aiOrder,phase:c.phase,x:c.root.position.x,z:c.root.position.z,target:{x:c.target.x,y:c.target.y,z:c.target.z},
  targetDistance:c.root.position.distanceTo(c.target),withinReach:this.shopperWithinReach(c.root.position,c.target),
  pathLength:c.path.length,pathIndex:c.pathIndex,waypointDistance:c.path[c.pathIndex]?.distanceTo(c.root.position)??null,progressBaseline:Number.isFinite(c.lastGoalDistance)?c.lastGoalDistance:null,speed:c.velocity.length(),blockedTimer:c.blockedTimer,progressTimer:c.progressTimer,
  recoveryFailures:c.recoveryFailures,repathCooldown:c.repathCooldown,shoppingIndex:c.shoppingIndex,planLength:c.shoppingPlan.length,
  itemCount:c.items.length,scannedCount:c.scanned,browseTimer:c.timer,queueTimer:c.queueTimer,checkoutStage:c.checkoutStage,cashierSeconds:this.cashierSeconds,
  rootVisible:c.root.visible,rootAttached:c.root.parent!==null
 }))}
 start():void{if(!this.hasLoadedSave)this.releaseHeldItems();this.mode='playing';this.computerOpen=false;this.shopOpen=true;if(!this.hasLoadedSave){this.player.set(0,0,9);this.yaw=0;this.pitch=-.06;this.avatarYaw=Math.PI}this.moveVelocity.set(0,0,0);this.cameraReady=false;this.updateShopStatusBoard();const eventGranted=this.claimCashEvent();this.toast(eventGranted?`Cash event started: everyone gets ₹${CASH_EVENT_AMOUNT.toLocaleString('en-IN')}! It lasts only 10 minutes.`:(this.hasLoadedSave?'Welcome back — your store was restored and auto-saves on this device.':'Small shop, big plans: scan shoppers, earn cash, then buy and place new fixtures from the computer.'));this.publish()}
 private claimCashEvent():boolean{if(!this.storage)return false;const now=Date.now();let raw:string|null=null;try{raw=this.storage.getItem(CASH_EVENT_KEY)}catch{}const result=startCashEvent(raw,now);if(result.grant>0){this.cash+=result.grant;try{this.storage.setItem(CASH_EVENT_KEY,JSON.stringify(result.state))}catch{}this.cashEvent={endsAt:result.state.endsAt,amount:result.grant,active:true};this.persistGameState();return true}this.cashEvent={endsAt:result.state.endsAt,amount:CASH_EVENT_AMOUNT,active:result.state.endsAt>now};return false}
 checkCashEvent():void{let changed=false;if(this.cashEvent?.active&&Date.now()>=this.cashEvent.endsAt){this.cashEvent={...this.cashEvent,active:false};this.toast('The 10-minute cash event has ended.');changed=true}if(this.parkingEvent?.active&&Date.now()>=this.parkingEvent.endsAt){this.parkingEvent={...this.parkingEvent,active:false};this.toast('The 10-minute parking lot grand opening event has ended.');changed=true}if(changed)this.publish()}
 toggleShop():void{this.shopOpen=!this.shopOpen;if(this.shopOpen)this.spawn=Math.min(this.spawn,2);this.updateShopStatusBoard();this.toast(this.shopOpen?'Market open — shoppers can enter.':'Market closed — no new shoppers will enter.');this.publish()}
 toggleCeilingLights():void{this.ceilingLightsOn=!this.ceilingLightsOn;this.toast(this.ceilingLightsOn?'Market lights on.':'Market lights off.');this.publish()}
 toggleFridge():void{const fixture=this.nearestFridge();if(!fixture){this.toast('Move close to a placed fridge to use its doors.');return}const open=!this.fridgeDoorOpen(fixture);fixture.mesh.userData.fridgeOpen=open;fixture.mesh.userData.fridgeOverrideUntil=this.t+4;this.toast(open?'Fridge doors opening.':'Fridge doors closing.');this.publish()}
 pause():void{if(this.mode==='playing'){this.mode='paused';this.computerOpen=false;this.publish()}} resume():void{if(this.mode==='paused')this.mode='playing'} toTitle():void{this.releaseHeldItems();this.persistGameState();this.computerOpen=false;this.shopOpen=false;this.mode='attract';this.updateShopStatusBoard();this.publish()} closeComputer():void{if(this.computerOpen){this.computerOpen=false;this.publish()}} setQuality(q:Quality):void{this.renderer.applyQuality(q);const size=this.renderer.shadowMapSize;if(this.sunLight.shadow.mapSize.x!==size){this.sunLight.shadow.mapSize.set(size,size);this.sunLight.shadow.map?.dispose();this.sunLight.shadow.map=null}}
 setCamera():void{if(this.driving){const index=CAR_VIEWS.indexOf(this.carView);this.carView=CAR_VIEWS[(index+1)%CAR_VIEWS.length];this.toast(`Car camera: ${this.carView[0]+this.carView.slice(1).toLowerCase()} view`);this.publish();return}this.cameraMode=this.cameraMode==='first'?'third':'first';this.toast(`${this.cameraMode==='first'?'First':'Third'}-person view`);this.publish()}
 orderDelivery(id:string,requestedCartons?:number,options?:{supplier?:SupplierId;express?:boolean}):void{
  if(!this.computerOpen)return
  const p=products.find(item=>item.id===id);if(!p)return
  const needsFridge=p.category==='Chilled'||p.category==='Drinks',needsHatstand=p.category==='Accessories'
  if((needsFridge&&!this.fixtures.some(f=>f.id==='fridge'))||(p.category==='Produce'&&!this.fixtures.some(f=>f.id==='produce'))||(needsHatstand&&!this.fixtures.some(f=>f.id==='hatstand'))){this.toast(needsFridge?'Buy and place a fridge before ordering chilled drinks.':needsHatstand?'Buy and place a hatstand before ordering hats and caps.':'Buy and place a produce stand before ordering produce.');return}
  const supplier=options?.supplier??'local',delayed=!!options&&options.express!==true
  const cartonCost=options?cartonPrice(p.cost,supplier,options.express===true):p.cost*ITEMS_PER_CARTON
  const cartons=requestedCartons===undefined?Math.min(MAX_ORDER_CARTONS,Math.floor(this.cash/cartonCost)):Number.isSafeInteger(requestedCartons)&&requestedCartons>0&&requestedCartons<=MAX_ORDER_CARTONS?requestedCartons:0
  if(!cartons){this.toast(`Enter a whole number of cartons from 1 to ${MAX_ORDER_CARTONS}.`);return}
  const items=cartons*ITEMS_PER_CARTON,cost=cartons*cartonCost
  if(this.cash<cost){this.toast(`Not enough cash for ${cartons} cartons: ₹${cost} total; current balance ₹${this.cash}. No cartons were ordered.`);return}
  this.cash-=cost;this.dayCosts+=cost
  if(delayed){const info=supplierById(supplier);this.vanOrders.push({id,supplier,cartons,eta:info.delay});this.audio.play('pickup');this.toast(`Order placed with ${info.name}: ${p.name} ×${cartons} carton${cartons===1?'':'s'} (${items} items) for ₹${cost}. The delivery van arrives in ${info.delay} s.`);this.publish();return}
  for(let index=0;index<cartons;index++){const parcel=this.makeParcel(p);this.deliveries.push({id,qty:ITEMS_PER_CARTON,mesh:parcel});this.scene.add(parcel)}
  this.positionDeliveryParcels();this.audio.play('pickup');this.toast(`Order placed: ${p.name} ×${cartons} carton${cartons===1?'':'s'} (${items} items) for ₹${cost}. Collect ${cartons===1?'it':'them'} at the delivery point.`);this.publish()
 }
 setPriceTier(id:string,tier:PricingTier):void{if(!this.computerOpen)return;const product=products.find(item=>item.id===id);if(!product)return;this.priceTiers.set(id,tier);const base=this.basePrices.get(id)??product.price;product.price=tier==='loss'?Math.max(1,Math.round(product.cost*.85)):tier==='maintain'?base:tier==='profit'?Math.round(base*1.3):Math.max(Math.round(base*2),Math.round(product.cost*2));this.refreshProductPriceLabel(product);this.toast(`${product.name}: ${tier==='very-high'?'Very High':tier} price set to ₹${product.price}.`);this.publish()}
 buyDecoration(id:string):void{if(!this.computerOpen)return;const item=decorCatalog.find(d=>d.id===id);if(!item)return;if(this.carrying||this.carryingFixture||this.carryingDecoration){this.toast('Free your hands before buying a decoration.');return}if(this.cash<item.cost){this.toast(`${item.name} costs ₹${item.cost}. Serve customers to earn more.`);return}this.cash-=item.cost;this.dayCosts+=item.cost;this.computerOpen=false;this.carryingDecoration=item.id;const mesh=this.makeDecorationMesh(item.id);mesh.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh){const material=(m.material as THREE.MeshStandardMaterial).clone();m.userData.decorEmissive={color:material.emissive.getHex(),intensity:material.emissiveIntensity};material.transparent=true;material.opacity=.52;material.depthWrite=false;material.emissive.set('#62d99a');material.emissiveIntensity=.18;m.material=material}});this.previewDecoration={id:item.id,mesh,x:this.player.x,z:this.player.z,yaw:this.yaw,rotation:0,valid:false};this.updateDecorationPreview();this.audio.play('pickup');this.toast(`Bought ${item.name}. Move to a clear spot, rotate, then press PLACE.`);this.publish()}
 buyFixture(id:string):void{if(!this.computerOpen)return;const item=fixtureCatalog.find(f=>f.id===id);if(!item)return;if(this.carrying||this.carryingFixture){this.toast('Free your hands before buying a fixture. Use THROW or PLACE first.');return}if(this.cash<item.cost){this.toast(`${item.name} costs ₹${item.cost}. Serve customers to earn more.`);return}this.cash-=item.cost;this.dayCosts+=item.cost;this.computerOpen=false;this.carryingFixture=item.id;const mesh=this.makeFixtureMesh(item.id,true);mesh.visible=false;this.previewFixture={id:item.id,mesh,x:this.player.x,z:this.player.z,yaw:this.yaw,rotation:0,valid:false,displayCount:0,displayedProducts:[]};this.updateFixturePreview();this.audio.play('pickup');this.toast(`Bought ${item.name}. Walk and look to position it, tap PLACE to set it down, or ROTATE to turn it.`);this.publish()}
 placeOrThrow():void{if(this.carryingDecoration){this.discardCarriedDecoration();return}if(this.carryingFixture){this.throwFixture();return}if(this.carrying){const dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));this.carrying.mesh.visible=true;this.scene.add(this.carrying.mesh);this.carrying.mesh.position.set(this.player.x+dir.x*.55,.7,this.player.z+dir.z*.55);this.thrownPackages.push({mesh:this.carrying.mesh,velocity:new THREE.Vector3(dir.x*3.2,1.7,dir.z*3.2),age:0});this.droppedPackages.push(this.carrying);this.carrying=undefined;this.carryMesh=undefined;this.carryHands?.parent?.remove(this.carryHands);this.carryHands=undefined;this.toast('Product dropped. Walk up and press USE to pick it up again.');this.publish()}}
 rotateFixture():void{if(this.previewDecoration){this.previewDecoration.rotation+=Math.PI/2;this.updateDecorationPreview();this.publish();return}if(!this.previewFixture)return;this.previewFixture.rotation+=Math.PI/2;this.updateFixturePreview();this.publish()}
 hire():void{if(this.cashierSeconds>0){this.toast(`Your cashier is already on shift for ${this.formatShift(this.cashierSeconds)} more.`);return}if(this.cash<600){this.toast('Renting a cashier for one hour costs ₹600.');return}this.cash-=600;this.dayCosts+=600;this.staff=1;this.cashierSeconds=3600;for(const shopper of this.shoppers)if(shopper.phase==='queue')shopper.timer=Math.max(2,8-this.staff*1.6);if(this.cashierMesh)this.scene.remove(this.cashierMesh);this.cashierMesh=this.makeCashierMesh();this.scene.add(this.cashierMesh);this.toast('Cashier rented for one hour. They are at checkout and will serve customers automatically.');this.publish()}
 hireCleaner():void{if(this.cleanerSeconds>0){this.toast(`Your cleaner is already on shift for ${this.formatShift(this.cleanerSeconds)} more.`);return}if(this.cash<100){this.toast('Hiring a cleaner for one hour costs ₹100.');return}this.cash-=100;this.dayCosts+=100;this.cleanerSeconds=3600;if(this.cleanerMesh)this.scene.remove(this.cleanerMesh);this.cleanerMesh=this.makeCleanerMesh();this.scene.add(this.cleanerMesh);this.toast('Cleaner hired for one hour at ₹100. They will sweep litter and spills around the market.');this.publish()}
 private makeCleanerMesh():THREE.Group{const root=new THREE.Group(),shirt=mat('#1f7a5a',.62),apron=mat('#f0c94d',.55),skin=mat('#b57a55'),hair=mat('#2a2420'),pants=mat('#2f3d44'),dark=mat('#26302f');const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.27,.42,4,12),shirt);torso.position.y=1.02;torso.castShadow=true;root.add(torso);const front=new THREE.Mesh(new THREE.BoxGeometry(.36,.5,.055),apron);front.position.set(0,.9,.235);root.add(front);const head=new THREE.Mesh(new THREE.SphereGeometry(.22,16,12),skin);head.position.y=1.58;head.castShadow=true;root.add(head);const cap=new THREE.Mesh(new THREE.SphereGeometry(.225,14,10),hair);cap.scale.y=.45;cap.position.set(0,1.72,-.015);root.add(cap);for(const side of [-1,1]){const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.075,.28,3,9),shirt);arm.position.set(side*.31,1.0,0);root.add(arm);const hand=new THREE.Mesh(new THREE.SphereGeometry(.07,10,8),skin);hand.position.set(side*.31,.78,0);root.add(hand);const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.09,.34,3,10),pants);leg.position.set(side*.13,.34,0);root.add(leg);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.15,.09,.25),dark);shoe.position.set(side*.13,.06,.05);root.add(shoe)}const broom=new THREE.Group();const stick=new THREE.Mesh(new THREE.CylinderGeometry(.022,.022,1.25,8),mat('#8a5a34',.7));stick.position.y=.55;broom.add(stick);const bristles=new THREE.Mesh(new THREE.BoxGeometry(.34,.07,.12),mat('#d9b65a',.85));bristles.position.y=-.08;broom.add(bristles);broom.position.set(.42,.12,.28);broom.rotation.x=-.22;root.add(broom);root.position.set(-6,0,3);root.userData.role='cleaner';return root}
 private updateTown(dt:number):void{if(!this.town)return;this.town.update(dt,this.player.x,this.player.z);this.townObstacles=this.town.obstacles}
 private updateCleaner(dt:number):void{if(this.cleanerSeconds<=0)return;this.cleanerSeconds=Math.max(0,this.cleanerSeconds-dt);if(this.cleanerSeconds===0){if(this.cleanerMesh){this.scene.remove(this.cleanerMesh);this.cleanerMesh=undefined}this.toast('Cleaner shift finished. Hire another cleaner from the store office.');this.publish();return}const mesh=this.cleanerMesh;if(!mesh)return;this.cleanerElapsed+=dt;const target=CLEANER_ROUTE[this.cleanerWaypoint%CLEANER_ROUTE.length],dx=target[0]-mesh.position.x,dz=target[1]-mesh.position.z,dist=Math.hypot(dx,dz);if(dist<.3)this.cleanerWaypoint=(this.cleanerWaypoint+1)%CLEANER_ROUTE.length;else{const step=Math.min(dist,1.9*dt);mesh.position.x+=dx/dist*step;mesh.position.z+=dz/dist*step;mesh.rotation.y=Math.atan2(dx,dz)}if(this.cleanerElapsed>=1.4){this.cleanerElapsed=0;const index=this.wasteMeshes.length?Math.floor(Math.random()*this.wasteMeshes.length):-1;if(index>=0){const [waste]=this.wasteMeshes.splice(index,1);this.scene.remove(waste);waste.traverse(o=>{if((o as THREE.Mesh).isMesh){const m=o as THREE.Mesh;m.geometry.dispose();for(const material of(Array.isArray(m.material)?m.material:[m.material]))material.dispose()}});this.publish()}}}
 private formatShift(seconds:number):string{const value=Math.max(0,Math.ceil(seconds)),minutes=Math.floor(value/60),hours=Math.floor(minutes/60);return `${hours}h ${String(minutes%60).padStart(2,'0')}m ${String(value%60).padStart(2,'0')}s`}
 hireRestocker():void{if(this.restockerSeconds>0){this.toast(`Your stock clerk is already on shift for ${this.formatShift(this.restockerSeconds)} more.`);return}if(this.cash<350){this.toast('Hiring a stock clerk for one hour costs ₹350.');return}this.cash-=350;this.dayCosts+=350;this.restockerSeconds=3600;if(this.restockerMesh){this.scene.remove(this.restockerMesh);this.restockerMesh=undefined}this.restockerMesh=this.makeRestockerMesh();this.scene.add(this.restockerMesh);this.restockerState='idle';this.restockerWait=.5;this.toast('Stock clerk hired for one hour at ₹350. They carry cartons from the loading bay to shelves, then throw empty cartons into the recycling bin.');this.publish()}
 private makeRestockerMesh():THREE.Group{
  const root=new THREE.Group(),shirt=mat('#2b5f8c',.62),apron=mat('#f08a2e',.58),skin=mat('#b57a55'),pants=mat('#2c3540'),dark=mat('#26302f'),capMat=mat('#f2c14e',.6)
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.26,.4,4,12),shirt);torso.position.y=1.03;root.add(torso)
  const front=new THREE.Mesh(new THREE.BoxGeometry(.34,.48,.05),apron);front.position.set(0,.9,.23);root.add(front)
  const pocket=new THREE.Mesh(new THREE.BoxGeometry(.18,.12,.02),mat('#d9741f',.7));pocket.position.set(0,.82,.262);root.add(pocket)
  const head=new THREE.Mesh(new THREE.SphereGeometry(.215,16,12),skin);head.position.y=1.58;root.add(head)
  const cap=new THREE.Mesh(new THREE.CylinderGeometry(.2,.225,.12,16),capMat);cap.position.y=1.76;root.add(cap)
  const brim=new THREE.Mesh(new THREE.BoxGeometry(.26,.03,.2),capMat);brim.position.set(0,1.71,.2);root.add(brim)
  const arms:THREE.Group[]=[],legs:THREE.Group[]=[]
  for(const side of [-1,1]){
   const arm=new THREE.Group();arm.position.set(side*.31,1.3,0);const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.07,.28,3,9),shirt);sleeve.position.y=-.17;arm.add(sleeve);const hand=new THREE.Mesh(new THREE.SphereGeometry(.07,10,8),skin);hand.position.y=-.37;arm.add(hand);root.add(arm);arms.push(arm)
   const leg=new THREE.Group();leg.position.set(side*.13,.66,0);const trouser=new THREE.Mesh(new THREE.CapsuleGeometry(.09,.4,3,10),pants);trouser.position.y=-.27;leg.add(trouser);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.15,.09,.25),dark);shoe.position.set(0,-.61,.05);leg.add(shoe);root.add(leg);legs.push(leg)
  }
  root.position.set(5.2,0,16.08);root.rotation.y=Math.PI;root.userData.role='restocker';root.userData.arms=arms;root.userData.legs=legs;root.userData.walk=0;root.traverse(o=>{if((o as THREE.Mesh).isMesh)(o as THREE.Mesh).castShadow=true});return root
 }
 private pickRestockJob():{index:number;parcel:DeliveryPackage;product:StockItem;fixture:PlacedFixture}|undefined{
  for(let index=0;index<this.deliveries.length;index++){
   const parcel=this.deliveries[index],product=products.find(item=>item.id===parcel.id)
   if(!product||parcel.qty<=0)continue
   if(product.qty+parcel.qty>product.max)continue
   const fixture=this.fixtures.filter(f=>!f.house&&!f.upper&&this.fixtureAccepts(f,product)&&f.displayedProducts.length+parcel.qty<=this.fixtureDisplayCapacity(f.id)).sort((a,b)=>Math.hypot(a.x-5.2,a.z-16.2)-Math.hypot(b.x-5.2,b.z-16.2))[0]
   if(fixture)return{index,parcel,product,fixture}
  }
  return undefined
 }
 private walkRestocker(dt:number,speed=2.5):boolean{
  const mesh=this.restockerMesh;if(!mesh)return true
  const legs=mesh.userData.legs as THREE.Group[],arms=mesh.userData.arms as THREE.Group[]
  while(this.restockerPathIndex<this.restockerPath.length){
   const wp=this.restockerPath[this.restockerPathIndex],dx=wp.x-mesh.position.x,dz=wp.z-mesh.position.z,dist=Math.hypot(dx,dz)
   if(dist<.28){this.restockerPathIndex++;continue}
   const step=Math.min(dist,speed*dt);mesh.position.x+=dx/dist*step;mesh.position.z+=dz/dist*step;mesh.rotation.y=Math.atan2(dx,dz)
   const walk=(mesh.userData.walk??0)+dt*9.5;mesh.userData.walk=walk;legs[0].rotation.x=Math.sin(walk)*.55;legs[1].rotation.x=-Math.sin(walk)*.55
   if(!this.restockerParcel){arms[0].rotation.x=-Math.sin(walk)*.4;arms[1].rotation.x=Math.sin(walk)*.4}
   return false
  }
  return true
 }
 private finishRestockerShift():void{
  if(this.restockerThrow){const thrown=this.restockerThrow;thrown.mesh.parent?.remove(thrown.mesh);this.disposeProductMesh(thrown.mesh);this.restockerThrow=undefined}
  const parcel=this.restockerParcel;this.restockerParcel=undefined;this.restockerFixture=undefined
  if(parcel){parcel.mesh.parent?.remove(parcel.mesh);parcel.mesh.userData.cartonOpened=false;const flaps=parcel.mesh.userData.cartonFlaps as THREE.Group[]|undefined;if(flaps){flaps[0].rotation.x=0;flaps[1].rotation.x=0}parcel.mesh.rotation.set(0,0,0);parcel.mesh.scale.setScalar(1)
   if(parcel.qty>0){this.scene.add(parcel.mesh);this.deliveries.push({id:parcel.id,qty:parcel.qty,mesh:parcel.mesh});this.positionDeliveryParcels()}else{this.scene.add(parcel.mesh);this.disposeProductMesh(parcel.mesh)}
  }
  if(this.restockerMesh){this.scene.remove(this.restockerMesh);this.restockerMesh=undefined}
  this.restockerState='idle';this.restockerPath=[];this.restockerPathIndex=0;this.restockerWait=.6
  this.toast('Stock clerk shift finished. Hire another stock clerk from the store office.');this.publish()
 }
 private updateRestocker(dt:number):void{
  if(this.restockerSeconds<=0&&!this.restockerMesh&&!this.restockerThrow)return
  if(this.restockerSeconds>0){this.restockerSeconds=Math.max(0,this.restockerSeconds-dt);if(this.restockerSeconds===0){this.finishRestockerShift();return}}
  const mesh=this.restockerMesh;if(!mesh)return
  const arms=mesh.userData.arms as THREE.Group[],legs=mesh.userData.legs as THREE.Group[]
  const carryArms=()=>{for(const arm of arms)arm.rotation.x=-1.05}
  const idleLimbs=()=>{mesh.userData.walk=0;for(const leg of legs)leg.rotation.x*=.7;for(const arm of arms)arm.rotation.x*=.7}
  if(this.restockerThrow){
   const thrown=this.restockerThrow;thrown.t+=dt/.5
   const t=Math.min(1,thrown.t),pos=thrown.from.clone().lerp(thrown.to,t);pos.y+=Math.sin(Math.PI*t)*1.1;thrown.mesh.position.copy(pos);thrown.mesh.rotation.x+=dt*4.5;thrown.mesh.rotation.z+=dt*2.3
   if(thrown.t>=1){thrown.mesh.parent?.remove(thrown.mesh);this.disposeProductMesh(thrown.mesh);this.restockerThrow=undefined}
  }
  if(this.restockerState==='to-dock'){
   if(this.walkRestocker(dt)){this.restockerState='idle';this.restockerWait=.2;mesh.rotation.y=Math.PI;idleLimbs()}
   return
  }
  if(this.restockerState==='idle'){
   idleLimbs();mesh.rotation.y+=(Math.PI-mesh.rotation.y)*Math.min(1,dt*4)
   if(Math.hypot(mesh.position.x-5.2,mesh.position.z-16.08)>.9){const start=mesh.position.clone(),door=new THREE.Vector3(0,0,15);this.restockerPath=[...this.findShopperPath(start,door),door.clone(),new THREE.Vector3(5.2,0,16.08)];this.restockerPathIndex=0;this.restockerState='to-dock';return}
   this.restockerWait-=dt;if(this.restockerWait>0)return
   this.restockerWait=.6
   const job=this.pickRestockJob();if(!job)return
   this.deliveries.splice(job.index,1);this.positionDeliveryParcels()
   job.parcel.mesh.parent?.remove(job.parcel.mesh);mesh.add(job.parcel.mesh);job.parcel.mesh.position.set(0,.78,.4);job.parcel.mesh.rotation.set(0,0,0);job.parcel.mesh.scale.setScalar(.95)
   this.restockerParcel={id:job.product.id,qty:job.parcel.qty,mesh:job.parcel.mesh};this.restockerFixture=job.fixture
   const approach=this.getFixtureApproachPoint(job.fixture,new THREE.Vector3(0,0,15))??new THREE.Vector3(job.fixture.x,0,job.fixture.z),door=new THREE.Vector3(0,0,15)
   this.restockerPath=[door.clone(),...this.findShopperPath(door,approach),approach.clone()];this.restockerPathIndex=0;this.restockerState='to-shelf';carryArms()
   return
  }
  if(this.restockerState==='to-shelf'){
   carryArms()
   if(this.walkRestocker(dt)){const fixture=this.restockerFixture;if(fixture)mesh.rotation.y=Math.atan2(fixture.x-mesh.position.x,fixture.z-mesh.position.z);idleLimbs();this.restockerState='stocking';this.restockerTimer=.65}
   return
  }
  if(this.restockerState==='stocking'){
   this.restockerTimer-=dt;arms[0].rotation.x=-1.2+Math.sin(this.t*14)*.22
   if(this.restockerTimer>0)return
   const parcel=this.restockerParcel,fixture=this.restockerFixture,product=parcel?products.find(item=>item.id===parcel.id):undefined
   if(parcel&&fixture&&product){
    const room=Math.max(0,this.fixtureDisplayCapacity(fixture.id)-fixture.displayedProducts.length),stockRoom=Math.max(0,product.max-product.qty),amount=Math.min(parcel.qty,room,stockRoom)
    if(amount>0){this.addShelfProducts(product,amount,fixture,new THREE.Vector3(mesh.position.x,1.15,mesh.position.z));product.qty+=amount;parcel.qty-=amount}
   }
   if(parcel&&parcel.qty>0){const carton=parcel.mesh;mesh.remove(carton);carton.rotation.set(0,0,0);carton.scale.setScalar(1);this.scene.add(carton);this.deliveries.push({id:parcel.id,qty:parcel.qty,mesh:carton});this.positionDeliveryParcels();this.restockerParcel=undefined}
   else if(parcel){parcel.mesh.userData.cartonOpened=true;const flaps=parcel.mesh.userData.cartonFlaps as THREE.Group[]|undefined;if(flaps){flaps[0].rotation.x=1.5;flaps[1].rotation.x=-1.5}}
   this.restockerFixture=undefined
   if(this.restockerParcel){const start=mesh.position.clone(),door=new THREE.Vector3(0,0,15);this.restockerPath=[...this.findShopperPath(start,door),door.clone(),new THREE.Vector3(-3.2,0,17.0)];this.restockerPathIndex=0;this.restockerState='to-bin'}
   else{this.restockerState='idle';this.restockerWait=.7}
   return
  }
  if(this.restockerState==='to-bin'){
   carryArms()
   if(this.walkRestocker(dt)){
    const parcel=this.restockerParcel;this.restockerParcel=undefined
    if(parcel){const from=parcel.mesh.getWorldPosition(new THREE.Vector3());if(parcel.mesh.parent!==this.scene){parcel.mesh.parent?.remove(parcel.mesh);this.scene.add(parcel.mesh)}parcel.mesh.position.copy(from);this.restockerThrow={mesh:parcel.mesh,from,to:new THREE.Vector3(-3.2,.98,18.2),t:0}}
    this.restockerState='idle';this.restockerWait=1.2;this.restockerPath=[];idleLimbs();mesh.rotation.y=.2
   }
  }
 }
 private updateCashier(dt:number):void{if(this.cashierSeconds<=0)return;this.cashierSeconds=Math.max(0,this.cashierSeconds-dt);if(this.cashierSeconds===0){this.staff=0;if(this.cashierMesh){this.scene.remove(this.cashierMesh);this.cashierMesh=undefined}this.toast('Cashier shift finished. Rent another one from the store office.');this.publish()}}
 expand():void{if(this.level>=3){this.toast('The store is fully expanded');return}const cost=this.level===1?1200:2400;if(this.cash<cost){this.toast(`Expansion needs ₹${cost}`);return}this.cash-=cost;this.dayCosts+=cost;this.level++;this.toast(`Store expanded to level ${this.level}! More shoppers will visit. Buy and place the aisles you want.`);this.publish()}
 step(dt:number):void{this.checkCashEvent();const move=this.input.move,look=this.input.takeLook();this.yaw-=look.x;this.pitch=clamp(this.pitch+look.y,-.85,1.05);this.updateCashier(dt);this.updateCleaner(dt);this.updateRestocker(dt);if(this.mode==='playing'){this.dayElapsed+=dt;if(this.dayElapsed>=this.dayLength){this.dayElapsed-=this.dayLength;this.advanceDay()}this.updateNeeds(dt);this.updateVentures(dt);this.autosaveElapsed+=dt;if(this.autosaveElapsed>=2){this.autosaveElapsed%=2;this.persistGameState()}this.shortageElapsed+=dt*60;if(this.shortageElapsed>=5*60*60)this.announceShortage()}if(this.mode!=='playing'||this.computerOpen){this.input.consume('interact');this.input.consume('camera');this.input.consume('throw');this.input.consume('rotate');this.input.consume('fridge');return}
  if(this.input.consume('camera'))this.setCamera()
  if(this.driving){
   this.updateDriving(dt,move)
   if(this.input.consume('interact'))this.exitPersonalCar()
   this.input.consume('throw');this.input.consume('rotate');this.input.consume('fridge')
  }else{
   if(this.cashierView&&(Math.abs(move.x)>.1||Math.abs(move.y)>.1))this.closeCashierView()
   if(this.input.consume('shop'))this.toggleShop()
   const forward=this.scratchForward.set(-Math.sin(this.yaw),0,-Math.cos(this.yaw)),right=this.scratchRight.set(Math.cos(this.yaw),0,-Math.sin(this.yaw));const desiredVelocity=forward.multiplyScalar(move.y).add(right.multiplyScalar(move.x));if(desiredVelocity.lengthSq()>1)desiredVelocity.normalize();desiredVelocity.multiplyScalar((this.input.held('sprint')?6.2:4.2)*(this.needs.energy<15?.82:1));const accel=desiredVelocity.lengthSq()>.001?12:18;this.moveVelocity.lerp(desiredVelocity,1-Math.exp(-accel*dt));const delta=this.scratchDelta.copy(this.moveVelocity).multiplyScalar(dt);this.movePlayer(delta);const travelX=this.moveVelocity.x,travelZ=this.moveVelocity.z;if(Math.hypot(travelX,travelZ)>.16){const heading=headingFromVelocity(travelX,travelZ,this.avatarYaw),difference=Math.atan2(Math.sin(heading-this.avatarYaw),Math.cos(heading-this.avatarYaw));this.avatarYaw+=difference*(1-Math.exp(-12*dt))}
   if(this.input.consume('interact'))this.interact()
   if(this.input.consume('throw'))this.placeOrThrow()
   if(this.input.consume('rotate'))this.rotateFixture()
   if(this.input.consume('fridge'))this.toggleFridge()
  }
  const cleanlinessPenalty=Math.floor(this.wasteMeshes.length/5),customerLimit=Math.max(1,Math.min(3+this.level,7)-cleanlinessPenalty);this.spawn-=dt;if(this.shopOpen&&this.spawn<=0&&this.shoppers.length<customerLimit&&this.freeParkingSpot()>=0){this.spawn=6+Math.random()*11+Math.max(0,this.shoppers.length-3)*1.4+this.wasteMeshes.length*.28;this.spawnShopper(true)}
  this.updateShopperBrowsePacing(dt);this.updateShoppers(dt);this.updateUnattendedCheckout(dt);this.updateThief(dt);this.updateEntranceDoors(dt);this.townObstacles=this.town?.obstacles??this.townObstacles;this.publishElapsed+=dt;if(this.publishElapsed>=.1){this.publishElapsed=0;this.publish()} }
 render(_alpha:number,dt:number):void{
  this.t+=dt
  this.updateDayNight(dt)
  this.city?.update(dt)
  this.updateTown(dt)
  if(this.skyUniforms)this.skyUniforms.time.value=this.t
  if(this.parkingBoom){const busy=this.parkedCars.some(car=>car.state!=='parked');this.parkingBoomRaise+=((busy?1:0)-this.parkingBoomRaise)*(1-Math.exp(-6*dt));this.parkingBoom.rotation.z=this.parkingBoomRaise*1.12}
  this.updateScanAnimations(dt)
  this.updateStockAnimations(dt)
  this.updateCheckoutTransfers(dt)
  this.updateCheckoutVisuals()
  this.updateCartonFlaps(dt)
  this.updateCartonBinHighlight()
  this.updateFridgeDoors(dt)
  const forward=this.scratchForward.set(-Math.sin(this.yaw),0,-Math.cos(this.yaw))
  if(this.carrying&&this.carryMesh){const expectedParent=this.cameraMode==='first'?this.firstPersonCarryRig:(this.model??this.playerMesh);if(this.carryMesh.parent!==expectedParent)this.mountCarriedParcel(this.carryMesh)}
  this.firstPersonCarryRig.visible=!!this.carrying&&this.cameraMode==='first'
  if(this.carryMesh)this.carryMesh.visible=!!this.carrying
  if(this.carryHands)this.carryHands.visible=!!this.carrying
  this.updateFixturePreview()
  this.updateDecorationPreview()
  this.updateThrownPackages(dt)
  if(this.cashierView&&this.cashierLane!==null){
   const lane=this.cashierLane,eye=this.scratchEye.set(lane,2.95,4.05),look=this.scratchLook.set(lane+.12,1.18,7.2)
   this.applyCameraPose(eye,look,dt)
   this.playerMesh.visible=false
   if(this.model)this.model.visible=false
  }else if(this.driving&&this.personalCar){
   const car=this.personalCar,sinH=Math.sin(car.heading),cosH=Math.cos(car.heading),carFwdX=sinH,carFwdZ=cosH,rightX=cosH,rightZ=-sinH
   this.playerMesh.visible=false;if(this.model)this.model.visible=false
   const carEye=(lx:number,ly:number,lz:number)=>this.scratchEye.set(car.x+lx*rightX+lz*carFwdX,ly,car.z+lx*rightZ+lz*carFwdZ)
   if(this.carView==='COCKPIT'){
    const eye=carEye(-.4,1.17,-.36)
    const lookDir=this.scratchLook.set(forward.x*Math.cos(this.pitch),Math.sin(this.pitch),forward.z*Math.cos(this.pitch))
    this.camera.position.copy(eye);this.cameraAim.copy(this.scratchTarget.copy(eye).addScaledVector(lookDir,6));this.camera.lookAt(this.cameraAim);this.cameraReady=true
   }else if(this.carView==='BONNET'){
    const eye=carEye(0,1.42,1.02)
    const lookDir=this.scratchLook.set(forward.x*Math.cos(this.pitch),Math.sin(this.pitch),forward.z*Math.cos(this.pitch))
    this.camera.position.copy(eye);this.cameraAim.copy(this.scratchTarget.copy(eye).addScaledVector(lookDir,8));this.camera.lookAt(this.cameraAim);this.cameraReady=true
   }else if(this.carView==='FRONT'){
    const eye=carEye(1.15,1.75,6.0),look=this.scratchTarget.set(car.x+carFwdX*.2,.95,car.z+carFwdZ*.2)
    this.camera.position.copy(eye);this.cameraAim.copy(look);this.camera.lookAt(look);this.cameraReady=true
   }else if(this.carView==='SIDE'){
    const eye=carEye(6.1,1.8,.2),look=this.scratchTarget.set(car.x,.95,car.z)
    this.camera.position.copy(eye);this.cameraAim.copy(look);this.camera.lookAt(look);this.cameraReady=true
   }else{
    const high=this.carView==='HIGH',dist=high?9.6:6.2
    const eye=this.scratchEye.set(car.x+Math.sin(this.yaw)*dist,clamp((high?5.2:2.8)-this.pitch*(high?4:3.2),high?2.2:1.3,high?9:5.2),car.z+Math.cos(this.yaw)*dist)
    const look=this.scratchTarget.set(car.x+carFwdX*(high?2.2:1.6),1.05,car.z+carFwdZ*(high?2.2:1.6))
    this.camera.position.copy(eye);this.cameraAim.copy(look);this.camera.lookAt(look);this.cameraReady=true
   }
  }else if(this.cameraMode==='first'){
   const eye=this.scratchEye.set(this.player.x,this.player.y+1.62,this.player.z)
   const lookDirection=this.scratchLook.set(forward.x*Math.cos(this.pitch),Math.sin(this.pitch),forward.z*Math.cos(this.pitch))
   this.applyCameraPose(eye,this.scratchTarget.copy(eye).addScaledVector(lookDirection,5),dt)
   this.playerMesh.visible=false
   if(this.model)this.model.visible=false
  }else{
   const house=this.inHouse,target=this.scratchTarget.set(this.player.x+forward.x*1.2,(house?1.2:1.35+this.player.y)+this.pitch*3.6,this.player.z+forward.z*1.2)
   const dist=house?2.4:4.4,desired=this.scratchCamDesired.set(this.player.x-forward.x*dist,house?2.4:3.3+this.player.y,this.player.z-forward.z*dist)
   if(house){desired.x=clamp(desired.x,-5.4,5.4);desired.y=clamp(desired.y,1.4,3.32);if(this.player.z<64){desired.z=clamp(desired.z,58.7,63.78);desired.x=clamp(desired.x,this.player.x>0?.35:-5.4,this.player.x>0?5.4:-.35)}else desired.z=clamp(desired.z,64.22,69.2)}
   if(this.upstairs){desired.x=clamp(desired.x,FIRST_FLOOR.minX,FIRST_FLOOR.maxX);desired.z=clamp(desired.z,FIRST_FLOOR.minZ,FIRST_FLOOR.maxZ);desired.y=clamp(desired.y,1.6,3.2)}
   this.applyCameraPose(desired,target,dt)
   this.playerMesh.visible=!this.model
   this.playerMesh.position.set(this.player.x,.02+this.player.y,this.player.z)
   this.playerMesh.rotation.y=this.avatarYaw
   if(this.model){this.model.visible=true;this.model.position.set(this.player.x,this.modelBaseY+this.player.y,this.player.z);this.model.rotation.y=this.avatarYaw}
  }
  const speed=Math.hypot(this.moveVelocity.x,this.moveVelocity.z)
  const walkBlend=clamp(speed/3.2,0,1)
  if(walkBlend>.01)this.gaitPhase+=dt*(5+speed*1.8)
  const swing=Math.sin(this.gaitPhase)*.43*walkBlend
  if(!this.model){
   for(let i=0;i<2;i++){
    this.fallbackArms[i].rotation.x=walkBlend>.01?(i===0?swing:-swing):Math.sin(this.t*1.3+i*Math.PI)*.025
    this.fallbackLegs[i].rotation.x=walkBlend>.01?(i===0?-swing:swing):0
   }
   this.playerMesh.position.y=.02+this.player.y+Math.abs(Math.sin(this.gaitPhase*2))*.035*walkBlend+Math.sin(this.t*1.4)*.008*(1-walkBlend)
   this.playerMesh.rotation.x=.035*walkBlend
   this.playerMesh.rotation.z=Math.sin(this.gaitPhase)*.025*walkBlend
  }
  if(this.walkAction)this.walkAction.setEffectiveTimeScale(clamp(speed/4.2,.65,1.35))
  const next=walkBlend>.08?(this.walkAction??this.idleAction):this.idleAction
  if(next&&next!==this.activeAction){next.reset().play();this.activeAction?.crossFadeTo(next,.24,true);this.activeAction=next}
  this.avatarMixer?.update(dt)
  if(this.skyDome)this.skyDome.position.copy(this.camera.position)
  this.renderer.render(this.scene,this.camera)
 }
 private applyCameraPose(position:THREE.Vector3,target:THREE.Vector3,dt:number):void{
  if(!this.cameraReady){this.camera.position.copy(position);this.cameraAim.copy(target);this.cameraReady=true}
  else{const k=1-Math.exp(-9*dt);this.camera.position.lerp(position,k);this.cameraAim.lerp(target,k)}
  this.camera.lookAt(this.cameraAim)
 }

 private movePlayer(d:THREE.Vector3):void{
  if(this.inHouse||this.upstairs){
   const upper=this.upstairs,bounds=upper?{minX:FIRST_FLOOR.minX,maxX:FIRST_FLOOR.maxX,minZ:FIRST_FLOOR.minZ,maxZ:FIRST_FLOOR.maxZ}:{minX:HOUSE_ROOM.minX,maxX:HOUSE_ROOM.maxX,minZ:HOUSE_ROOM.minZ,maxZ:HOUSE_ROOM.maxZ},obstacles=upper?this.upstairsObstacles:this.houseObstacles
   for(const axis of ['x','z'] as const){const v=this.player[axis]+d[axis],nx=axis==='x'?v:this.player.x,nz=axis==='z'?v:this.player.z,inside=nx>=bounds.minX&&nx<=bounds.maxX&&nz>=bounds.minZ&&nz<=bounds.maxZ,blocked=obstacles.some(o=>Math.abs(nx-o.x)<o.w/2+.35&&Math.abs(nz-o.z)<o.d/2+.35);if(inside&&!blocked)this.player[axis]=v;else this.moveVelocity[axis]=0}return
  }
  const stairZ=FIRST_FLOOR.groundStair.z
  const townNear=this.town?.obstaclesNear(this.player.x,this.player.z,4)??this.townObstacles
  for(const axis of ['x','z'] as const){let v=this.player[axis]+d[axis];if(axis==='z'&&this.player.y>.3&&Math.abs(this.player.x-12.1)<1.9)v=clamp(v,stairZ-.74,stairZ+.74);if(axis==='x'&&this.player.y>.3&&!this.firstFloorUnlocked&&v>13.8)v=13.8;const nx=axis==='x'?v:this.player.x,nz=axis==='z'?v:this.player.z,insidePlace=nx>-4900&&nx<4900&&nz>-4900&&nz<4900,blocked=this.obstacles.some(o=>Math.abs(nx-o.x)<o.w/2+.35&&Math.abs(nz-o.z)<o.d/2+.35)||townNear.some(o=>Math.abs(nx-o.x)<o.w/2+.35&&Math.abs(nz-o.z)<o.d/2+.35)||(this.city?.treeObstacles??[]).some(o=>Math.abs(nx-o.x)<o.w/2+.35&&Math.abs(nz-o.z)<o.d/2+.35)||this.parkedCars.some(car=>car.state==='parked'&&Math.abs(nx-car.mesh.position.x)<1.05&&Math.abs(nz-car.mesh.position.z)<1.95)||this.personalCarBlocks(nx,nz);if(insidePlace&&!blocked)this.player[axis]=v;else this.moveVelocity[axis]=0}
  const inStairs=this.player.x>=10.6&&this.player.x<=14.02&&Math.abs(this.player.z-stairZ)<=.8
  if(inStairs){this.player.y=clamp((this.player.x-10.75)/2.7,0,1)*3.3;if(this.firstFloorUnlocked&&this.player.x>=13.85){this.enterFirstFloor();return}else if(!this.firstFloorUnlocked&&this.player.x>13.55&&Math.abs(this.t-this.stairLockToastAt)>2.5){this.stairLockToastAt=this.t;this.toast('Second floor door is locked. Pay ₹5,000 in the Store office to get the permit.')}}else if(this.player.y!==0)this.player.y=0
 }
 private interact():void{
  if(this.thief&&this.player.distanceTo(this.thief.root.position)<2.6){this.stopThief();return}
  if(this.cleanNearbyWaste())return
  if(this.upstairs){this.interactUpperFloor();return}
  if(Math.hypot(this.player.x-FIRST_FLOOR.groundStair.x-.5,this.player.z-FIRST_FLOOR.groundStair.z)<1.9){this.useStairs();return}
  if(this.inHouse){this.interactHouse();return}
  if(this.personalCar&&!this.driving&&Math.hypot(this.player.x-this.personalCar.x,this.player.z-this.personalCar.z)<3.2){this.enterPersonalCar();return}
  if(this.carrying?.qty===0){if(Math.hypot(this.player.x+3.2,this.player.z-18.2)<2.2){this.disposeEmptyCarton();return}this.toast('Carry the empty, open carton to the green recycling zone outside the entrance.');return}
  if(Math.hypot(this.player.x-HOUSE_DOOR.x,this.player.z-HOUSE_DOOR.z)<2.0){this.enterHouse();return}
  if(Math.hypot(this.player.x-13.1,this.player.z-12.3)<1.05){this.toggleShop();return}
  const nearCheckout=Math.abs(this.player.z-7.1)<2&&Math.abs(this.player.x)<6.7
  if(nearCheckout&&!this.carrying&&!this.carryingFixture&&!this.carryingDecoration){const customer=this.checkoutCustomer(this.nearestRegisterLane());if(customer){if(!customer.checkoutStage)this.beginCheckout(customer);else if(customer.checkoutStage==='scanning')this.scan(customer);else if(customer.checkoutStage==='payment')this.takeCustomerPayment();else if(customer.checkoutStage==='change')this.toast(`Return exact change of ₹${Math.max(0,Math.round((customer.amountPaid??0)-(customer.paymentTotal??0)))} using the drawer.`);else this.toast(`Enter ₹${customer.paymentTotal??0} on the card machine and press OK.`);return}else{this.openCashierView(this.nearestRegisterLane(),true);return}}
  if(this.carryingDecoration){this.placeDecoration();return}
  if(this.carryingFixture){this.placeFixture();return}
  if(this.carrying){this.placeCarriedProduct();return}
  if(Math.hypot(this.player.x-15.35,this.player.z-13.55)<1.45){this.toggleCeilingLights();return}
  const dropped=this.droppedPackages.findIndex(d=>Math.hypot(this.player.x-d.mesh.position.x,this.player.z-d.mesh.position.z)<2.2);if(dropped>=0){this.carrying=this.droppedPackages.splice(dropped,1)[0];this.scene.remove(this.carrying.mesh);this.thrownPackages=this.thrownPackages.filter(item=>item.mesh!==this.carrying!.mesh);this.carryMesh=this.carrying.mesh;this.mountCarriedParcel(this.carryMesh);this.toast(this.carrying.qty===0?'Picked up the empty carton. Take it to the outside recycling bin.':`Picked up ${products.find(p=>p.id===this.carrying!.id)!.name} ×${this.carrying.qty}.`);this.publish();return}
  const droppedFixture=this.droppedFixtures.findIndex(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.2);if(droppedFixture>=0){this.pickupDroppedFixture(droppedFixture);return}
  const nearbyDecor=this.placedDecor.filter(d=>Math.hypot(this.player.x-d.x,this.player.z-d.z)<2.2).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z))[0];if(nearbyDecor){this.pickupDecoration(nearbyDecor);return}
  if(Math.hypot(this.player.x+11,this.player.z+10.2)<2.35){this.computerOpen=true;this.publish();return}
  if(Math.hypot(this.player.x-4.1,this.player.z-17.9)<2.7){this.pickupDelivery();return}
  const nearbyFixture=this.nearestFixture();if(nearbyFixture){this.pickupFixture(nearbyFixture);return}
  this.toast('Serve shoppers at checkout to earn money, then use the supplier computer to buy products and fixtures.')
 }
 private pickupDelivery():void{if(!this.deliveries.length){this.toast('No deliveries waiting. Place a product order at the supplier computer first.');return}this.carrying=this.deliveries.shift()!;this.scene.remove(this.carrying.mesh);this.carryMesh=this.carrying.mesh;this.mountCarriedParcel(this.carryMesh);this.positionDeliveryParcels();this.toast(`Carrying one ${products.find(p=>p.id===this.carrying!.id)!.name} carton with ${this.carrying.qty} of ${ITEMS_PER_CARTON} items. Stock all six at once when shelf space permits.`);this.publish()}
 private placeCarriedProduct():void{
  const shipment=this.carrying!,p=products.find(x=>x.id===shipment.id)!,needed=p.category==='Chilled'?'a fridge':p.category==='Produce'?(this.inHouse?'the house shelf':'a produce stand'):p.category==='Accessories'?'a hatstand':'a grocery shelf'
  const compatible=(this.inHouse?this.houseFixtures:this.fixtures).filter(f=>this.fixtureAccepts(f,p)),nearby=this.nearestFixture(),inReach=compatible.filter(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<=2.7).filter(f=>f.displayedProducts.length<this.fixtureDisplayCapacity(f.id)).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z)),fixture=inReach[0]
  if(!fixture){this.toast(!compatible.length?(nearby?`${p.name} cannot go in that fixture. It needs ${needed}.`:`Carry ${p.name} to ${needed}. Buy one from the supplier computer if needed.`):compatible.some(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<=2.7)?`${needed} is full. Make room before unpacking another row.`:`Move closer to ${needed} to stock ${p.name}.`);return}
  const productRoom=Math.max(0,p.max-p.qty),fixtureRoom=Math.max(0,this.fixtureDisplayCapacity(fixture.id)-fixture.displayedProducts.length),amount=Math.min(shipment.qty,productRoom,fixtureRoom)
  if(amount<=0){this.toast(`${needed} or the product stock limit is full. Make space before stocking more.`);return}
  shipment.mesh.userData.cartonOpened=true;this.addShelfProducts(p,amount,fixture);p.qty+=amount;shipment.qty-=amount
  this.audio.play('pickup')
  if(shipment.qty===0)this.toast(`Stocked ${p.name} ×${amount} on the ${fixture.id==='fridge'?'fridge':fixture.id==='produce'?'produce stand':fixture.id==='hatstand'?'hatstand':'shelf'}. Empty carton retained — take it to the green recycling zone outside.`)
  else this.toast(`Stocked ${p.name} ×${amount}. ${shipment.qty} remain in the open carton because the shelf or stock limit is full; make room and interact again.`)
  this.publish()
 }
 private interactionPrompt():string{
  if(this.driving)return`Driving your car · W / S drive · A / D steer · C camera (${this.carView}) · E to get out`
  if(this.inHouse){
   const p=this.player
   if(Math.hypot(p.x-HOUSE_SPOTS.exit.x,p.z-HOUSE_SPOTS.exit.z)<1.4)return'Press SCAN / USE to go outside'
   if(this.carryingDecoration)return`Carrying ${decorCatalog.find(d=>d.id===this.carryingDecoration)?.name}. Press SCAN / USE to place it at the green marker.`
   if(this.carryingFixture)return`Carrying ${fixtureCatalog.find(f=>f.id===this.carryingFixture)?.name}. Press SCAN / USE to place it.`
   if(this.carrying){const p=products.find(x=>x.id===this.carrying!.id)!;return this.carrying.qty===0?'Empty carton. Take it outside and recycle it.':`Carrying ${p.name} carton. Press SCAN / USE near the house fridge or shelf to stock it.`}
   if(Math.hypot(p.x-HOUSE_SPOTS.bed.x,p.z-HOUSE_SPOTS.bed.z)<2.1)return this.isNightPhase()?'Press SCAN / USE to sleep and skip the night':'Press SCAN / USE to rest on the bed'
   if(Math.hypot(p.x-HOUSE_SPOTS.wash.x,p.z-HOUSE_SPOTS.wash.z)<1.9)return'Press SCAN / USE to wash in the washroom'
   const fridge=this.houseFixture('fridge'),shelf=this.houseFixture('shelf')
   if(fridge&&Math.hypot(p.x-fridge.x,p.z-fridge.z)<2.2)return'Press SCAN / USE to eat or drink from the house fridge'
   if(shelf&&Math.hypot(p.x-shelf.x,p.z-shelf.z)<2.2)return'Press SCAN / USE to eat from the house shelf'
   return'Your house · kitchen at the front · bedroom left · washroom right'
  }
  if(this.upstairs){
   if(Math.hypot(this.player.x-FIRST_FLOOR.topStair.x,this.player.z-FIRST_FLOOR.topStair.z)<2.4)return'Press SCAN / USE to walk down the door and stairs'
   if(this.carryingFixture)return`Carrying ${fixtureCatalog.find(f=>f.id===this.carryingFixture)?.name}. Press SCAN / USE to place it on the second floor; ROTATE to turn it; THROW to toss it.`
   if(this.carryingDecoration)return`Carrying ${decorCatalog.find(d=>d.id===this.carryingDecoration)?.name}. Decorations only fit on the market floor.`
   if(this.carrying){const p=products.find(x=>x.id===this.carrying!.id)!;return this.carrying.qty===0?'Empty carton. Take it down the stairs to the green recycling zone.':`Open carton: ${p.name} · ${this.carrying.qty} left. Press SCAN / USE at a matching second-floor fixture to stock it.`}
   const fixture=this.fixtures.filter(f=>f.upper).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z))[0]
   if(fixture&&Math.hypot(this.player.x-fixture.x,this.player.z-fixture.z)<2.5)return'Press SCAN / USE to pick up or move this fixture'
   return'Second floor showroom · place shelves, stock products, and customers will shop here'
  }
  if(Math.hypot(this.player.x-FIRST_FLOOR.groundStair.x-.5,this.player.z-FIRST_FLOOR.groundStair.z)<1.9)return this.firstFloorUnlocked?'Walk up the stairs through the open door to the second floor':'Second floor door locked · pay ₹5,000 to get the permit'
  if(Math.hypot(this.player.x-HOUSE_DOOR.x,this.player.z-HOUSE_DOOR.z)<2.0)return'Press SCAN / USE to enter your house'
  if(this.personalCar&&Math.hypot(this.player.x-this.personalCar.x,this.player.z-this.personalCar.z)<3.2)return this.carrying||this.carryingFixture||this.carryingDecoration?'Your personal car · put down what you carry before driving':'Press SCAN / USE to drive your personal car'
  if(this.thief&&this.player.distanceTo(this.thief.root.position)<2.6)return'Press SCAN / USE to alert security and recover stolen products'
  if(this.carrying?.qty===0)return Math.hypot(this.player.x+3.2,this.player.z-18.2)<2.2?'Press SCAN / USE to recycle the empty carton':'Carry the empty, open carton to the green recycling zone outside'
  if(this.wasteMeshes.some(w=>Math.hypot(this.player.x-w.position.x,this.player.z-w.position.z)<2.1))return'Press SCAN / USE to sweep up nearby litter and spills'
  if(Math.hypot(this.player.x-13.1,this.player.z-12.3)<1.05)return`Press SCAN / USE to ${this.shopOpen?'CLOSE':'OPEN'} the shop`
  const nearCheckout=Math.abs(this.player.z-7.1)<2&&Math.abs(this.player.x)<6.7
  if(this.computerOpen)return'Supplier computer: order products or shop fixtures'
  if(this.carryingDecoration)return`Carrying ${decorCatalog.find(d=>d.id===this.carryingDecoration)?.name}. Press SCAN / USE to place; tap ROTATE to turn it.`
  if(this.carryingFixture)return`Carrying ${fixtureCatalog.find(f=>f.id===this.carryingFixture)?.name}. Press SCAN / USE to place; tap THROW to toss it; ROTATE to turn it.`
  if(this.carrying){const p=products.find(x=>x.id===this.carrying!.id)!;return this.carrying.qty===0?'Empty carton: take it to the green recycling bin outside.':`Open carton: ${p.name} · ${this.carrying.qty} of ${ITEMS_PER_CARTON} items left. Press SCAN / USE at a matching fixture to stock a row.`}
  if(Math.hypot(this.player.x-15.35,this.player.z-13.55)<1.45)return`Press SCAN / USE to turn the market ceiling lights ${this.ceilingLightsOn?'off':'on'}`
  if(Math.hypot(this.player.x+11,this.player.z+10.2)<2.35)return'Press SCAN / USE at the supplier computer to order products or fixtures'
  if(Math.hypot(this.player.x-4.1,this.player.z-17.9)<2.7)return this.deliveries.length?`Outside pallet: collect ${products.find(p=>p.id===this.deliveries[0].id)!.name} ×${this.deliveries[0].qty}`:'Outside pallet: no parcels. Order stock at the supplier computer.'
  const dropped=this.droppedPackages.find(d=>Math.hypot(this.player.x-d.mesh.position.x,this.player.z-d.mesh.position.z)<2.2);if(dropped)return dropped.qty===0?'Press SCAN / USE to pick up the empty carton':'Press SCAN / USE to pick up the dropped product carton'
  const droppedFixture=this.droppedFixtures.find(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.2);if(droppedFixture)return`Press SCAN / USE to recover the dropped ${fixtureCatalog.find(item=>item.id===droppedFixture.id)!.name}`
  if(nearCheckout){const waiting=this.checkoutCustomer(this.nearestRegisterLane());if(!this.cashierView)return waiting?'Press SCAN / USE or tap the counter to open the cashier view':'Tap the checkout counter to open the cashier view';if(waiting){if(!waiting.checkoutStage)return'Cashier view · press SCAN / USE to start this sale';if(waiting.checkoutStage==='scanning')return`Cashier view · drag or tap item ${waiting.scanned+1} of ${waiting.items.length} over the scanner`;if(waiting.checkoutStage==='payment')return`Cashier view · tap the ${waiting.paymentMethod?.toLowerCase()} in the customer’s hand`;if(waiting.checkoutStage==='change')return`Cash drawer open · give exact change ₹${Math.max(0,Math.round((waiting.amountPaid??0)-(waiting.paymentTotal??0)))}`;return`Card machine · type ₹${waiting.paymentTotal} and press OK`}return'Cashier view · waiting for the first customer'}
  if(this.nearestFridge())return'Press V or FRIDGE to open / close the doors. Press E to move the fridge.'
  if(this.nearestFixture())return'Press SCAN / USE to pick up or move this fixture'
  return''
 }
 private positionDeliveryParcels():void{const columns=10,rows=5,cartonsPerLayer=columns*rows;this.deliveries.forEach((d,i)=>{const indexInLayer=i%cartonsPerLayer,layer=Math.floor(i/cartonsPerLayer),column=indexInLayer%columns,row=Math.floor(indexInLayer/columns);d.mesh.position.set(2.5+column*.6,.16+layer*.39,17.3+row*.5)})}
 private makeParcel(p:StockItem,itemCount=ITEMS_PER_CARTON):THREE.Group{
  const parcel=new THREE.Group(),cardboard=new THREE.MeshStandardMaterial({color:'#b88a5a',roughness:.94}),inside=new THREE.MeshStandardMaterial({color:'#8c6847',roughness:.96}),band=new THREE.MeshStandardMaterial({color:p.color,roughness:.78})
  const floor=new THREE.Mesh(new THREE.BoxGeometry(.56,.045,.46),cardboard);floor.position.y=.025;parcel.add(floor)
  const walls=[[.56,.34,.035,0,.195,-.215],[.56,.34,.035,0,.195,.215],[.035,.34,.39,-.262,.195,0],[.035,.34,.39,.262,.195,0]] as const
  for(const [w,h,d,x,y,z] of walls){const wall=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),cardboard);wall.position.set(x,y,z);wall.castShadow=true;parcel.add(wall)}
  const lining=new THREE.Mesh(new THREE.BoxGeometry(.49,.22,.36),inside);lining.position.set(0,.17,0);parcel.add(lining)
  const frontBand=new THREE.Mesh(new THREE.BoxGeometry(.57,.07,.018),band);frontBand.position.set(0,.22,.238);parcel.add(frontBand)
  const flaps:THREE.Group[]=[]
  for(const sign of [-1,1]){const flap=new THREE.Group();flap.position.set(0,.365,sign*.23);const lid=new THREE.Mesh(new THREE.BoxGeometry(.56,.025,.23),cardboard);lid.position.z=-sign*.115;lid.castShadow=true;flap.add(lid);const tape=new THREE.Mesh(new THREE.BoxGeometry(.08,.01,.21),band);tape.position.set(0,.018,-sign*.115);flap.add(tape);parcel.add(flap);flaps.push(flap)}
  const label=new THREE.Mesh(new THREE.BoxGeometry(.23,.13,.018),new THREE.MeshStandardMaterial({color:'#fff4d8',roughness:.8}));label.position.set(0,.25,.244);parcel.add(label)
  const labelCanvas=document.createElement('canvas');labelCanvas.width=256;labelCanvas.height=128;const labelContext=labelCanvas.getContext('2d');if(labelContext){labelContext.fillStyle='#fff4d8';labelContext.fillRect(0,0,256,128);labelContext.fillStyle='#493a2a';labelContext.textAlign='center';labelContext.font='bold 25px system-ui';labelContext.fillText(`${itemCount} ITEMS / BOX`,128,49);labelContext.font='bold 16px system-ui';labelContext.fillText(p.name.toUpperCase(),128,82,238)}const labelTexture=new THREE.CanvasTexture(labelCanvas);labelTexture.colorSpace=THREE.SRGBColorSpace;const printedLabel=new THREE.Mesh(new THREE.PlaneGeometry(.205,.10),new THREE.MeshStandardMaterial({map:labelTexture,roughness:.85}));printedLabel.position.set(0,.25,.254);parcel.add(printedLabel)
  parcel.userData.cartonFlaps=flaps;parcel.userData.cartonOpened=false;parcel.traverse(object=>{if((object as THREE.Mesh).isMesh){(object as THREE.Mesh).castShadow=true;(object as THREE.Mesh).receiveShadow=true}})
  return parcel
 }
 private disposeEmptyCarton():void{
  if(!this.carrying||this.carrying.qty!==0||!this.cartonReturnBin||Math.hypot(this.player.x-this.cartonReturnBin.position.x,this.player.z-this.cartonReturnBin.position.z)>=2.2)return
  const mesh=this.carrying.mesh;mesh.parent?.remove(mesh);this.disposeProductMesh(mesh);this.carrying=undefined;this.carryMesh=undefined;this.carryHands?.parent?.remove(this.carryHands);this.carryHands=undefined
  this.audio.play('pickup');this.toast('Empty carton recycled. The stockroom is clear.');this.persistGameState();this.publish()
 }
 private productLabel(p:StockItem):THREE.MeshStandardMaterial{
  let material=productLabelCache.get(p.id);if(material)return material
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;const ctx=canvas.getContext('2d')!
  const shade=(hex:string,f:number):string=>{const n=parseInt(hex.slice(1),16),r=Math.min(255,Math.round(((n>>16)&255)*f)),g=Math.min(255,Math.round(((n>>8)&255)*f)),b=Math.min(255,Math.round((n&255)*f));return `rgb(${r},${g},${b})`}
  const main=p.color,dark=shade(main,.62),light=shade(main,1.14)
  ctx.textAlign='left'
  ctx.fillStyle='#fbf5e4';ctx.fillRect(0,0,512,512)
  const gradient=typeof ctx.createLinearGradient==='function'?ctx.createLinearGradient(0,0,512,92):null
  if(gradient){gradient.addColorStop(0,shade(main,.9));gradient.addColorStop(.55,main);gradient.addColorStop(1,dark);ctx.fillStyle=gradient}else ctx.fillStyle=main
  ctx.fillRect(0,0,512,92)
  ctx.fillStyle='rgba(255,255,255,.15)'
  for(let x=8;x<512;x+=62)ctx.fillRect(x,0,20,92)
  ctx.fillStyle='#fffaf0';ctx.font='900 38px system-ui';ctx.fillText('NAMASTE',26,52,290)
  ctx.font='700 12px system-ui';ctx.fillText('FRESH MARKET  ·  SINCE 2026',28,76,300)
  ctx.fillStyle='#fff8e8';ctx.fillRect(438,15,60,60)
  ctx.fillStyle=dark;ctx.fillRect(445,22,46,46)
  ctx.fillStyle='#fff8e8';ctx.textAlign='center';ctx.font='900 32px system-ui';ctx.fillText('N',468,62,42)
  ctx.fillStyle=dark;ctx.fillRect(0,92,512,10)
  ctx.fillStyle=light;ctx.fillRect(0,92,512,4)
  ctx.fillStyle='#fffdf6';ctx.fillRect(26,118,460,306)
  ctx.fillStyle='#e7dcc2';ctx.fillRect(26,118,460,3);ctx.fillRect(26,421,460,3);ctx.fillRect(26,118,3,306);ctx.fillRect(483,118,3,306)
  ctx.fillStyle=light;ctx.fillRect(44,136,5,60)
  ctx.fillStyle='#1d8a45';ctx.fillRect(56,140,30,30)
  ctx.fillStyle='#fffdf6';ctx.fillRect(60,144,22,22)
  ctx.fillStyle='#1d8a45';ctx.fillRect(65,149,12,12)
  ctx.fillStyle=main;ctx.fillRect(322,140,142,32)
  ctx.fillStyle='#fffaf0';ctx.textAlign='center';ctx.font='800 15px system-ui';ctx.fillText(p.category.toUpperCase(),393,162,132)
  const words=p.name.toUpperCase().split(' '),lines:string[]=[];let line=''
  for(const word of words){const next=line?`${line} ${word}`:word;if(next.length>12&&line){lines.push(line);line=word}else line=next}
  if(line)lines.push(line)
  ctx.fillStyle='#1c3630';ctx.textAlign='center';ctx.font='900 52px system-ui'
  lines.slice(0,2).forEach((text,i)=>ctx.fillText(text,256,248+i*58,416))
  ctx.fillStyle=main;ctx.fillRect(176,336,160,7)
  ctx.fillStyle=dark;ctx.fillRect(196,343,120,3)
  ctx.fillStyle='#f1e7cf';ctx.fillRect(48,372,150,44)
  ctx.fillStyle=dark;ctx.font='800 19px system-ui';ctx.fillText(`NET ${(p.unit??'1 pc').toUpperCase()}`,123,400,138)
  ctx.fillStyle='#fffdf6';ctx.fillRect(344,370,124,50)
  ctx.fillStyle='#1c2a26';let barX=350
  for(let i=0;i<18;i++){const w=i%3===0?5:2;ctx.fillRect(barX,376,w,30);barX+=w+2}
  ctx.fillStyle='#59675f';ctx.font='700 10px system-ui';ctx.fillText('SCAN · STORE · SMILE',406,416,116)
  ctx.fillStyle='#59675f';ctx.font='700 11px system-ui';ctx.fillText('FSSAI LIC. 10012345678901 · STORE IN A COOL DRY PLACE',256,443,460)
  ctx.fillStyle='#fff7df';ctx.fillRect(0,450,512,62)
  ctx.fillStyle=main;ctx.fillRect(24,465,28,28)
  ctx.fillStyle='#fff7df';ctx.font='900 15px system-ui';ctx.fillText('₹',38,485,20)
  ctx.fillStyle=dark;ctx.fillRect(418,466,70,30)
  ctx.fillStyle='#fff7df';ctx.font='800 12px system-ui';ctx.fillText('BEST BUY',453,486,64)
  ctx.fillStyle='#40544c';ctx.font='26px system-ui';ctx.fillText(`MRP ₹${p.price}`,256,482)
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace
  material=new THREE.MeshStandardMaterial({map:texture,roughness:.5,metalness:.02,side:THREE.DoubleSide})
  productLabelCache.set(p.id,material);return material
 }
 private refreshProductPriceLabel(p:StockItem):void{const material=productLabelCache.get(p.id),canvas=material?.map?.image as HTMLCanvasElement|undefined,ctx=canvas?.getContext?.('2d');if(!material||!ctx)return;ctx.fillStyle='#fff7df';ctx.fillRect(0,450,512,62);ctx.fillStyle='#40544c';ctx.font='26px system-ui';ctx.textAlign='center';ctx.fillText(`MRP ₹${p.price}`,256,482);material.map!.needsUpdate=true}
 private productTemplate(p:StockItem):ProductTemplate{
  let template=productTemplateCache.get(p.id);if(template)return template
  const raw=this.buildProductMeshRaw(p);raw.updateMatrixWorld(true)
  const label=this.productLabel(p),bodies:THREE.BufferGeometry[]=[],parts:{geometry:THREE.BufferGeometry;material:THREE.Material}[]=[]
  for(const child of raw.children){
   const mesh=child as THREE.Mesh;if(!mesh.isMesh||Array.isArray(mesh.material))continue
   const source=mesh.material,geometry=mesh.geometry.clone();geometry.applyMatrix4(mesh.matrixWorld)
   if(source===label||source.transparent){parts.push({geometry,material:source});continue}
   const count=geometry.attributes.position.count,colors=new Float32Array(count*3),color=(source as THREE.MeshStandardMaterial).color??new THREE.Color('#ffffff')
   for(let i=0;i<count;i++){colors[i*3]=color.r;colors[i*3+1]=color.g;colors[i*3+2]=color.b}
   geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));bodies.push(geometry)
  }
  if(bodies.length){const merged=mergeGeometries(bodies,false);if(merged){for(const geometry of bodies)geometry.dispose();parts.unshift({geometry:merged,material:sharedProductMaterial})}else for(const geometry of bodies)parts.push({geometry,material:sharedProductMaterial})}
  template={parts};productTemplateCache.set(p.id,template);return template
 }
 private makeProductMesh(p:StockItem):THREE.Group{
  const group=new THREE.Group(),template=this.productTemplate(p)
  for(const part of template.parts){const mesh=new THREE.Mesh(part.geometry,part.material);mesh.receiveShadow=true;mesh.castShadow=false;mesh.userData.sharedAsset=true;group.add(mesh)}
  return group
 }
 private buildProductMeshRaw(p:StockItem):THREE.Group{
  const group=new THREE.Group(),surface=mat(p.color,.46),dark=mat('#5b4530'),label=this.productLabel(p)
  const add=(geometry:THREE.BufferGeometry,material:THREE.Material,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh}
  const sticker=(w:number,h:number,x=0,y=.18,z=.11)=>add(new THREE.PlaneGeometry(w,h),label,x,y,z)
  const foil=(color:string)=>new THREE.MeshStandardMaterial({color,roughness:.26,metalness:.7})
  const gloss=(color:string,rough=.24)=>new THREE.MeshPhysicalMaterial({color,roughness:rough,metalness:.04,clearcoat:.6})
  const wrapMat=(color:string,opacity:number)=>new THREE.MeshPhysicalMaterial({color,transparent:true,opacity,roughness:.15,clearcoat:.4,depthWrite:false})
  const form=p.form??'box'
  if(form==='bag'||form==='sachet'){
   const pouch=form==='bag',w=pouch?.27:.245,h=pouch?.39:.32,depth=.17
   const geo=new THREE.BoxGeometry(w,h,depth,4,8,3),pos=geo.attributes.position as THREE.BufferAttribute
   for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),t=Math.min(1,Math.max(0,(y+h/2)/h)),puff=Math.pow(Math.sin(Math.PI*t),.55)*Math.sqrt(Math.max(.14,1-.8*Math.pow(x/(w/2),2)));pos.setZ(i,pos.getZ(i)*(.32+1.02*puff))}
   geo.computeVertexNormals();add(geo,surface,0,h/2,0)
   add(new THREE.BoxGeometry(w+.035,.034,.065),dark,0,h+.002,0)
   for(let i=0;i<7;i++)add(new THREE.BoxGeometry(.02,.022,.055),surface,(i/6-.5)*(w-.02),h+.024,0)
   add(new THREE.BoxGeometry(w+.03,.03,.14),mat('#4d3a28',.7),0,.014,0)
   if(pouch)add(new THREE.BoxGeometry(.05,.018,.075),mat('#2f241a',.6),0,h-.018,0)
   add(new THREE.BoxGeometry(w*.78,.02,.02),foil('#f4d47c'),0,h*.27,.105)
   sticker(w*.72,h*.44,0,h*.54,.114)
  }else if(form==='bottle'){
   const profile=[[0,0],[.082,0],[.118,.014],[.125,.045],[.125,.19],[.118,.245],[.1,.3],[.072,.335],[.06,.36],[.058,.4],[.066,.41],[.066,.435]].map(([x,y])=>new THREE.Vector2(x,y))
   add(new THREE.LatheGeometry(profile,22),gloss(p.color,.2),0,0,0)
   add(new THREE.CylinderGeometry(.127,.127,.118,22),mat('#f8efd9',.55),0,.164,0)
   add(new THREE.CylinderGeometry(.129,.129,.012,22),mat('#dcc9a0',.5),0,.105,0)
   add(new THREE.CylinderGeometry(.129,.129,.01,22),mat('#dcc9a0',.5),0,.224,0)
   sticker(.155,.1,0,.164,.1285)
   add(new THREE.CylinderGeometry(.071,.066,.025,16),mat('#f3ead6',.4),0,.402,0)
   add(new THREE.CylinderGeometry(.07,.066,.048,18),new THREE.MeshPhysicalMaterial({color:'#263c42',roughness:.28,metalness:.18,clearcoat:.45}),0,.452,0)
   for(let i=0;i<12;i++){const a=i/12*Math.PI*2;const rib=add(new THREE.BoxGeometry(.008,.036,.012),mat('#1b2d32',.32),Math.cos(a)*.068,.452,Math.sin(a)*.068);rib.rotation.y=-a}
   add(new THREE.CylinderGeometry(.063,.063,.008,18),mat('#33505a',.3),0,.478,0)
  }else if(form==='can'){
   add(new THREE.CylinderGeometry(.105,.105,.28,24),new THREE.MeshStandardMaterial({color:p.color,roughness:.26,metalness:.58}),0,.165,0)
   add(new THREE.CylinderGeometry(.1,.105,.024,24),mat('#cfd4d0',.25),0,.017,0)
   add(new THREE.CylinderGeometry(.101,.105,.022,24),mat('#d5dad6',.25),0,.314,0)
   add(new THREE.CylinderGeometry(.101,.101,.008,24),mat('#dfe3df',.28),0,.329,0)
   const lip=add(new THREE.TorusGeometry(.101,.007,8,26),foil('#eef1ee'),0,.325,0);lip.rotation.x=Math.PI/2
   const ring=add(new THREE.TorusGeometry(.106,.006,6,26),foil('#cfd5d1'),0,.008,0);ring.rotation.x=Math.PI/2
   add(new THREE.BoxGeometry(.052,.008,.078),mat('#d7dcd8',.28),0,.338,.01)
   const tab=add(new THREE.TorusGeometry(.02,.006,6,14),mat('#d7dcd8',.28),0,.34,.05);tab.rotation.x=Math.PI/2
   add(new THREE.CylinderGeometry(.011,.011,.012,10),mat('#96a19c',.3),0,.337,-.002)
   sticker(.18,.16,0,.168,.1058)
  }else if(form==='jar'||form==='tub'){
   const isJar=form==='jar'
   if(isJar){
    const profile=[[0,0],[.108,0],[.128,.018],[.13,.06],[.13,.22],[.12,.255],[.102,.27],[.102,.292]].map(([x,y])=>new THREE.Vector2(x,y))
    add(new THREE.LatheGeometry(profile,20),gloss(p.color,.2),0,0,0)
    add(new THREE.CylinderGeometry(.131,.131,.11,20),mat('#f8efd9',.55),0,.152,0)
    add(new THREE.CylinderGeometry(.133,.133,.011,20),mat('#d9b25a',.4),0,.1,0)
    add(new THREE.CylinderGeometry(.133,.133,.011,20),mat('#d9b25a',.4),0,.208,0)
    sticker(.175,.115,0,.154,.1335)
    add(new THREE.CylinderGeometry(.11,.11,.044,20),mat('#d9a94a',.35),0,.3,0)
    for(let i=0;i<14;i++){const a=i/14*Math.PI*2;add(new THREE.BoxGeometry(.01,.034,.012),mat('#b88b39',.4),Math.cos(a)*.11,.3,Math.sin(a)*.11).rotation.y=-a}
    add(new THREE.CylinderGeometry(.114,.114,.012,20),mat('#f0d58a',.35),0,.326,0)
    add(new THREE.CylinderGeometry(.03,.03,.012,12),mat('#8a6a2e',.4),0,.338,0)
   }else{
    const profile=[[0,0],[.112,0],[.14,.028],[.15,.09],[.15,.2],[.142,.235],[.112,.25]].map(([x,y])=>new THREE.Vector2(x,y))
    add(new THREE.LatheGeometry(profile,22),gloss(p.color,.42),0,0,0)
    add(new THREE.CylinderGeometry(.153,.153,.034,22),mat('#f4ead2',.42),0,.262,0)
    const rim=add(new THREE.TorusGeometry(.15,.01,8,26),mat('#e2d4b4',.4),0,.278,0);rim.rotation.x=Math.PI/2
    add(new THREE.CylinderGeometry(.03,.036,.014,12),mat('#d9c8a2',.45),.07,.285,.03)
    sticker(.185,.125,0,.13,.1512)
   }
  }else if(form==='carton'){
   add(new THREE.BoxGeometry(.25,.3,.16,2,4,2),surface,0,.15,0)
   add(new THREE.BoxGeometry(.256,.032,.166),mat('#fbf3e0',.55),0,.032,0)
   const roofShape=new THREE.Shape();roofShape.moveTo(-.125,0);roofShape.lineTo(.125,0);roofShape.lineTo(0,.095);roofShape.closePath()
   const roofGeometry=new THREE.ExtrudeGeometry(roofShape,{depth:.155,bevelEnabled:false});roofGeometry.translate(0,0,-.0775)
   add(roofGeometry,surface,0,.3,0)
   add(new THREE.BoxGeometry(.05,.022,.166),mat('#f4eee0',.45),0,.398,0)
   add(new THREE.CylinderGeometry(.028,.03,.03,16),mat('#2b5f7a',.3),.07,.352,.025)
   add(new THREE.CylinderGeometry(.033,.033,.008,16),mat('#f4eee0',.4),.07,.369,.025)
   sticker(.175,.15,0,.17,.0812)
  }else if(form==='loaf'){
   const crust=mat(p.color,.76),scoreMat=mat('#f0d39f',.8)
   const loaf=add(new THREE.SphereGeometry(.155,24,16),crust,0,.15,0);loaf.scale.set(.92,.8,1.42)
   for(let i=0;i<4;i++){const score=add(new THREE.BoxGeometry(.175,.012,.02),scoreMat,0,.263,-.12+i*.08);score.rotation.y=(i-1.5)*.32}
   const wrap=add(new THREE.BoxGeometry(.355,.26,.37),wrapMat('#fff4d8',.17),0,.15,0);wrap.renderOrder=1
   const twist=add(new THREE.BoxGeometry(.06,.02,.03),mat('#e7d9b8',.6),0,.26,.185);twist.rotation.x=.3
   sticker(.215,.12,0,.15,.188)
  }else if(form==='hat'||form==='cap'){
   const isCap=form==='cap',crownColor=new THREE.MeshStandardMaterial({color:p.color,roughness:.66}),inner=mat('#292b2d',.92),stitch=mat('#f2e5ca',.72)
   if(isCap){
    const crown=add(new THREE.SphereGeometry(.145,24,16,0,Math.PI*2,0,Math.PI/2),crownColor,0,.18,0);crown.scale.set(1,.92,1)
    add(new THREE.CylinderGeometry(.142,.15,.035,24),inner,0,.12,0)
    const brim=add(new THREE.CylinderGeometry(.19,.19,.025,32,1,false),crownColor,0,.105,.055);brim.scale.set(1,.7,1)
    const brimRim=add(new THREE.TorusGeometry(.188,.008,6,32),stitch,0,.105,.055);brimRim.rotation.x=Math.PI/2;brimRim.scale.set(1,1,.7)
    for(let i=0;i<4;i++){const a=i/4*Math.PI*2+Math.PI/4;add(new THREE.SphereGeometry(.008,8,6),inner,Math.cos(a)*.075,.26,Math.sin(a)*.075)}
    const seam=add(new THREE.TorusGeometry(.115,.006,5,24),stitch,0,.20,0);seam.rotation.x=Math.PI/2
    sticker(.085,.05,0,.205,.143)
   }else{
    const brim=add(new THREE.CylinderGeometry(.22,.22,.035,32),crownColor,0,.045,0);brim.scale.set(1,.78,1)
    const brimEdge=add(new THREE.TorusGeometry(.218,.01,6,34),stitch,0,.045,0);brimEdge.rotation.x=Math.PI/2;brimEdge.scale.set(1,1,.78)
    add(new THREE.CylinderGeometry(.135,.15,.19,24),crownColor,0,.15,0)
    const top=add(new THREE.SphereGeometry(.14,24,12,0,Math.PI*2,0,Math.PI/2),crownColor,0,.245,0);top.scale.y=.48
    const band=add(new THREE.TorusGeometry(.145,.012,6,24),stitch,0,.105,0);band.rotation.x=Math.PI/2
    const buckle=add(new THREE.BoxGeometry(.055,.05,.02),mat('#e3bd5c',.3),.1,.11,.11);buckle.rotation.y=.6
   }
   add(new THREE.SphereGeometry(.018,8,8),stitch,0,.32,0)
  }else if(form==='produce'){
   const fruitA=mat(p.color,.58),fruitB=mat(p.color,.36),leafMat=mat('#3f7a3c',.62),stemMat=mat('#4b6d3a',.7)
   const spots:[number,number,number][]=[[-.07,.075,-.055],[.07,.075,-.055],[-.07,.075,.055],[.07,.075,.055],[0,.162,0]]
   spots.forEach(([x,y,z],i)=>{const item=add(new THREE.SphereGeometry(.074,16,12),i%2?fruitB:fruitA,x,y,z);item.scale.set(1,.93,1)})
   add(new THREE.CylinderGeometry(.01,.014,.06,7),stemMat,0,.215,.01)
   const leafA=add(new THREE.SphereGeometry(.032,10,7),leafMat,.045,.24,.02);leafA.scale.set(1.7,.32,.85);leafA.rotation.z=-.5
   const leafB=add(new THREE.SphereGeometry(.028,10,7),leafMat,-.04,.232,-.01);leafB.scale.set(1.6,.3,.8);leafB.rotation.z=.65
   sticker(.07,.045,.07,.075,.131)
  }else{
   add(new THREE.BoxGeometry(.27,.3,.19,3,4,3),surface,0,.155,0)
   add(new THREE.BoxGeometry(.278,.034,.198),dark,0,.322,0)
   add(new THREE.BoxGeometry(.272,.016,.192),mat('#fff3da',.5),0,.012,0)
   add(new THREE.BoxGeometry(.2,.012,.006),mat('#efe1c4',.55),0,.323,.1)
   add(new THREE.BoxGeometry(.03,.24,.006),mat('#e6d6b6',.55),.12,.16,.097)
   sticker(.2,.185,0,.166,.0962)
  }
  return group
 }
 private fixtureDisplayCapacity(id:FixtureId):number{return id==='hatstand'?15:24}
 private positionShelfProduct(item:THREE.Group,fixture:PlacedFixture,slot:number):void{if(fixture.id==='hatstand'){const tier=Math.floor(slot/5),index=slot%5,angle=index*Math.PI*2/5;item.position.set(Math.cos(angle)*.48,[.48,1.03,1.58][tier],Math.sin(angle)*.48);item.rotation.y=-angle;item.scale.setScalar(.82);return}const columns=8,row=Math.floor(slot/columns),column=slot%columns;if(fixture.id==='produce'){item.position.set((column-(columns-1)/2)*.2,.73,(row-1)*.25)}else{const heights=fixture.id==='fridge'?[.44,.93,1.42]:[.29,.87,1.45],spacing=fixture.id==='fridge'?.2:.185;item.position.set((column-(columns-1)/2)*spacing,heights[Math.min(row,2)],fixture.id==='fridge'?.20:.14)}item.rotation.set(0,0,0)}
 private reflowFixtureProducts(fixture:PlacedFixture):void{
  for(let slot=0;slot<fixture.displayedProducts.length;slot++){
   const mesh=fixture.displayedProducts[slot].mesh,animation=this.stockAnimations.find(item=>item.mesh===mesh),current=animation?mesh.position.clone():undefined
   this.positionShelfProduct(mesh,fixture,slot)
   if(animation&&current){animation.to.copy(mesh.position);mesh.position.copy(current)}
  }
  fixture.displayCount=fixture.displayedProducts.length
 }
 private addShelfProducts(p:StockItem,amount:number,fixture:PlacedFixture,origin?:THREE.Vector3):void{
  if(!this.fixtureAccepts(fixture,p))return
  const availableSlots=Math.max(0,this.fixtureDisplayCapacity(fixture.id)-fixture.displayedProducts.length)
  const count=Math.min(Math.max(0,Math.floor(amount)),availableSlots)
  for(let i=0;i<count;i++){
   const item=this.makeProductMesh(p),slot=fixture.displayedProducts.length
   this.positionShelfProduct(item,fixture,slot)
   const target=item.position.clone(),scale=item.scale.x
   if(this.mode==='playing'){
    fixture.mesh.updateWorldMatrix(true,false)
    const hand=origin?origin.clone():new THREE.Vector3(this.player.x,1.3,this.player.z+.45),from=fixture.mesh.worldToLocal(hand)
    item.position.copy(from);item.scale.setScalar(.08)
    this.stockAnimations.push({mesh:item,from,to:target,elapsed:-i*.045,duration:.42,scale})
   }
   fixture.mesh.add(item)
   fixture.displayedProducts.push({id:p.id,mesh:item})
   fixture.displayCount=fixture.displayedProducts.length
  }
 }

 private checkoutCustomer(lane?:number):Shopper|undefined{
  if(lane===undefined&&this.activeCustomer?.phase==='queue')return this.activeCustomer
  if(lane!==undefined&&this.activeCustomer?.phase==='queue'&&this.activeCustomer.lane===lane)return this.activeCustomer
  return this.shoppers.find(shopper=>shopper.phase==='queue'&&(lane===undefined||shopper.lane===lane))
 }
 private nearestRegisterLane():number{return this.player.x<0?-3.4:3.4}
 private beginCheckout(customer:Shopper):void{
  if(customer.phase!=='queue'||customer.checkoutSettled)return
  if(customer.checkoutStage){this.activeCustomer=customer;return}
  this.activeCustomer=customer;customer.checkoutStage='scanning';customer.queueTimer=0;customer.paymentApproved=false;customer.paymentError=''
  this.placeItemsOnBelt(customer);this.openCashierView(customer.lane,false)
  this.updateRegisterScreen(customer.lane,'CHECKOUT',0,0,'Scan each item on the belt')
  this.audio.play('checkout');this.toast('Register open. Drag or tap each item across the scanner.');this.publish()
 }
 registerAction():void{
  if(this.cashierView&&this.cashierLane!==null){
   const customer=this.checkoutCustomer(this.cashierLane)??this.activeCustomer
   if(!customer){this.toast('No customer at this counter yet.');return}
   if(!customer.checkoutStage)this.beginCheckout(customer)
   else if(customer.checkoutStage==='scanning')this.scan(customer)
   else if(customer.checkoutStage==='payment')this.takeCustomerPayment()
   else if(customer.checkoutStage==='change')this.toast(`Give exact change of ₹${Math.max(0,Math.round((customer.amountPaid??0)-(customer.paymentTotal??0)))} from the drawer.`)
   else this.toast(`Type ₹${customer.paymentTotal??0} on the card machine and press OK.`)
   return
  }
  this.interact()
 }
 private scan(c:Shopper):void{
  if(c.checkoutSettled||c.phase!=='queue')return
  if(!c.checkoutStage)c.checkoutStage='scanning'
  if(c.checkoutStage!=='scanning')return
  if(c.scanned>=c.items.length)return
  const id=c.items[c.scanned],p=products.find(x=>x.id===id);if(!p)return
  this.completeScan(c,id,undefined)
 }
 private advanceScan(c:Shopper,mesh:THREE.Group):void{
  if(c.checkoutSettled||c.phase!=='queue'||c.checkoutStage!=='scanning')return
  const id=(mesh.userData.productId as string|undefined)??c.items[c.scanned]
  if(!id||!products.some(p=>p.id===id))return
  this.completeScan(c,id,mesh)
 }
 private completeScan(c:Shopper,productId:string,specific?:THREE.Group):void{
  const p=products.find(x=>x.id===productId);if(!p)return
  let item:THREE.Group|undefined
  if(specific){const i=c.beltProducts.indexOf(specific);if(i>=0){c.beltProducts.splice(i,1);item=specific}}
  else if(c.beltProducts.length)item=c.beltProducts.shift()
  else{item=c.basketProducts.shift();if(item)c.basket.remove(item)}
  if(item)this.animateItemScan(c,item,productId)
  c.scanned++
  this.audio.play('barcode')
  const scannedTotal=this.scannedTotal(c)
  this.updateRegisterScreen(c.lane,p.name,scannedTotal,p.price,`Item ₹${p.price} · Total`)
  this.toast(`Barcode scanned · ${p.name} · ₹${p.price}`)
  if(c.scanned>=c.items.length)this.startPayment(c)
  this.publish()
 }
 private scannedTotal(c:Shopper):number{
  if(c.scannedProducts.length)return c.scannedProducts.reduce((sum,mesh)=>sum+(products.find(p=>p.id===mesh.userData.productId)?.price??0),0)
  return c.items.slice(0,c.scanned).reduce((sum,id)=>sum+(products.find(p=>p.id===id)?.price??0),0)
 }
 private remainingItems(c:Shopper):string[]{
  const remaining=[...(c.items??[])]
  const scannedProducts=c.scannedProducts??[]
  if(scannedProducts.length){for(const mesh of scannedProducts){const id=mesh.userData.productId as string|undefined;const index=id?remaining.indexOf(id):-1;if(index>=0)remaining.splice(index,1)}}
  else if((c.scanned??0)>0)return remaining.slice(c.scanned)
  return remaining
 }
 private startPayment(c:Shopper):void{
  c.checkoutStage='payment';c.paymentTotal=c.items.reduce((sum,id)=>sum+(products.find(p=>p.id===id)?.price??0),0)
  c.paymentMethod=(['cash','card'] as const)[Math.floor(Math.random()*2)];c.cashTendered=Math.ceil(((c.paymentTotal??0)+.01)/50)*50;c.timer=0;c.paymentApproved=false;c.paymentError=''
  this.createCustomerPaymentProp(c)
  this.updateRegisterScreen(c.lane,c.paymentMethod==='cash'?'CASH DUE':'CARD DUE',c.paymentTotal??0,0,'Tap the money in the hand')
  this.updateTerminalScreen(c.lane,[c.paymentMethod==='cash'?'CASH':'CARD','₹'+(c.paymentTotal??0)],'#8bffad')
  this.audio.play('checkout');this.toast(`${c.paymentMethod.toUpperCase()} payment ready. Tap the ${c.paymentMethod==='cash'?'cash':'card'} in the customer’s hand.`)
 }
 private placeItemsOnBelt(c:Shopper):void{
  if(c.beltProducts.length)return
  let index=0
  while(c.basketProducts.length){
   const item=c.basketProducts.shift()!;c.basket.remove(item)
   const id=c.items[index]??c.items[c.scanned]??(item.userData.productId as string|undefined)??products[0].id
   item.userData.productId=id;item.userData.checkoutShopper=c;c.beltProducts.push(item)
   const column=index%4,row=Math.floor(index/4)
   item.position.set(c.lane+(column-1)*.55,1.23,7.08+(row%2)*.2);item.scale.setScalar(.72);item.rotation.set(0,0,0);this.scene.add(item);index++
  }
 }
 private animateItemScan(c:Shopper,item:THREE.Group,productId:string):void{
  item.userData.productId=productId;item.userData.checkoutShopper=c;c.scannedProducts.push(item)
  if(item.parent!==this.scene){item.parent?.remove(item);this.scene.add(item)}
  const scanner=new THREE.Vector3(c.lane-.72,1.3,6.73),from=item.position.clone(),beam=this.scannerBeams.get(c.lane)
  if(beam){beam.visible=true;beam.userData.flashUntil=this.t+.32}
  const finish=()=>{
   if(c.checkoutSettled)return
   const station=this.bagStations.get(c.lane);if(!station)return
   const to=station.position.clone();to.y=1.05;const count=Math.max(0,station.children.length-4)
   this.checkoutTransfers.push({mesh:item,from:scanner.clone(),to,elapsed:0,duration:.3,onComplete:()=>{
    if(c.checkoutSettled)return
    item.parent?.remove(item);station.add(item);item.position.set(-.05+(count%2)*.08,.93+Math.floor(count/2)*.05,.16);item.rotation.set(0,0,0);item.scale.setScalar(.32)
   }})
  }
  this.checkoutTransfers.push({mesh:item,from,to:scanner,elapsed:0,duration:.26,onComplete:finish})
 }
 private cancelCheckoutAnimations(c:Shopper):void{
  const meshes=new Set<THREE.Group>([...c.scannedProducts,...c.beltProducts,...c.basketProducts])
  this.checkoutTransfers=this.checkoutTransfers.filter(t=>!meshes.has(t.mesh));this.scanAnimations=this.scanAnimations.filter(a=>!meshes.has(a.mesh))
 }
 private makePaymentToken(method:'cash'|'card'):THREE.Group{
  const token=new THREE.Group()
  if(method==='cash'){
   for(let i=0;i<4;i++){const note=new THREE.Mesh(new THREE.BoxGeometry(.25,.012,.13),new THREE.MeshStandardMaterial({color:['#6eaa72','#83bd81','#9bc98c','#5e9e6b'][i],roughness:.68}));note.position.set((i%2)*.025,i*.013,Math.floor(i/2)*.012);note.castShadow=true;token.add(note)}
  }else{
   const card=new THREE.Mesh(new THREE.BoxGeometry(.32,.022,.22),new THREE.MeshStandardMaterial({color:'#24384a',roughness:.38,metalness:.2}));card.castShadow=true;token.add(card)
   const chip=new THREE.Mesh(new THREE.BoxGeometry(.075,.006,.052),new THREE.MeshStandardMaterial({color:'#d9b35e',metalness:.68,roughness:.3}));chip.position.set(-.075,.015,.022);token.add(chip)
   const stripe=new THREE.Mesh(new THREE.BoxGeometry(.31,.006,.035),new THREE.MeshStandardMaterial({color:'#d8e3e3',roughness:.4}));stripe.position.set(0,.015,-.075);token.add(stripe)
  }
  token.userData.paymentMethod=method;return token
 }
 private createCustomerPaymentProp(c:Shopper):void{
  c.paymentProp?.parent?.remove(c.paymentProp)
  const token=this.makePaymentToken(c.paymentMethod??'card');token.position.set(.30,1.02,-.27);token.rotation.x=-.12;c.root.add(token);c.paymentProp=token
 }
 private makeDenominationToken(value:number):THREE.Group{
  const token=new THREE.Group();token.userData.denomination=value
  if(value>=10){const note=new THREE.Mesh(new THREE.BoxGeometry(.16,.012,.09),new THREE.MeshStandardMaterial({color:value>=100?'#7eae72':'#a8c782',roughness:.72}));note.castShadow=true;token.add(note)}
  else{const coin=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,.014,20),new THREE.MeshStandardMaterial({color:'#c7a858',metalness:.72,roughness:.3}));coin.rotation.x=Math.PI/2;coin.castShadow=true;token.add(coin)}
  return token
 }
 private transferToRegister(mesh:THREE.Group,c:Shopper,kind:'cash'|'card'):void{
  mesh.updateWorldMatrix(true,false);const from=mesh.getWorldPosition(new THREE.Vector3()),drawer=this.cashDrawers.get(c.lane),terminal=this.posTerminals.get(c.lane)
  const targetObject=kind==='cash'?drawer:terminal,target=targetObject?.getWorldPosition(new THREE.Vector3())??new THREE.Vector3(c.lane,1.35,6.8);target.y+=.18
  mesh.parent?.remove(mesh);this.scene.add(mesh);mesh.position.copy(from)
  this.checkoutTransfers.push({mesh,from,to:target,elapsed:0,duration:.38,onComplete:()=>{
   mesh.parent?.remove(mesh)
   if(kind==='cash'&&drawer){drawer.add(mesh);mesh.position.set(.02,.16,.01);mesh.rotation.set(0,0,0)}
   else if(kind==='card'&&terminal){terminal.add(mesh);mesh.position.set(0,.17,.015);mesh.rotation.set(-.12,0,0);c.checkoutToken=mesh}
  }})
 }
 private updateCheckoutTransfers(dt:number):void{
  for(const transfer of [...this.checkoutTransfers]){
   transfer.elapsed+=dt;const t=THREE.MathUtils.smootherstep(Math.min(1,transfer.elapsed/transfer.duration),0,1);transfer.mesh.position.lerpVectors(transfer.from,transfer.to,t)
   if(t>=1){this.checkoutTransfers=this.checkoutTransfers.filter(item=>item!==transfer);transfer.onComplete?.()}
  }
 }
 takeCustomerPayment():void{
  const c=this.checkoutCustomer();if(!c||c.checkoutSettled||c.checkoutStage!=='payment')return;c.queueTimer=0
  const method=c.paymentMethod??'card';if(!c.paymentProp||c.paymentProp.userData.paymentMethod!==method)this.createCustomerPaymentProp(c)
  if(c.paymentProp){const token=c.paymentProp;c.paymentProp=undefined;this.transferToRegister(token,c,method)}
  const total=c.paymentTotal??0;this.drawerOpen.set(c.lane,1)
  if(method==='cash'){
   c.amountPaid=c.cashTendered??Math.ceil((total+.01)/50)*50;c.changeNotes=[];c.changeProps=[];c.changeGiven=0
   const due=Math.max(0,Math.round(c.amountPaid-total))
   if(due<=.005){this.recordApproval(c,'cash');this.settleCheckout(c);return}
   c.checkoutStage='change';this.updateRegisterScreen(c.lane,'CHANGE DUE',due,0,`Cash received ₹${c.amountPaid}`);this.updateTerminalScreen(c.lane,['CASH','₹'+c.amountPaid],'#ffd45e');this.audio.play('cash');this.toast(`Cash accepted · ₹${c.amountPaid} received. Give exactly ₹${due} change.`)
  }else{c.checkoutStage='card-reader';c.cardEntry='';c.paymentApproved=false;c.paymentError='';this.updateRegisterScreen(c.lane,'CARD Payment',total,0,'Enter bill on card machine');this.updateTerminalScreen(c.lane,['ENTER BILL','₹—'],'#8bffad');this.toast('Card taken to the machine. Type the bill amount and press OK.')}
  this.publish()
 }
 private recordApproval(c:Shopper,method:'cash'|'card'):void{
  c.paymentApproved=true;c.paymentError='';const total=c.paymentTotal??0
  this.lastApproval={method,total,approved:true,until:this.t+2.8}
  this.updateTerminalScreen(c.lane,['APPROVED','₹'+total],'#8bffad');this.updateRegisterScreen(c.lane,method==='cash'?'PAID · CASH':'PAID · CARD',total,0,'APPROVED · Thank you');this.audio.play('win')
 }
 addChangeDenomination(denomination:number):void{
  const c=this.checkoutCustomer();if(!c||c.checkoutStage!=='change'||![500,200,100,50,20,10,5,2,1].includes(denomination))return
  const due=Math.max(0,Math.round((c.amountPaid??0)-(c.paymentTotal??0))),next=(c.changeGiven??0)+denomination
  if(next>due){this.toast('That note or coin is too much. Choose a smaller one.');return}
  c.changeNotes??=[];c.changeProps??=[];c.changeNotes.push(denomination);c.changeGiven=next;c.queueTimer=0
  const token=this.makeDenominationToken(denomination),drawer=this.cashDrawers.get(c.lane)
  if(drawer){drawer.add(token);const i=c.changeProps.length;token.position.set((i%4)*.12-.18,.18+Math.floor(i/4)*.025,.10)}
  c.changeProps.push(token);this.updateRegisterScreen(c.lane,'CHANGE',Math.max(0,due-next),0,`Give ₹${next} of ₹${due}`);this.audio.play('cash');this.publish()
 }
 undoChangeDenomination():void{
  const c=this.checkoutCustomer();if(!c||c.checkoutStage!=='change'||!c.changeNotes?.length)return
  c.changeNotes.pop();const token=c.changeProps?.pop();token?.parent?.remove(token);c.changeGiven=c.changeNotes.reduce((sum,value)=>sum+value,0);this.updateRegisterScreen(c.lane,'CHANGE',Math.max(0,Math.round((c.amountPaid??0)-(c.paymentTotal??0))-c.changeGiven),0,`Selected ₹${c.changeGiven}`);this.publish()
 }
 setCardEntry(value:string,publish=true):void{const c=this.checkoutCustomer();if(!c||c.checkoutStage!=='card-reader')return;const filtered=value.replace(/[^0-9.]/g,'');const dot=filtered.indexOf('.');c.cardEntry=(dot<0?filtered:`${filtered.slice(0,dot)}.${filtered.slice(dot+1).replace(/\./g,'')}`).slice(0,12);if(publish)this.publish()}
 submitPayment(amount:number|undefined):void{
  const c=this.checkoutCustomer();if(!c||c.checkoutSettled||!c.checkoutStage)return
  if(c.checkoutStage==='change'){
   const due=Math.max(0,Math.round((c.amountPaid??0)-(c.paymentTotal??0)))
   if((c.changeGiven??0)!==due){this.toast(`Give the exact change: ₹${due} due, ₹${c.changeGiven??0} selected.`);return}
   for(const [index,token] of (c.changeProps??[]).entries()){token.parent?.remove(token);c.root.add(token);token.position.set(.30+index*.045,1.0,-.30);token.rotation.set(0,0,0)}
   this.recordApproval(c,'cash');this.settleCheckout(c);return
  }
  if(c.checkoutStage!=='card-reader')return
  const total=c.paymentTotal??0
  if(amount===undefined||!Number.isFinite(amount)||amount<0){c.paymentError='Enter the bill amount.';this.updateTerminalScreen(c.lane,['ERROR','Type amount'],'#ff8a7a');this.toast('Enter a valid bill amount on the card machine.');this.publish();return}
  if(Math.abs(Math.round(amount)-Math.round(total))>0.005){c.paymentError=`Wrong amount. The bill is ₹${total}.`;this.updateTerminalScreen(c.lane,['DECLINED','₹'+Math.round(amount)],'#ff8a7a');this.audio.play('lose');this.toast(`Wrong amount. The bill is ₹${total}.`);this.publish();return}
  c.amountPaid=total;c.paymentError=''
  if(c.checkoutToken){const token=c.checkoutToken;c.checkoutToken=undefined;token.parent?.remove(token);c.root.add(token);token.position.set(.30,1.02,-.27);token.rotation.set(-.12,0,0)}
  this.recordApproval(c,'card');this.settleCheckout(c)
 }
 private settleCheckout(c:Shopper):void{
  if(c.checkoutSettled)return;c.checkoutSettled=true;const total=c.paymentTotal??0,received=c.paymentMethod==='cash'?(c.amountPaid??total):total,change=Math.max(0,received-total)
  this.cash+=received-change;this.revenue+=total;this.daySales+=total
  this.drawerOpen.set(c.lane,0);this.cancelCheckoutAnimations(c)
  this.addShopperBag(c);c.cheer=1.6;c.phase='leave';this.sendShopperToExit(c);c.checkoutStage=undefined;this.served++
  if(!this.lastApproval)this.lastApproval={method:c.paymentMethod??'card',total,approved:true,until:this.t+2.8}
  if(this.activeCustomer===c)this.activeCustomer=this.shoppers.find(other=>other!==c&&other.phase==='queue')??null
  this.refreshQueuePositions();this.audio.play('win');this.persistGameState();this.toast(`Payment complete · ₹${total} added · bag handed over.`);this.publish()
 }
 private addShopperBag(shopper:Shopper):void{
  let bag=shopper.root.userData.shoppingBag as THREE.Group|undefined
  if(!bag){bag=new THREE.Group();const paper=mat('#cf9b57',.92),ink=mat('#245f50',.88),body=new THREE.Mesh(new THREE.BoxGeometry(.31,.32,.19),paper);body.position.y=.2;body.castShadow=true;bag.add(body)
   const inside=new THREE.Mesh(new THREE.BoxGeometry(.25,.20,.14),mat('#77563b',.96));inside.position.set(0,.27,.005);bag.add(inside)
   for(const x of [-.09,.09]){const handle=new THREE.Mesh(new THREE.TorusGeometry(.047,.009,5,10,Math.PI),ink);handle.rotation.z=Math.PI;handle.position.set(x,.39,.003);bag.add(handle)}
   const mark=new THREE.Mesh(new THREE.BoxGeometry(.13,.06,.009),ink);mark.position.set(0,.20,.101);bag.add(mark);bag.position.set(-.48,.61,.12);shopper.root.add(bag);shopper.root.userData.shoppingBag=bag
  }
  shopper.root.userData.hasShoppingBag=true
  for(let index=0;index<shopper.scannedProducts.length;index++){
   const item=shopper.scannedProducts[index];item.parent?.remove(item);shopper.root.add(item);item.position.set(-.52+(index%2)*.12,.76+Math.floor(index/2)*.10,.17+Math.floor(index/2)*.05);item.rotation.set(0,index%2?.18:-.18,0);item.scale.setScalar(.40)
  }
 }
 private moveNextItemToConveyor(c:Shopper):void{const item=c.beltProducts.shift()??c.basketProducts.shift();if(!item)return;c.basket.remove(item);const id=(item.userData.productId as string|undefined)??c.items[c.scanned]??products[0].id;this.animateItemScan(c,item,id)}
 private updateScanAnimations(dt:number):void{for(const animation of [...this.scanAnimations]){animation.elapsed+=dt;const progress=THREE.MathUtils.smootherstep(Math.min(1,animation.elapsed/animation.duration),0,1);animation.mesh.position.lerpVectors(animation.from,animation.to,progress);if(progress>=1)this.scanAnimations=this.scanAnimations.filter(item=>item!==animation)}for(const beam of this.scannerBeams.values()){const active=Number(beam.userData.flashUntil??0)>this.t;beam.visible=active;const material=beam.material as THREE.MeshStandardMaterial;material.emissiveIntensity=active?2.8:.15}}
 private updateStockAnimations(dt:number):void{for(const animation of [...this.stockAnimations]){animation.elapsed+=dt;if(animation.elapsed<0)continue;const t=THREE.MathUtils.smootherstep(Math.min(1,animation.elapsed/animation.duration),0,1);animation.mesh.position.lerpVectors(animation.from,animation.to,t);animation.mesh.scale.setScalar(animation.scale*(.08+.92*t));if(t>=1)this.stockAnimations=this.stockAnimations.filter(item=>item!==animation)}}
 private updateCartonFlaps(dt:number):void{const parcels=[...this.deliveries,...this.droppedPackages,...this.thrownPackages.map(item=>({mesh:item.mesh})),...(this.carrying?[this.carrying]:[])],seen=new Set<THREE.Group>();for(const parcel of parcels){if(seen.has(parcel.mesh))continue;seen.add(parcel.mesh);const flaps=parcel.mesh.userData.cartonFlaps as THREE.Group[]|undefined;if(!flaps)continue;const open=!!parcel.mesh.userData.cartonOpened,k=1-Math.exp(-11*dt),targets=open?[-1.2,1.2]:[0,0];flaps.forEach((flap,index)=>{flap.rotation.x+=(targets[index]-flap.rotation.x)*k})}}
 private updateCartonBinHighlight():void{const visible=!!this.carrying&&this.carrying.qty===0;if(this.cartonReturnZone){this.cartonReturnZone.visible=visible;const fill=this.cartonReturnZone.children[0] as THREE.Mesh;if(fill?.material instanceof THREE.MeshBasicMaterial)fill.material.opacity=.12+Math.sin(this.t*3)*.035}}

 private shopperSpotBlocked(x:number,z:number):boolean{return this.obstacles.some(o=>Math.abs(x-o.x)<o.w/2+SHOPPER_NAV_RADIUS&&Math.abs(z-o.z)<o.d/2+SHOPPER_NAV_RADIUS)}
 private segmentClear(a:THREE.Vector3,b:THREE.Vector3):boolean{
  const distance=a.distanceTo(b),steps=Math.max(1,Math.ceil(distance/.16)),escapeDepths=this.obstacles.map(o=>({o,depth:Math.min(o.w/2+SHOPPER_NAV_RADIUS-Math.abs(a.x-o.x),o.d/2+SHOPPER_NAV_RADIUS-Math.abs(a.z-o.z))})).filter(item=>item.depth>0)
  for(let i=1;i<=steps;i++){
   const t=i/steps,x=THREE.MathUtils.lerp(a.x,b.x,t),z=THREE.MathUtils.lerp(a.z,b.z,t)
   if(Math.abs(x)>14.1||z< -14.2||(z>13.25&&(Math.abs(x)>1.02||z>15.2)))return false
   for(const o of this.obstacles){
    const dx=o.w/2+SHOPPER_NAV_RADIUS-Math.abs(x-o.x),dz=o.d/2+SHOPPER_NAV_RADIUS-Math.abs(z-o.z)
    if(dx>0&&dz>0){const initial=escapeDepths.find(item=>item.o===o);if(!initial||Math.min(dx,dz)>initial.depth+.012)return false}
   }
  }
  return true
 }
 private shopperObstaclePenetration(x:number,z:number):number{return this.obstacles.reduce((sum,o)=>{const dx=o.w/2+SHOPPER_NAV_RADIUS-Math.abs(x-o.x),dz=o.d/2+SHOPPER_NAV_RADIUS-Math.abs(z-o.z);return sum+(dx>0&&dz>0?Math.min(dx,dz):0)},0)}
 private findShopperPath(start:THREE.Vector3,target:THREE.Vector3):THREE.Vector3[]{
  const cell=.32,min=-15.2,count=96,total=count*count,index=(x:number,z:number)=>z*count+x,coords=(i:number)=>({x:i%count,z:Math.floor(i/count)}),toCell=(v:number)=>clamp(Math.round((v-min)/cell),1,count-2),startPenetration=this.shopperObstaclePenetration(start.x,start.z)
  const walkable=(x:number,z:number)=>{if(x<1||z<1||x>=count-1||z>=count-1)return false;const wx=min+x*cell,wz=min+z*cell;if(!(Math.abs(wx)<=14.1&&wz>=-14.2&&!(wz>13.25&&(Math.abs(wx)>1.02||wz>15.2))))return false;if(!this.shopperSpotBlocked(wx,wz))return true;if(startPenetration<=0)return false;const point=new THREE.Vector3(wx,0,wz);return this.shopperObstaclePenetration(wx,wz)<startPenetration-.001&&this.segmentClear(start,point)}
  const sx=toCell(start.x),sz=toCell(start.z),tx=toCell(target.x),tz=toCell(target.z),from=index(sx,sz),requested=index(tx,tz),previous=new Int32Array(total);previous.fill(-2);previous[from]=-1
  const queue=new Int32Array(total);let head=0,tail=0;queue[tail++]=from
  const steps=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] as const
  let goal=-1,bestDistance=Infinity
  while(head<tail){
   const current=queue[head++],point=coords(current),dxGoal=point.x-tx,dzGoal=point.z-tz,distance=dxGoal*dxGoal+dzGoal*dzGoal
   if(distance<bestDistance){bestDistance=distance;goal=current}
   if(current===requested)break
   for(const [dx,dz] of steps){
    const x=point.x+dx,z=point.z+dz,next=index(x,z)
    if(previous[next]!==-2||!walkable(x,z))continue
    if(dx!==0&&dz!==0&&(!walkable(point.x+dx,point.z)||!walkable(point.x,point.z+dz)))continue
    previous[next]=current;queue[tail++]=next
   }
  }
  if(goal<0||goal!==requested)return[]
  const route:THREE.Vector3[]=[]
  for(let current=goal;current!==from&&current>=0;current=previous[current]){const point=coords(current);route.push(new THREE.Vector3(min+point.x*cell,0,min+point.z*cell))}
  route.reverse()
  const waypoints:THREE.Vector3[]=[];let anchor=start.clone(),at=0
  while(at<route.length){let farthest=at;for(let next=at+1;next<route.length;next++){if(!this.segmentClear(anchor,route[next]))break;farthest=next}waypoints.push(route[farthest]);anchor=route[farthest];at=farthest+1}
  if(anchor.distanceTo(target)<.58&&this.segmentClear(anchor,target))waypoints.push(target.clone())
  return waypoints.length?waypoints:[start.clone()]
 }
 private shopperWithinReach(start:THREE.Vector3,target:THREE.Vector3):boolean{
  return start.distanceTo(target)<=SHOPPER_INTERACTION_RADIUS&&this.segmentClear(start,target)
 }
 private shopperRouteReaches(route:THREE.Vector3[],start:THREE.Vector3,target:THREE.Vector3,tolerance=SHOPPER_INTERACTION_RADIUS):boolean{
  if(this.shopperWithinReach(start,target))return true
  const endpoint=route[route.length-1]
  return !!endpoint&&endpoint.distanceTo(start)>.24&&endpoint.distanceTo(target)<=tolerance&&this.segmentClear(endpoint,target)
 }
 private setShopperTarget(c:Shopper,x:number,z:number):void{
  let tx=clamp(x,-14.1,14.1),tz=clamp(z,-14.2,15)
  if(tz>13.1)tx=0
  const requested=new THREE.Vector3(tx,0,tz),start=c.root.position.clone()
  let effectiveTarget=requested.clone()
  let route=this.findShopperPath(start,requested),endpoint=route[route.length-1]
  const trapped=!!endpoint&&route.length===1&&start.distanceTo(requested)>.7
  if(!endpoint||trapped||endpoint.distanceTo(requested)>.58){
   const candidates:THREE.Vector3[]=[]
   // Nearby alternatives handle grid-cell rounding without allowing a shopper
   // to finish a task from the wrong side of a fixture or queue.
   for(const radius of [.24,.38,.48])for(let i=0;i<16;i++){
    const angle=i*Math.PI/8
    candidates.push(new THREE.Vector3(clamp(tx+Math.cos(angle)*radius,-13.8,13.8),0,clamp(tz+Math.sin(angle)*radius,-13.8,13.1)))
   }
   let bestScore=Infinity,bestRoute:THREE.Vector3[]|undefined,bestPoint:THREE.Vector3|undefined
   for(const candidate of candidates){
    if(candidate.distanceTo(requested)>.5||this.shopperSpotBlocked(candidate.x,candidate.z))continue
    const candidateRoute=this.findShopperPath(start,candidate),last=candidateRoute[candidateRoute.length-1]
    if(!last||(candidateRoute.length===1&&start.distanceTo(candidate)>.65)||last.distanceTo(candidate)>.58)continue
    const length=candidateRoute.reduce((sum,point,index)=>sum+point.distanceTo(index?candidateRoute[index-1]:start),0)
    const score=length+candidate.distanceTo(requested)*1.8
    if(score<bestScore){bestScore=score;bestRoute=candidateRoute;bestPoint=last}
   }
   if(bestRoute&&bestPoint){route=bestRoute;endpoint=bestPoint;effectiveTarget=bestPoint.clone()}
  }
  c.path=route
  // The movement goal must match the endpoint of the route actually accepted.
  // Previously a nearby fallback route was selected, then discarded because
  // validation still compared it with the original blocked target. That left
  // shoppers repeatedly entering recovery with no usable path.
  c.target.copy(effectiveTarget)
  if(!this.shopperRouteReaches(route,start,effectiveTarget))c.path=[]
  c.pathIndex=0;c.progressTimer=0;c.lastGoalDistance=Infinity;c.repathCooldown=0
 }
 private sendShopperToExit(c:Shopper):void{
  const start=c.root.position.clone(),exitTarget=new THREE.Vector3(0,0,15),route=this.findShopperPath(start,exitTarget)
  c.target.copy(exitTarget)
  c.path=this.shopperRouteReaches(route,start,exitTarget)?route:[]
  c.pathIndex=0;c.blockedTimer=0;c.progressTimer=0;c.lastGoalDistance=Infinity;c.repathCooldown=0
 }
 private repathAroundFixture(c:Shopper):boolean{
  const start=c.root.position.clone(),goal=c.target.clone()
  const near=this.obstacles.map(o=>({o,dx:Math.max(Math.abs(start.x-o.x)-o.w/2,0),dz:Math.max(Math.abs(start.z-o.z)-o.d/2,0)})).filter(item=>Math.hypot(item.dx,item.dz)<3.6).sort((a,b)=>Math.hypot(a.dx,a.dz)-Math.hypot(b.dx,b.dz))
  for(const {o} of near){
   const pad=.78
   const candidates=[new THREE.Vector3(o.x-o.w/2-pad,0,o.z-o.d/2-pad),new THREE.Vector3(o.x+o.w/2+pad,0,o.z-o.d/2-pad),new THREE.Vector3(o.x-o.w/2-pad,0,o.z+o.d/2+pad),new THREE.Vector3(o.x+o.w/2+pad,0,o.z+o.d/2+pad),new THREE.Vector3(o.x-o.w/2-pad,0,o.z),new THREE.Vector3(o.x+o.w/2+pad,0,o.z),new THREE.Vector3(o.x,0,o.z-o.d/2-pad),new THREE.Vector3(o.x,0,o.z+o.d/2+pad)]
   const choices=candidates.filter(point=>Math.abs(point.x)<13.8&&point.z> -13.8&&point.z<13.1&&!this.shopperSpotBlocked(point.x,point.z)&&!this.shoppers.some(other=>other!==c&&other.root.position.distanceTo(point)<.85)).map(point=>({point,route:this.findShopperRouteVia(start,point,goal)})).filter((item):item is {point:THREE.Vector3;route:THREE.Vector3[]}=>!!item.route).sort((a,b)=>a.route.reduce((sum,point,index)=>sum+point.distanceTo(index?a.route[index-1]:start),0)-b.route.reduce((sum,point,index)=>sum+point.distanceTo(index?b.route[index-1]:start),0))
   if(choices.length){c.path=choices[0].route;c.pathIndex=0;return true}
  }
  return false
 }
 private repathShoppers():void{for(const shopper of this.shoppers){if(shopper.phase==='upstairs')continue;this.setShopperTarget(shopper,shopper.target.x,shopper.target.z)}}
 private repathUpperShoppers():void{for(const shopper of this.shoppers)if(shopper.phase==='upstairs'){shopper.path=[];shopper.pathIndex=0}}
 private refreshQueuePositions():void{
  for(const lane of [-3.4,3.4]){
   const waiting=this.shoppers.filter(c=>c.phase==='queue'&&c.lane===lane).sort((a,b)=>a.queueSlot-b.queueSlot)
   waiting.forEach((c,index)=>{c.queueSlot=index;const x=lane,z=QUEUE_BASE_Z+index*QUEUE_SPACING;if(Math.hypot(c.target.x-x,c.target.z-z)>.35)this.setShopperTarget(c,x,z)})
  }
 }
 private getFixtureApproachPoint(fixture:PlacedFixture,from:THREE.Vector3,requester?:Shopper):THREE.Vector3|undefined{
  const def=fixtureCatalog.find(item=>item.id===fixture.id)!,gap=.52
  const front=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),fixture.yaw),side=new THREE.Vector3(1,0,0).applyAxisAngle(new THREE.Vector3(0,1,0),fixture.yaw)
  const center=new THREE.Vector3(fixture.x,0,fixture.z)
  const serviceFaces=fixture.id==='hatstand'?[{normal:front,extent:def.depth,lateral:side,width:def.width},{normal:front.clone().negate(),extent:def.depth,lateral:side,width:def.width},{normal:side,extent:def.width,lateral:front,width:def.depth},{normal:side.clone().negate(),extent:def.width,lateral:front,width:def.depth}]:[{normal:front,extent:def.depth,lateral:side,width:def.width}]
  const candidates:THREE.Vector3[]=[]
  for(const face of serviceFaces){const origin=center.clone().addScaledVector(face.normal,face.extent/2+gap),limit=Math.max(0,face.width/2-.22),offsets=[0,-.34,.34,-.68,.68];for(const offset of offsets)if(Math.abs(offset)<=limit+.001)candidates.push(origin.clone().addScaledVector(face.lateral,offset))}
  const cost=(point:THREE.Vector3,path:THREE.Vector3[])=>{
   const distance=path.reduce((sum,p,i)=>sum+p.distanceTo(i?path[i-1]:from),0)
   let congestion=0
   for(const shopper of this.shoppers){if(shopper===requester)continue
    const approaching=shopper.phase==='shop'&&shopper.shoppingPlan[shopper.shoppingIndex]?.fixture===fixture
    const occupied=shopper.root.position.distanceTo(point),reserved=shopper.target.distanceTo(point)
    congestion+=Math.max(0,1.15-occupied)*.6
    if(approaching)congestion+=Math.max(0,1.05-reserved)*4.2
   }
   return distance+congestion
  }
  return candidates.filter(point=>Math.abs(point.x)<14&&point.z>-14&&point.z<14&&!this.shopperSpotBlocked(point.x,point.z)).map(point=>({point,path:this.findShopperPath(from,point)})).filter(candidate=>this.shopperRouteReaches(candidate.path,from,candidate.point)).sort((a,b)=>cost(a.point,a.path)-cost(b.point,b.path))[0]?.point
 }
 private upperSpotBlocked(x:number,z:number):boolean{return this.upstairsObstacles.some(o=>Math.abs(x-o.x)<o.w/2+SHOPPER_NAV_RADIUS&&Math.abs(z-o.z)<o.d/2+SHOPPER_NAV_RADIUS)}
 private upperSegmentClear(a:THREE.Vector3,b:THREE.Vector3):boolean{
  const distance=a.distanceTo(b),steps=Math.max(1,Math.ceil(distance/.16)),escapeDepths=this.upstairsObstacles.map(o=>({o,depth:Math.min(o.w/2+SHOPPER_NAV_RADIUS-Math.abs(a.x-o.x),o.d/2+SHOPPER_NAV_RADIUS-Math.abs(a.z-o.z))})).filter(item=>item.depth>0)
  for(let i=1;i<=steps;i++){
   const t=i/steps,x=THREE.MathUtils.lerp(a.x,b.x,t),z=THREE.MathUtils.lerp(a.z,b.z,t)
   if(x<FIRST_FLOOR.buildMinX||x>FIRST_FLOOR.buildMaxX||z<FIRST_FLOOR.buildMinZ||z>FIRST_FLOOR.buildMaxZ)return false
   for(const o of this.upstairsObstacles){
    const dx=o.w/2+SHOPPER_NAV_RADIUS-Math.abs(x-o.x),dz=o.d/2+SHOPPER_NAV_RADIUS-Math.abs(z-o.z)
    if(dx>0&&dz>0){const initial=escapeDepths.find(item=>item.o===o);if(!initial||Math.min(dx,dz)>initial.depth+.012)return false}
   }
  }
  return true
 }
 private findUpperPath(start:THREE.Vector3,target:THREE.Vector3):THREE.Vector3[]{
  const cell=.3,originX=FIRST_FLOOR.buildMinX,originZ=FIRST_FLOOR.buildMinZ,cols=Math.ceil((FIRST_FLOOR.buildMaxX-originX)/cell)+1,rows=Math.ceil((FIRST_FLOOR.buildMaxZ-originZ)/cell)+1,total=cols*rows,index=(x:number,z:number)=>z*cols+x,toCell=(v:number,o:number,n:number)=>clamp(Math.round((v-o)/cell),1,n-2),startPenetration=this.upstairsObstacles.reduce((sum,o)=>{const dx=o.w/2+SHOPPER_NAV_RADIUS-Math.abs(start.x-o.x),dz=o.d/2+SHOPPER_NAV_RADIUS-Math.abs(start.z-o.z);return sum+(dx>0&&dz>0?Math.min(dx,dz):0)},0)
  const walkable=(x:number,z:number)=>{if(x<1||z<1||x>=cols-1||z>=rows-1)return false;const wx=originX+x*cell,wz=originZ+z*cell;if(wx<FIRST_FLOOR.buildMinX||wx>FIRST_FLOOR.buildMaxX||wz<FIRST_FLOOR.buildMinZ||wz>FIRST_FLOOR.buildMaxZ)return false;if(!this.upperSpotBlocked(wx,wz))return true;if(startPenetration<=0)return false;return this.upperSegmentClear(start,new THREE.Vector3(wx,0,wz))}
  const sx=toCell(start.x,originX,cols),sz=toCell(start.z,originZ,rows),tx=toCell(target.x,originX,cols),tz=toCell(target.z,originZ,rows),from=index(sx,sz),requested=index(tx,tz),previous=new Int32Array(total);previous.fill(-2);previous[from]=-1
  const queue=new Int32Array(total);let head=0,tail=0;queue[tail++]=from
  const steps=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] as const
  let goal=-1,bestDistance=Infinity
  while(head<tail){
   const current=queue[head++],px=current%cols,pz=Math.floor(current/cols),dxGoal=px-tx,dzGoal=pz-tz,dist=dxGoal*dxGoal+dzGoal*dzGoal
   if(dist<bestDistance){bestDistance=dist;goal=current}
   if(current===requested)break
   for(const [dx,dz] of steps){
    const x=px+dx,z=pz+dz,next=index(x,z)
    if(previous[next]!==-2||!walkable(x,z))continue
    if(dx!==0&&dz!==0&&(!walkable(px+dx,pz)||!walkable(px,pz+dz)))continue
    previous[next]=current;queue[tail++]=next
   }
  }
  if(goal<0||goal!==requested)return[]
  const route:THREE.Vector3[]=[]
  for(let current=goal;current!==from&&current>=0;current=previous[current]){const px=current%cols,pz=Math.floor(current/cols);route.push(new THREE.Vector3(originX+px*cell,0,originZ+pz*cell))}
  route.reverse()
  const waypoints:THREE.Vector3[]=[];let anchor=start.clone(),at=0
  while(at<route.length){let farthest=at;for(let next=at+1;next<route.length;next++){if(!this.upperSegmentClear(anchor,route[next]))break;farthest=next}waypoints.push(route[farthest]);anchor=route[farthest];at=farthest+1}
  if(anchor.distanceTo(target)<.6&&this.upperSegmentClear(anchor,target))waypoints.push(target.clone())
  return waypoints.length?waypoints:[start.clone()]
 }
 private upperRouteReaches(route:THREE.Vector3[],start:THREE.Vector3,target:THREE.Vector3):boolean{
  if(start.distanceTo(target)<=SHOPPER_INTERACTION_RADIUS&&this.upperSegmentClear(start,target))return true
  const endpoint=route[route.length-1]
  return !!endpoint&&endpoint.distanceTo(target)<=.62&&this.upperSegmentClear(endpoint,target)
 }
 private getUpperFixtureApproachPoint(fixture:PlacedFixture,from:THREE.Vector3,requester?:Shopper):THREE.Vector3|undefined{
  const def=fixtureCatalog.find(item=>item.id===fixture.id)!,gap=.52
  const front=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),fixture.yaw),side=new THREE.Vector3(1,0,0).applyAxisAngle(new THREE.Vector3(0,1,0),fixture.yaw),center=new THREE.Vector3(fixture.x,0,fixture.z)
  const serviceFaces=[{normal:front,extent:def.depth,lateral:side,width:def.width},{normal:front.clone().negate(),extent:def.depth,lateral:side,width:def.width},{normal:side,extent:def.width,lateral:front,width:def.depth},{normal:side.clone().negate(),extent:def.width,lateral:front,width:def.depth}]
  const candidates:THREE.Vector3[]=[]
  for(const face of serviceFaces){const origin=center.clone().addScaledVector(face.normal,face.extent/2+gap),limit=Math.max(0,face.width/2-.22);for(const offset of [0,-.34,.34,-.68,.68])if(Math.abs(offset)<=limit+.001)candidates.push(origin.clone().addScaledVector(face.lateral,offset))}
  const inside=(point:THREE.Vector3)=>point.x>=FIRST_FLOOR.buildMinX+.1&&point.x<=FIRST_FLOOR.buildMaxX-.1&&point.z>=FIRST_FLOOR.buildMinZ+.1&&point.z<=FIRST_FLOOR.buildMaxZ-.1&&!this.upperSpotBlocked(point.x,point.z)
  const cost=(point:THREE.Vector3,path:THREE.Vector3[])=>{
   const distance=path.reduce((sum,p,i)=>sum+p.distanceTo(i?path[i-1]:from),0)
   let congestion=0
   for(const shopper of this.shoppers){if(shopper===requester||shopper.phase!=='upstairs')continue;const occupied=shopper.root.position.distanceTo(point),reserved=shopper.target.distanceTo(point);congestion+=Math.max(0,1.15-occupied)*.6+Math.max(0,1.05-reserved)*4.2}
   return distance+congestion
  }
  return candidates.filter(inside).map(point=>({point,path:this.findUpperPath(from,point)})).filter(candidate=>this.upperRouteReaches(candidate.path,from,candidate.point)).sort((a,b)=>cost(a.point,a.path)-cost(b.point,b.path))[0]?.point
 }
 private advanceUpperStop(shopper:Shopper):boolean{
  const stops=shopper.upperStops??[]
  while((shopper.upperIndex??0)<stops.length){const stop=stops[shopper.upperIndex??0],approach=this.fixtures.includes(stop.fixture)&&stop.fixture.upper?this.getUpperFixtureApproachPoint(stop.fixture,shopper.root.position,shopper):undefined
   if(approach){const route=this.findUpperPath(shopper.root.position,approach);if(this.upperRouteReaches(route,shopper.root.position,approach)){shopper.timer=shopper.profile.browseSeconds*(.75+Math.random()*.65);shopper.path=route;shopper.pathIndex=0;shopper.target.copy(approach);shopper.progressTimer=0;shopper.blockedTimer=0;shopper.lastGoalDistance=Infinity;return true}}
   this.releaseReservation(stop.id);shopper.upperIndex=(shopper.upperIndex??0)+1
  }
  return false
 }
 private completeUpperShoppingStop(shopper:Shopper):void{
  const stops=shopper.upperStops??[],index=shopper.upperIndex??0,stop=stops[index]
  if(!stop){this.finishUpperShopping(shopper);return}
  this.releaseReservation(stop.id)
  const product=products.find(p=>p.id===stop.id),displayIndex=stop.fixture.displayedProducts.findIndex(d=>d.id===stop.id)
  if(product&&product.qty>0&&this.fixtures.includes(stop.fixture)&&displayIndex>=0){
   const [display]=stop.fixture.displayedProducts.splice(displayIndex,1)
   const stockAnimation=this.stockAnimations.find(animation=>animation.mesh===display.mesh)
   if(stockAnimation){display.mesh.position.copy(stockAnimation.to);display.mesh.scale.setScalar(stockAnimation.scale);this.stockAnimations=this.stockAnimations.filter(animation=>animation!==stockAnimation)}
   stop.fixture.mesh.remove(display.mesh);this.reflowFixtureProducts(stop.fixture)
   product.qty--;display.mesh.scale.setScalar(.62);const slot=shopper.basketProducts.length;display.mesh.position.set((slot%2-.5)*.17,.16+Math.floor(slot/2)*.015,(Math.floor(slot/2)-.5)*.12);shopper.basket.add(display.mesh);shopper.basketProducts.push(display.mesh);shopper.items.push(stop.id)
  }
  shopper.upperIndex=index+1
  if(!this.advanceUpperStop(shopper))this.finishUpperShopping(shopper)
  this.publish()
 }
 private buildShoppingPlan(from:THREE.Vector3,profile:ShopperProfile=createShopperProfile()):ShoppingStop[]{const candidates:{stop:ShoppingStop;score:number}[]=[];for(const product of products){if(this.priceTiers.get(product.id)==='very-high'&&shouldSuppressVeryHighDemand(Math.random(),product.id===this.shortageProductId))continue;const reserved=this.stockReservations.get(product.id)??0;if(product.qty<=reserved)continue;const fixture=this.fixtures.filter(item=>!item.upper&&this.fixtureAccepts(item,product)&&item.displayedProducts.some(display=>display.id===product.id)).map(item=>({fixture:item,approach:this.getFixtureApproachPoint(item,from)})).filter(item=>item.approach).sort((a,b)=>a.approach!.distanceTo(from)-b.approach!.distanceTo(from))[0]?.fixture;if(!fixture)continue;const basePrice=this.basePrices.get(product.id)??product.price,tier=this.priceTiers.get(product.id)??'maintain',preferred=product.category===profile.preferredCategory,score=scoreProductForShopper(profile,product.price,basePrice,tier,preferred,Math.random());candidates.push({stop:{id:product.id,fixture},score})}if(profile.personality==='random'){for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]]}}else candidates.sort((a,b)=>b.score-a.score);const selected=candidates.slice(0,shopperItemCount(profile,candidates.length)).map(candidate=>candidate.stop);for(const stop of selected)this.stockReservations.set(stop.id,(this.stockReservations.get(stop.id)??0)+1);return selected}
 private buildUpperShoppingPlan(from:THREE.Vector3,profile:ShopperProfile):ShoppingStop[]{
  const fixtures=this.upperFixtures(),candidates:{stop:ShoppingStop;score:number}[]=[]
  for(const product of products){
   if(this.priceTiers.get(product.id)==='very-high'&&shouldSuppressVeryHighDemand(Math.random(),product.id===this.shortageProductId))continue
   const reserved=this.stockReservations.get(product.id)??0;if(product.qty<=reserved)continue
   const fixture=fixtures.filter(item=>this.fixtureAccepts(item,product)&&item.displayedProducts.some(display=>display.id===product.id)).map(item=>({fixture:item,approach:this.getUpperFixtureApproachPoint(item,from)})).filter(item=>item.approach).sort((a,b)=>a.approach!.distanceTo(from)-b.approach!.distanceTo(from))[0]?.fixture
   if(!fixture)continue
   const basePrice=this.basePrices.get(product.id)??product.price,tier=this.priceTiers.get(product.id)??'maintain',preferred=product.category===profile.preferredCategory,score=scoreProductForShopper(profile,product.price,basePrice,tier,preferred,Math.random())
   candidates.push({stop:{id:product.id,fixture},score})
  }
  if(profile.personality==='random'){for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]]}}else candidates.sort((a,b)=>b.score-a.score)
  const selected=candidates.slice(0,shopperItemCount(profile,candidates.length)).map(candidate=>candidate.stop)
  for(const stop of selected)this.stockReservations.set(stop.id,(this.stockReservations.get(stop.id)??0)+1)
  return selected
 }
 private releaseReservation(id:string):void{const remaining=(this.stockReservations.get(id)??0)-1;if(remaining>0)this.stockReservations.set(id,remaining);else this.stockReservations.delete(id)}
 private releaseShoppingPlan(shopper:Shopper,fromIndex=shopper.shoppingIndex):void{for(let index=fromIndex;index<shopper.shoppingPlan.length;index++)this.releaseReservation(shopper.shoppingPlan[index].id)}
 private releaseUpperReservations(shopper:Shopper):void{for(const stop of shopper.upperStops??[])this.releaseReservation(stop.id)}
 private upperFixtures():PlacedFixture[]{return this.fixtures.filter(f=>f.upper&&!f.house)}
 private upperFloorHasGoods():boolean{return this.upperFixtures().some(f=>f.displayedProducts.some(d=>{const product=products.find(p=>p.id===d.id);return !!product&&product.qty>0}))}
 private startUpperShopping(shopper:Shopper):void{
  const from=new THREE.Vector3(FIRST_FLOOR.topStair.x+.5,0,FIRST_FLOOR.topStair.z+.5)
  shopper.upperStops=this.buildUpperShoppingPlan(from,shopper.profile);shopper.upperIndex=0
  if(!shopper.upperStops.length){this.enqueueShopper(shopper);return}
  shopper.visitedUpstairs=true;shopper.phase='upstairs';shopper.upstairsTimer=0;shopper.timer=shopper.profile.browseSeconds
  shopper.root.position.copy(from);shopper.path=[];shopper.pathIndex=0;shopper.velocity.set(0,0,0);shopper.target.copy(from);shopper.recoveryFailures=0;shopper.blockedTimer=0;shopper.progressTimer=0;shopper.lastGoalDistance=Infinity
  if(this.firstFloor)this.firstFloor.add(shopper.root);else this.scene.add(shopper.root)
  if(!this.advanceUpperStop(shopper))this.finishUpperShopping(shopper)
 }
 private finishUpperShopping(shopper:Shopper):void{
  if(shopper.phase!=='upstairs')return
  this.releaseUpperReservations(shopper)
  this.scene.add(shopper.root)
  shopper.root.position.set(FIRST_FLOOR.groundStair.x-1.4,0,FIRST_FLOOR.groundStair.z+.2);shopper.path=[];shopper.pathIndex=0;shopper.velocity.set(0,0,0);shopper.target.copy(shopper.root.position)
  this.enqueueShopper(shopper)
  shopper.upperStops=[];shopper.upperIndex=0
 }
 private returnShopperBasket(shopper:Shopper):void{
  const heldItems=[...shopper.scannedProducts,...shopper.basketProducts],ids=shopper.items.slice(),held=new Set(heldItems)
  this.scanAnimations=this.scanAnimations.filter(animation=>!held.has(animation.mesh))
  heldItems.forEach((item,index)=>{
   const id=ids[index],product=products.find(candidate=>candidate.id===id),stop=shopper.shoppingPlan.find(candidate=>candidate.id===id)??shopper.upperStops?.find(candidate=>candidate.id===id)
   shopper.basket.remove(item);item.parent?.remove(item)
   if(product){
    product.qty=Math.min(product.max,product.qty+1)
    if(stop&&this.fixtures.includes(stop.fixture)&&stop.fixture.displayCount<this.fixtureDisplayCapacity(stop.fixture.id)){
     this.reflowFixtureProducts(stop.fixture)
     item.scale.setScalar(1);this.positionShelfProduct(item,stop.fixture,stop.fixture.displayedProducts.length);stop.fixture.mesh.add(item);stop.fixture.displayedProducts.push({id,mesh:item});stop.fixture.displayCount=stop.fixture.displayedProducts.length
    }else this.disposeProductMesh(item)
   }else this.disposeProductMesh(item)
  })
  shopper.basketProducts=[];shopper.scannedProducts=[];shopper.items=[];shopper.scanned=0
 }
 private finishShoppingTrip(shopper:Shopper):void{this.releaseShoppingPlan(shopper);shopper.shoppingIndex=shopper.shoppingPlan.length;if(shopper.items.length&&this.firstFloorUnlocked&&!shopper.visitedUpstairs&&this.upperFloorHasGoods()&&Math.random()<.4){this.startUpperShopping(shopper);return}this.enqueueShopper(shopper)}
 private enqueueShopper(shopper:Shopper):void{const leftQueue=this.shoppers.filter(other=>other.phase==='queue'&&other.lane===-3.4).length,rightQueue=this.shoppers.filter(other=>other.phase==='queue'&&other.lane===3.4).length;shopper.lane=leftQueue<=rightQueue?-3.4:3.4;shopper.queueSlot=shopper.lane===-3.4?leftQueue:rightQueue;const queueAhead=leftQueue+rightQueue;if(shopper.profile.personality==='impatient'&&queueAhead>=shopper.profile.queueLimit){this.returnShopperBasket(shopper);this.dayLostShoppers++;shopper.phase='leave';this.sendShopperToExit(shopper);return}
  if(shopper.items.length){shopper.phase='queue';shopper.queueTimer=0;shopper.timer=this.cashierSeconds>0?Math.max(2,8-this.staff*1.6):999;this.refreshQueuePositions();if(!this.activeCustomer)this.activeCustomer=shopper}else{this.dayLostShoppers++;shopper.phase='leave';this.sendShopperToExit(shopper)}}
 private abandonImpatientQueue(shopper:Shopper):void{this.returnShopperBasket(shopper);this.dayLostShoppers++;shopper.phase='leave';this.sendShopperToExit(shopper);if(this.activeCustomer===shopper)this.activeCustomer=this.shoppers.find(other=>other!==shopper&&other.phase==='queue')??null;this.refreshQueuePositions();this.toast('The checkout queue was too long. This shopper put their items back and left.') }
 private findShopperAlternative(shopper:Shopper,missing:ShoppingStop):ShoppingStop|undefined{
  const planned=new Set(shopper.shoppingPlan.filter((_,index)=>index!==shopper.shoppingIndex).map(stop=>stop.id)),candidates:{stop:ShoppingStop;score:number}[]=[]
  const missingCategory=products.find(product=>product.id===missing.id)?.category
  for(const product of products){
   if(product.id===missing.id||planned.has(product.id))continue
   if(this.priceTiers.get(product.id)==='very-high'&&shouldSuppressVeryHighDemand(Math.random(),product.id===this.shortageProductId))continue
   const reserved=this.stockReservations.get(product.id)??0
   if(product.qty<=reserved)continue
   for(const fixture of this.fixtures){if(fixture.upper)continue;
    if(!this.fixtureAccepts(fixture,product)||!fixture.displayedProducts.some(display=>display.id===product.id))continue
    const approach=this.getFixtureApproachPoint(fixture,shopper.root.position,shopper)
    if(!approach)continue
    const basePrice=this.basePrices.get(product.id)??product.price,tier=this.priceTiers.get(product.id)??'maintain',preferred=product.category===shopper.profile.preferredCategory
    const categoryFit=product.category===missingCategory?1.35:0
    const score=scoreProductForShopper(shopper.profile,product.price,basePrice,tier,preferred,Math.random())+categoryFit-approach.distanceTo(shopper.root.position)*.035
    candidates.push({stop:{id:product.id,fixture},score})
   }
  }
  candidates.sort((a,b)=>b.score-a.score)
  return candidates[0]?.stop
 }
 private completeShoppingStop(shopper:Shopper):void{
  const stop=shopper.shoppingPlan[shopper.shoppingIndex]
  if(!stop){this.finishShoppingTrip(shopper);return}
  this.releaseReservation(stop.id)
  const product=products.find(item=>item.id===stop.id),displayIndex=stop.fixture.displayedProducts.findIndex(item=>item.id===stop.id),priceTooHigh=!!product&&(shopper.profile.personality==='budget'||shopper.profile.personality==='careful')&&this.priceTiers.get(product.id)==='very-high'
  if(!product||product.qty<=0||!this.fixtures.includes(stop.fixture)||displayIndex<0||priceTooHigh){
   const alternative=this.findShopperAlternative(shopper,stop)
   if(alternative){shopper.shoppingPlan[shopper.shoppingIndex]=alternative;this.stockReservations.set(alternative.id,(this.stockReservations.get(alternative.id)??0)+1);const approach=this.getFixtureApproachPoint(alternative.fixture,shopper.root.position);if(approach){shopper.timer=shopper.profile.browseSeconds*(.75+Math.random()*.65);this.setShopperTarget(shopper,approach.x,approach.z);this.toast(priceTooHigh?'That price is too high. Comparing a cheaper alternative.':'That shelf was empty. Checking a stocked alternative nearby.');this.publish();return}this.releaseReservation(alternative.id)}
  }else{
   const [display]=stop.fixture.displayedProducts.splice(displayIndex,1)
   const stockAnimation=this.stockAnimations.find(animation=>animation.mesh===display.mesh)
   if(stockAnimation){display.mesh.position.copy(stockAnimation.to);display.mesh.scale.setScalar(stockAnimation.scale);this.stockAnimations=this.stockAnimations.filter(animation=>animation!==stockAnimation)}
   stop.fixture.mesh.remove(display.mesh)
   this.reflowFixtureProducts(stop.fixture)
   const inspected=display.mesh
   shopper.arms[0].rotation.x=-.72
   if(Math.random()<shopper.profile.returnChance){this.positionShelfProduct(inspected,stop.fixture,stop.fixture.displayedProducts.length);stop.fixture.mesh.add(inspected);stop.fixture.displayedProducts.push({id:product.id,mesh:inspected});stop.fixture.displayCount=stop.fixture.displayedProducts.length}
   else{product.qty--;inspected.scale.setScalar(.62);const slot=shopper.basketProducts.length;inspected.position.set((slot%2-.5)*.17,.16+Math.floor(slot/2)*.015,(Math.floor(slot/2)-.5)*.12);shopper.basket.add(inspected);shopper.basketProducts.push(inspected);shopper.items.push(stop.id)}
  }
  shopper.shoppingIndex++
  if(shopper.shoppingIndex>=shopper.shoppingPlan.length){this.finishShoppingTrip(shopper);return}
  if(!this.advanceToReachableShoppingStop(shopper)){this.finishShoppingTrip(shopper);return}
  this.publish()
 }
 private makeShopper(profile:ShopperProfile):{root:THREE.Group;basket:THREE.Group;arms:THREE.Group[];legs:THREE.Group[];head:THREE.Group;child?:THREE.Group}{return buildShopperModel(profile)}
 private spawnShopper(withCar=false):void{
  if(!this.shopOpen)return
  const carSpot=withCar?this.freeParkingSpot():-1
  if(withCar&&carSpot<0)return
  const profile=createShopperProfile(),{root,basket,arms,legs,head,child}=this.makeShopper(profile)
  const x=(Math.random()-.5)*1.5,z=15.2,startPoint=new THREE.Vector3(withCar?0:x,0,withCar?15.2:z)
  const shoppingPlan=this.buildShoppingPlan(startPoint,profile)
  if(!shoppingPlan.length)return
  const approach=this.getFixtureApproachPoint(shoppingPlan[0].fixture,startPoint)
  if(!approach){for(const stop of shoppingPlan)this.releaseReservation(stop.id);return}
  if(withCar)root.position.copy(this.parkingWalkPoint(carSpot));else root.position.set(x,0,z)
  root.visible=!withCar
  this.scene.add(root)
  const shopper:Shopper={aiOrder:this.nextShopperOrder++,root,target:new THREE.Vector3(x,0,0),path:[],pathIndex:0,phase:withCar?'arriving':'shop',timer:.5+Math.random()*profile.browseSeconds,basket,basketProducts:[],beltProducts:[],scannedProducts:[],items:[],satisfaction:100,visitedUpstairs:false,shoppingPlan,shoppingIndex:0,scanned:0,queueSlot:-1,lane:Math.random()<.5?-3.4:3.4,arms,legs,animationTime:Math.random()*5,profile,head,child,lookTimer:2+Math.random()*6,lookTarget:0,blockedTimer:0,queueTimer:0,progressTimer:0,recoveryFailures:0,repathCooldown:0,lastGoalDistance:Infinity,avoidanceSide:Math.random()<.5?-1:1,velocity:new THREE.Vector3(),parkIndex:0,cheer:0}
  this.shoppers.push(shopper)
  if(withCar&&carSpot>=0){this.giveShopperCar(shopper,carSpot);return}
  this.setShopperTarget(shopper,approach.x,approach.z)
 }
 private chooseShopperVelocity(c:Shopper,toward:THREE.Vector3,speed:number,dt:number):THREE.Vector3{
  if(toward.lengthSq()<.001)return new THREE.Vector3()
  const desired=toward.clone().normalize(),start=c.root.position,step=Math.max(.025,speed*Math.max(0,dt)),angles=[0,25,-25,50,-50,75,-75,105,-105,145,-145,180]
  let best:THREE.Vector3|undefined,bestScore=-Infinity
  for(const degrees of angles){const angle=degrees*Math.PI/180,dir=desired.clone().applyAxisAngle(new THREE.Vector3(0,1,0),angle),end=start.clone().addScaledVector(dir,step)
   if(!this.segmentClear(start,end))continue
   let safe=true,nearest=2.4,penalty=0
   for(const other of this.shoppers){if(other===c)continue
    const relativeStart=new THREE.Vector3(other.root.position.x-start.x,0,other.root.position.z-start.z)
    const otherDelta=other.velocity.clone().multiplyScalar(Math.max(0,dt)*.72),relativeDelta=new THREE.Vector3(otherDelta.x-(end.x-start.x),0,otherDelta.z-(end.z-start.z))
    const t=relativeDelta.lengthSq()>.0001?clamp(-relativeStart.dot(relativeDelta)/relativeDelta.lengthSq(),0,1):1
    const separation=relativeStart.clone().addScaledVector(relativeDelta,t).length(),initial=relativeStart.length(),final=relativeStart.clone().add(relativeDelta).length()
    nearest=Math.min(nearest,separation)
    // Avoid entering another shopper's personal space. If already crowded, choose a step that increases separation instead of freezing in place.
    // The narrow doorway is a short, shared choke point: allow a brief shoulder-to-shoulder squeeze there, while retaining wider personal space elsewhere.
    const inEntrance=start.z>13.25&&start.z<15.6&&other.root.position.z>13.25&&other.root.position.z<15.6,baseClearance=inEntrance ? .3 : .42,relaxation=Math.min(.14,Math.max(0,c.progressTimer??0)*.12),clearance=Math.max(inEntrance ? .3 : SHOPPER_NAV_RADIUS,baseClearance-relaxation)
    if(separation<clearance&&(initial>=clearance||final<initial+.006)){safe=false;break}
    if(separation<.82)penalty+=(.82-separation)*.12
   }
   if(!safe)continue
   const progress=Math.min(toward.length(),step)*dir.dot(desired),sidePreference=degrees===0?0:(Math.sign(degrees)===c.avoidanceSide?.012:0)
   const score=progress*3+Math.min(nearest,1.5)*.12-penalty-Math.abs(degrees)*.00018+sidePreference
   if(score>bestScore){bestScore=score;best=dir}
  }
  return best?best.multiplyScalar(speed):new THREE.Vector3()
 }
 private findShopperRouteVia(start:THREE.Vector3,via:THREE.Vector3,goal:THREE.Vector3):THREE.Vector3[]|undefined{
  const first=this.findShopperPath(start,via)
  if(!this.shopperRouteReaches(first,start,via))return
  // The first path may stop short of `via`; its last waypoint is the only safe handoff point for leg two.
  const junction=first[first.length-1]??start
  const second=this.findShopperPath(junction,goal)
  if(!this.shopperRouteReaches(second,junction,goal))return
  const route=[...first]
  for(const point of second)if(!route.length||point.distanceTo(route[route.length-1])>.08)route.push(point)
  return route.length?route:undefined
 }
 private recoverShopperPath(c:Shopper):boolean{
  const start=c.root.position.clone(),goal=c.target.clone(),candidates:THREE.Vector3[]=[]
  for(const radius of [1,1.55,2.15,2.8])for(let i=0;i<16;i++){const angle=i*Math.PI/8;candidates.push(start.clone().add(new THREE.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius)))}
  const choices=candidates.filter(point=>Math.abs(point.x)<13.8&&point.z> -13.8&&point.z<13.1&&!this.shopperSpotBlocked(point.x,point.z)&&!this.shoppers.some(other=>other!==c&&other.root.position.distanceTo(point)<.82)).map(point=>({point,route:this.findShopperRouteVia(start,point,goal)})).filter((item):item is {point:THREE.Vector3;route:THREE.Vector3[]}=>!!item.route).map(item=>({...item,score:start.distanceTo(item.point)+item.point.distanceTo(goal)})).sort((a,b)=>a.score-b.score)
  if(choices.length){c.path=choices[0].route;c.pathIndex=0;c.lastGoalDistance=Infinity;return true}
  const direct=this.findShopperPath(start,goal)
  if(this.shopperRouteReaches(direct,start,goal)){c.path=direct;c.pathIndex=0;c.lastGoalDistance=Infinity;return true}
  return false
 }
 private updateUnattendedCheckout(dt:number):void{
  if(this.cashierSeconds>0)return
  for(const c of [...this.shoppers]){
   if(c.phase!=='queue'||c.checkoutStage)continue
   if(!this.shopperWithinReach(c.root.position,c.target)){if(c.timer<900)c.timer=4;continue}
   if(c.timer>=900)c.timer=4
   c.timer-=dt
   if(c.timer>0)continue
   const remaining=c.items.length-c.scanned
   for(let i=0;i<remaining;i++)this.moveNextItemToConveyor(c)
   for(const id of c.items.slice(c.scanned)){const p=products.find(x=>x.id===id);if(p){this.cash+=p.price;this.revenue+=p.price}}
   c.scanned=c.items.length;this.persistGameState();this.addShopperBag(c);c.cheer=1.4;c.phase='leave';this.sendShopperToExit(c);this.served++
   if(this.activeCustomer===c)this.activeCustomer=this.shoppers.find(other=>other!==c&&other.phase==='queue')??null
   this.refreshQueuePositions();this.audio.play('win');this.toast('A customer completed self-checkout and left.')
  }
 }
 private updateShopperBrowsePacing(dt:number):void{
  // Pre-decrement before the normal update, which removes one more dt, so shelf dwell stays brief; repeated picks at one fixture skip dwell.
  for(const c of [...this.shoppers]){
   if(c.phase!=='shop'||!this.shopperWithinReach(c.root.position,c.target))continue
   const current=c.shoppingPlan[c.shoppingIndex],previous=c.shoppingPlan[c.shoppingIndex-1]
   if(previous&&current?.fixture===previous.fixture)c.timer=0
   else c.timer-=dt*5
  }
 }
 private advanceToReachableShoppingStop(c:Shopper):boolean{
  while(c.shoppingIndex<c.shoppingPlan.length){const stop=c.shoppingPlan[c.shoppingIndex],approach=this.fixtures.includes(stop.fixture)?this.getFixtureApproachPoint(stop.fixture,c.root.position,c):undefined
   if(approach){c.timer=c.profile.browseSeconds*(.75+Math.random()*.65);this.setShopperTarget(c,approach.x,approach.z);return true}
   this.releaseReservation(stop.id);c.shoppingIndex++
  }
  return false
 }
 private replanStalledShopper(c:Shopper):boolean{
  if(c.phase==='shop'){
   const stop=c.shoppingPlan[c.shoppingIndex]
   if(stop){const stoppedProduct=products.find(product=>product.id===stop.id),sameProduct=stoppedProduct?this.fixtures.filter(fixture=>!fixture.upper&&fixture!==stop.fixture&&this.fixtureAccepts(fixture,stoppedProduct)&&fixture.displayedProducts.some(display=>display.id===stop.id)).map(fixture=>({fixture,approach:this.getFixtureApproachPoint(fixture,c.root.position,c)})).filter(item=>item.approach).sort((a,b)=>a.approach!.distanceTo(c.root.position)-b.approach!.distanceTo(c.root.position))[0]:undefined
    if(sameProduct?.approach){stop.fixture=sameProduct.fixture;this.setShopperTarget(c,sameProduct.approach.x,sameProduct.approach.z);return true}
    const alternative=this.findShopperAlternative(c,stop),alternativeApproach=alternative?this.getFixtureApproachPoint(alternative.fixture,c.root.position,c):undefined
    if(alternative&&alternativeApproach){this.releaseReservation(stop.id);c.shoppingPlan[c.shoppingIndex]=alternative;this.stockReservations.set(alternative.id,(this.stockReservations.get(alternative.id)??0)+1);this.setShopperTarget(c,alternativeApproach.x,alternativeApproach.z);return true}
    this.releaseReservation(stop.id);c.shoppingIndex++
   }
   if(this.advanceToReachableShoppingStop(c))return true
   this.finishShoppingTrip(c);return true
  }
  if(c.phase==='queue'){this.refreshQueuePositions();return c.path.length>0||this.shopperWithinReach(c.root.position,c.target)}
  if(c.phase==='leave'){this.sendShopperToExit(c);return c.path.length>0||this.shopperWithinReach(c.root.position,c.target)}
  return false
 }
 private rescueStalledShopper(c:Shopper):void{
  c.recoveryFailures=0;c.blockedTimer=0;c.progressTimer=0
  if(c.phase==='shop'&&c.basketProducts.length>0){this.finishShoppingTrip(c);return}
  if(c.phase!=='leave'){
   this.releaseShoppingPlan(c);c.shoppingIndex=c.shoppingPlan.length;this.returnShopperBasket(c);this.dayLostShoppers++
   if(this.activeCustomer===c)this.activeCustomer=this.shoppers.find(other=>other!==c&&other.phase==='queue')??null
   c.phase='leave';c.checkoutStage=undefined;c.checkoutSettled=true;this.sendShopperToExit(c);this.refreshQueuePositions();return
  }
  this.scene.remove(c.root)
  const productsToDispose=[...c.scannedProducts,...c.basketProducts]
  this.scanAnimations=this.scanAnimations.filter(animation=>!productsToDispose.includes(animation.mesh))
  for(const item of c.scannedProducts){this.scene.remove(item);this.disposeProductMesh(item)}
  for(const item of c.basketProducts){c.basket.remove(item);this.disposeProductMesh(item)}
  if(this.activeCustomer===c)this.activeCustomer=this.shoppers.find(other=>other!==c&&other.phase==='queue')??null
  this.releaseShopperCar(c);this.shoppers=this.shoppers.filter(shopper=>shopper!==c);this.refreshQueuePositions()
 }
 private poseShopperWalk(c:Shopper,dt:number):void{
  const t=c.animationTime
  c.legs[0].rotation.x=Math.sin(t)*.50;c.legs[1].rotation.x=-Math.sin(t)*.50
  c.arms[0].rotation.x=Math.sin(t)*.36;c.arms[0].rotation.z=-.09
  // The right arm holds the basket steady at the hip instead of swinging.
  c.arms[1].rotation.x=-.62+Math.sin(t)*.06;c.arms[1].rotation.z=.16
  c.head.rotation.x=.03+Math.sin(t*2)*.014
  c.root.position.y=Math.abs(Math.sin(t))*.022
  if(c.cheer>0){c.cheer=Math.max(0,c.cheer-dt);const wave=Math.min(1,c.cheer*2.2);c.arms[0].rotation.x=-2.30*wave+Math.sin(this.t*12)*.10*wave;c.arms[0].rotation.z=-.09-Math.sin(this.t*12)*.32*wave;c.root.position.y=Math.abs(Math.sin(t*.8))*.06*wave}
 }
 private poseShopperIdle(c:Shopper,dt:number):void{
  const relax=Math.exp(-10*dt),soft=Math.exp(-6*dt)
  for(const limb of c.legs)limb.rotation.x*=relax
  c.arms[0].rotation.x*=relax;c.arms[0].rotation.z=-.09+(c.arms[0].rotation.z+.09)*relax
  c.arms[1].rotation.x*=soft;c.arms[1].rotation.z=.09+(c.arms[1].rotation.z-.09)*soft
  c.head.rotation.x=.03+(c.head.rotation.x-.03)*soft
  c.root.position.y*=Math.exp(-14*dt)
  if(c.cheer>0){c.cheer=Math.max(0,c.cheer-dt);const wave=Math.min(1,c.cheer*2.2);c.arms[0].rotation.x=-2.30*wave;c.arms[0].rotation.z=-.09-Math.sin(this.t*12)*.32*wave;c.root.position.y=Math.abs(Math.sin(this.t*9))*.05*wave}
 }
 private updateShoppers(dt:number):void{for(const c of [...this.shoppers]){if(c.phase==='arriving')continue;if(c.phase==='to-store'||c.phase==='to-car'){this.updateParkingWalk(c,dt);continue}if(c.phase==='upstairs'){this.updateUpstairsShopper(c,dt);continue}if(c.recoveryFailures>=4){this.rescueStalledShopper(c);continue}if(c.phase==='shop'&&c.recoveryFailures>=2&&c.repathCooldown<=0&&this.replanStalledShopper(c)){c.recoveryFailures++;c.blockedTimer=0;c.progressTimer=0;c.lastGoalDistance=Infinity;c.repathCooldown=.3;continue}c.repathCooldown=Math.max(0,c.repathCooldown-dt);if(c.phase==='queue'){c.queueTimer+=dt;if(!c.checkoutStage&&c.queueTimer>8)c.satisfaction=Math.max(10,(c.satisfaction??100)-dt*2.5)}if(c.phase==='queue'&&!c.checkoutStage&&c.profile.personality==='impatient'){const queueAhead=this.shoppers.filter(other=>other.phase==='queue').indexOf(c);if(queueAhead>=c.profile.queueLimit||c.queueTimer>=14){this.abandonImpatientQueue(c);continue}}if(c.phase==='queue'&&this.cashierSeconds>0&&this.shopperWithinReach(c.root.position,c.target)){c.timer-=dt;if(c.timer<=0){const remaining=c.items.length-c.scanned;for(let i=0;i<remaining;i++)this.moveNextItemToConveyor(c);for(const id of c.items.slice(c.scanned)){const p=products.find(x=>x.id===id);if(p){this.cash+=p.price;this.revenue+=p.price;this.daySales+=p.price}}c.scanned=c.items.length;this.persistGameState();this.addShopperBag(c);c.cheer=1.4;c.phase='leave';this.sendShopperToExit(c);this.served++;if(this.activeCustomer===c)this.activeCustomer=this.shoppers.find(other=>other!==c&&other.phase==='queue')??null;this.refreshQueuePositions();this.audio.play('win');this.toast('Your cashier served a customer. Sale added to your till!')}}if(c.phase==='queue'&&c.checkoutSettled){this.addShopperBag(c);c.phase='leave';this.sendShopperToExit(c);this.refreshQueuePositions()}if(c.phase==='queue'&&this.shopperWithinReach(c.root.position,c.target)){c.path=[c.target.clone()];c.pathIndex=0;c.velocity.set(0,0,0)}if(c.path.length===0&&c.repathCooldown<=0){const repaired=this.recoverShopperPath(c)||this.repathAroundFixture(c);c.repathCooldown=repaired?1.15:.55;if(repaired){c.blockedTimer=0;c.progressTimer=0;c.lastGoalDistance=Infinity}else c.recoveryFailures++}let waypoint=c.path[c.pathIndex];const v=waypoint?new THREE.Vector3(waypoint.x-c.root.position.x,0,waypoint.z-c.root.position.z):new THREE.Vector3();while(v.length()<.24&&c.pathIndex<c.path.length-1){c.pathIndex++;/* Each leg needs a fresh progress baseline; a previous waypoint near zero must not trigger detour recovery on the next leg. */c.lastGoalDistance=Infinity;c.progressTimer=0;waypoint=c.path[c.pathIndex];v.set(waypoint.x-c.root.position.x,0,waypoint.z-c.root.position.z)}if(waypoint&&c.pathIndex>=c.path.length-1&&v.length()<.24&&!this.shopperWithinReach(c.root.position,c.target)){c.path=[]}let moving=v.length()>.2;if(moving){
  const speed=c.phase==='leave'?Math.max(1.9,c.profile.walkSpeed*1.3):c.profile.walkSpeed*(.95+.05*Math.sin(c.animationTime*.3)),desiredVelocity=this.chooseShopperVelocity(c,v,speed,dt)
  if(desiredVelocity.lengthSq()>.001){
   const displacement=desiredVelocity.clone().multiplyScalar(dt)
   const alignment=desiredVelocity.clone().normalize().dot(v.clone().normalize())
   const arrivalRadius=c.pathIndex<c.path.length-1?.12:.14
   if(v.length()>arrivalRadius){
    const maxForwardStep=Math.max(0,v.length()-arrivalRadius),forwardStep=displacement.dot(v.clone().normalize())
    if(forwardStep>maxForwardStep)displacement.addScaledVector(v.clone().normalize(),maxForwardStep-forwardStep)
   }
   const nextPosition=c.root.position.clone().add(displacement)
   if(this.segmentClear(c.root.position,nextPosition)){
    const actualVelocity=dt>0?displacement.clone().divideScalar(dt):new THREE.Vector3()
    c.velocity.copy(actualVelocity);c.root.position.copy(nextPosition);if(actualVelocity.lengthSq()>.09){const heading=Math.atan2(actualVelocity.x,actualVelocity.z),turn=Math.atan2(Math.sin(heading-c.root.rotation.y),Math.cos(heading-c.root.rotation.y));c.root.rotation.y+=turn*(1-Math.exp(-8*dt));c.animationTime+=dt*(4.4+actualVelocity.length()*1.5);this.poseShopperWalk(c,dt)}else{moving=false;this.poseShopperIdle(c,dt)}
    if(moving){if(alignment>.72)c.blockedTimer=Math.max(0,c.blockedTimer-dt*1.5);else c.blockedTimer+=dt*.35}
   }else{c.velocity.set(0,0,0);moving=false}
  }else{c.velocity.set(0,0,0);moving=false}
  if(moving){
   const remaining=waypoint.distanceTo(c.root.position)
   if(!Number.isFinite(c.lastGoalDistance)){c.lastGoalDistance=remaining;c.progressTimer=0}else if(remaining<c.lastGoalDistance-.025){c.lastGoalDistance=remaining;c.progressTimer=0;c.recoveryFailures=0}else c.progressTimer+=dt
   if((c.blockedTimer>.7||c.progressTimer>1.25)&&c.repathCooldown<=0){
    const repaired=this.repathAroundFixture(c)||(c.phase!=='queue'&&this.recoverShopperPath(c))
    if(!repaired)c.recoveryFailures++
    c.repathCooldown=repaired?1.15:.55
    c.blockedTimer=0;c.progressTimer=0;c.lastGoalDistance=Infinity
   }
  }
 }if(!moving){c.velocity.set(0,0,0);if(!this.shopperWithinReach(c.root.position,c.target)){c.progressTimer+=dt;c.blockedTimer+=dt;if(c.progressTimer>1.4&&c.repathCooldown<=0){const repaired=this.repathAroundFixture(c)||this.recoverShopperPath(c);c.recoveryFailures++;c.repathCooldown=repaired?1.1:.7;c.progressTimer=0;c.blockedTimer=0;c.lastGoalDistance=Infinity}}else{c.progressTimer=0;c.blockedTimer=0}this.poseShopperIdle(c,dt);if(c.phase==='shop'&&c.root.position.distanceTo(c.target)<.9){const reach=.5+.5*Math.sin(this.t*3.8);c.arms[0].rotation.x=-.85*reach;c.arms[0].rotation.z=.12}c.lookTimer-=dt;const playerDist=this.upstairs?Infinity:Math.hypot(this.player.x-c.root.position.x,this.player.z-c.root.position.z);if(c.phase==='queue'&&!c.checkoutStage&&(c.profile.personality==='impatient'||c.queueTimer>9)&&playerDist>1.2)c.lookTarget=Math.sin(this.t*5.2+c.aiOrder)*.45;else if(playerDist>0.7&&playerDist<3.4){const toPlayer=Math.atan2(this.player.x-c.root.position.x,this.player.z-c.root.position.z)-c.root.rotation.y;c.lookTarget=clamp(Math.atan2(Math.sin(toPlayer),Math.cos(toPlayer)),-.95,.95)}else if(c.lookTimer<=0){c.lookTarget=(Math.random()-.5)*1.15;c.lookTimer=1.5+Math.random()*4.5}}c.head.rotation.y+=((moving?0:c.lookTarget)-c.head.rotation.y)*(1-Math.exp(-3.2*dt));if(c.child){c.child.position.x=-.48+Math.sin(c.animationTime*.35)*.035;c.child.position.y=Math.abs(Math.sin(c.animationTime*.62))*(moving?.06:.012);c.child.rotation.y=Math.sin(c.animationTime*.24+c.aiOrder)*.16}if(c.phase==='shop'&&this.shopperWithinReach(c.root.position,c.target)){c.timer-=dt;if(c.timer<=0)this.completeShoppingStop(c)}if(c.phase==='leave'&&c.root.position.z>14&&c.root.position.distanceTo(c.target)<.8){const parkedCar=this.shopperCars.get(c);if(parkedCar){const stand=this.parkingWalkPoint(parkedCar.spot);c.phase='to-car';c.parkPath=[new THREE.Vector3(9.2,0,15.5),new THREE.Vector3(13.8,0,PARKING.aisleZ),stand];c.parkIndex=0;c.path=[];c.target.copy(c.parkPath[0]);c.velocity.set(0,0,0);this.generateCustomerWaste(c.root.position.x)}else{this.releaseShoppingPlan(c);this.scene.remove(c.root);this.generateCustomerWaste(c.root.position.x);for(const mesh of c.scannedProducts){mesh.parent?.remove(mesh);this.disposeProductMesh(mesh)}for(const mesh of c.basketProducts)this.disposeProductMesh(mesh);this.releaseShopperCar(c);this.shoppers=this.shoppers.filter(shopper=>shopper!==c);this.refreshQueuePositions()}}}}
 private disposeProductMesh(group:THREE.Group):void{const shared=new Set<THREE.Material>(productLabelCache.values());group.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh;if(mesh.userData.sharedAsset)return;mesh.geometry.dispose();for(const material of(Array.isArray(mesh.material)?mesh.material:[mesh.material]))if(!shared.has(material)){(material as THREE.MeshStandardMaterial).map?.dispose();material.dispose()}}})}
 private mountCarriedParcel(parcel:THREE.Group):void{const firstPerson=this.cameraMode==='first',parent=firstPerson?this.firstPersonCarryRig:(this.model??this.playerMesh);parcel.parent?.remove(parcel);parcel.position.set(0,firstPerson?0:1.08,firstPerson?0:.62);parcel.rotation.set(0,0,0);parcel.visible=true;parent.add(parcel);this.carryMesh=parcel;if(this.carryHands)this.carryHands.parent?.remove(this.carryHands);const hands=new THREE.Group(),skin=mat('#bb815e'),shirt=mat('#155f53');for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(firstPerson?side*.22:side*.37,firstPerson?.04:1.2,firstPerson?.08:.50);arm.rotation.x=firstPerson?-.25:-.85;const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.065,.22,3,8),shirt);sleeve.position.y=-.08;arm.add(sleeve);const hand=new THREE.Mesh(new THREE.SphereGeometry(.075,10,8),skin);hand.position.set(-side*.04,-.22,.04);arm.add(hand);hands.add(arm)}parent.add(hands);this.carryHands=hands}
 private persistGameState():void{if(!this.storage)return;const save:GameSave={version:1,day:this.day,dayElapsed:this.dayElapsed,electricityDebt:this.electricityDebt,cash:this.cash,firstFloorUnlocked:this.firstFloorUnlocked,guardSeconds:this.guardSeconds,cctvOn:this.cctvOn,inventoryLoss:this.inventoryLoss,parkingLevel:this.parkingLevel,revenue:this.revenue,served:this.served,level:this.level,shopOpen:this.shopOpen,player:{x:this.player.x,z:this.player.z,yaw:this.yaw,avatarYaw:this.avatarYaw,pitch:this.pitch,camera:this.cameraMode},stock:products.map(p=>({id:p.id,qty:p.qty,price:p.price,tier:this.priceTiers.get(p.id)??'maintain'})),fixtures:this.fixtures.filter(f=>!f.house).map(f=>({id:f.id,x:f.x,z:f.z,yaw:f.yaw,products:f.displayedProducts.map(d=>d.id),upper:f.upper===true})),house:{fridge:(this.houseFixture('fridge')?.displayedProducts??[]).map(d=>d.id),shelf:(this.houseFixture('shelf')?.displayedProducts??[]).map(d=>d.id)},needs:{...this.needs},droppedFixtures:this.droppedFixtures.map(f=>({id:f.id,x:f.x,z:f.z,yaw:f.yaw,products:f.displayedProducts.map(d=>d.id),upper:f.upper===true})),deliveries:this.deliveries.map(d=>({id:d.id,qty:d.qty})),carrying:this.carrying?{id:this.carrying.id,qty:this.carrying.qty,opened:!!this.carrying.mesh.userData.cartonOpened}:null,dropped:this.droppedPackages.map(d=>({id:d.id,qty:d.qty,x:d.mesh.position.x,z:d.mesh.position.z,opened:!!d.mesh.userData.cartonOpened})),carryingFixture:this.carryingFixture??null,car:this.personalCar?{x:this.personalCar.x,z:this.personalCar.z,heading:this.personalCar.heading}:undefined,decorations:[...this.placedDecor.map(d=>({id:d.id,x:d.x,z:d.z,yaw:d.yaw,house:!!d.house})),...(this.previewDecoration?[{id:this.previewDecoration.id,x:this.previewDecoration.x,z:this.previewDecoration.z,yaw:this.previewDecoration.yaw,house:this.inHouse}]:[])]};writeGameSave(save,this.storage)}
 private restoreGame(save:GameSave|null):void{if(!save)return;if(save.car)this.savedCar=save.car;for(const item of save.decorations??[]){const def=decorCatalog.find(d=>d.id===item.id);if(!def)continue;const inHouse=item.house===true,mesh=this.makeDecorationMesh(def.id);const fixed=this.placeDecorationMesh(mesh,def.id,item.x,item.z,item.yaw,inHouse);if(inHouse)this.houseGroup.add(mesh);else this.scene.add(mesh);this.placedDecor.push({id:def.id,mesh,x:fixed.x,z:fixed.z,yaw:fixed.yaw,house:inHouse});if(this.decorationBlocksPath(def.id)){const s=this.decorationFootprint(def.id),r=Math.abs(Math.sin(item.yaw))>.5;const obstacle={x:fixed.x,z:fixed.z,w:r?s.d:s.w,d:r?s.w:s.d};if(inHouse)this.houseObstacles.push(obstacle);else this.obstacles.push(obstacle)}}this.hasLoadedSave=true;this.day=save.day??1;this.dayElapsed=DAY_NIGHT.daySeconds;if(save.needs)this.needs={hunger:clamp(save.needs.hunger,0,100),thirst:clamp(save.needs.thirst,0,100),energy:clamp(save.needs.energy,0,100),hygiene:clamp(save.needs.hygiene,0,100)};this.electricityDebt=save.electricityDebt??0;this.cash=save.cash;if(save.firstFloorUnlocked){this.firstFloorUnlocked=true;this.ensureFirstFloor();this.setStairLock(false)}this.guardSeconds=save.guardSeconds??0;this.cctvOn=save.cctvOn===true;this.inventoryLoss=save.inventoryLoss??0;this.parkingLevel=save.parkingLevel??1;this.revenue=save.revenue;this.served=save.served;this.level=save.level;this.shopOpen=save.shopOpen;this.carryingFixture=save.carryingFixture as FixtureId|null??undefined;this.player.set(save.player.x,0,save.player.z);this.yaw=save.player.yaw;this.avatarYaw=save.player.avatarYaw;this.pitch=save.player.pitch;this.cameraMode=save.player.camera;for(const item of save.stock){const product=products.find(p=>p.id===item.id);if(product){product.qty=Math.min(product.max,item.qty);product.price=item.price;this.priceTiers.set(item.id,item.tier)}}for(const old of this.fixtures)this.scene.remove(old.mesh);this.obstacles=this.obstacles.filter(o=>!this.fixtures.some(f=>o.x===f.x&&o.z===f.z));this.fixtures=[];this.upstairsObstacles=[];const restoreDisplays=(fixture:PlacedFixture,ids:string[])=>{for(const id of ids){const product=products.find(p=>p.id===id);if(product&&this.fixtureAccepts(fixture,product))this.addShelfProducts(product,1,fixture)}};for(const item of save.fixtures){if(!fixtureCatalog.some(f=>f.id===item.id))continue;const upper=item.upper===true;if(upper)this.ensureFirstFloor();const desiredX=upper?clamp(item.x,FIRST_FLOOR.buildMinX+1,FIRST_FLOOR.buildMaxX-1):clamp(item.x,-12,12),desiredZ=upper?clamp(item.z,FIRST_FLOOR.buildMinZ+1,FIRST_FLOOR.buildMaxZ-1):clamp(item.z,-11,10),safe=this.findSafeRestoredFixturePosition(item.id as FixtureId,desiredX,desiredZ,item.yaw,upper),fixture=this.addPlacedFixture(item.id as FixtureId,safe.x,safe.z,item.yaw,undefined,0,[],false,upper);restoreDisplays(fixture,item.products)}if(save.house){const restoreHouse=(kind:'fridge'|'shelf',ids:string[])=>{const fixture=this.houseFixture(kind);if(!fixture)return;for(const id of ids){const product=products.find(p=>p.id===id);if(product&&this.fixtureAccepts(fixture,product))this.addShelfProducts(product,1,fixture)}};restoreHouse('fridge',save.house.fridge);restoreHouse('shelf',save.house.shelf)}for(const item of save.droppedFixtures){if(!fixtureCatalog.some(f=>f.id===item.id))continue;const upper=item.upper===true;if(upper)this.ensureFirstFloor();const mesh=this.makeFixtureMesh(item.id as FixtureId);mesh.position.set(item.x,0,item.z);mesh.rotation.y=item.yaw;if(upper)(this.firstFloor??this.scene).add(mesh);else this.scene.add(mesh);const fixture:PlacedFixture={id:item.id as FixtureId,name:fixtureCatalog.find(f=>f.id===item.id)!.name,mesh,x:item.x,z:item.z,yaw:item.yaw,displayCount:0,displayedProducts:[],upper};restoreDisplays(fixture,item.products);this.droppedFixtures.push({...fixture})}const addDeliveryCartons=(product:StockItem,units:number)=>{let remaining=Math.max(0,Math.floor(units));while(remaining>0){const qty=Math.min(ITEMS_PER_CARTON,remaining),parcel=this.makeParcel(product,qty);this.deliveries.push({id:product.id,qty,mesh:parcel});this.scene.add(parcel);remaining-=qty}}
  const addDroppedCartons=(product:StockItem,units:number,x:number,z:number,opened=false)=>{let remaining=Math.max(0,Math.floor(units)),index=0;do{const qty=Math.min(ITEMS_PER_CARTON,remaining),parcel=this.makeParcel(product,qty);parcel.userData.cartonOpened=opened||qty===0;parcel.position.set(x+(index%3)*.62,0,z+Math.floor(index/3)*.54);this.scene.add(parcel);this.droppedPackages.push({id:product.id,qty,mesh:parcel});remaining-=qty;index++}while(remaining>0)}
  for(const item of save.deliveries){const product=products.find(p=>p.id===item.id);if(product)addDeliveryCartons(product,item.qty)}
  for(const item of save.dropped){const product=products.find(p=>p.id===item.id);if(product)addDroppedCartons(product,item.qty,item.x,item.z,item.opened===true)}
  if(save.carrying){const product=products.find(p=>p.id===save.carrying!.id);if(product){const remaining=Math.max(0,Math.floor(save.carrying.qty)),carriedQty=Math.min(ITEMS_PER_CARTON,remaining),parcel=this.makeParcel(product,carriedQty);parcel.userData.cartonOpened=save.carrying.opened===true||carriedQty===0;this.carrying={id:product.id,qty:carriedQty,mesh:parcel};this.carryMesh=parcel;if(remaining>carriedQty)addDroppedCartons(product,remaining-carriedQty,this.player.x,this.player.z+.8,save.carrying.opened===true)}}
  this.positionDeliveryParcels();this.updateShopStatusBoard()}
 private announceShortage():void{this.shortageElapsed=0;const candidates=products.filter(p=>p.qty<=Math.max(2,Math.ceil(p.max*.25)));const product=candidates.length?candidates[Math.floor(Math.random()*candidates.length)]:products[Math.floor(Math.random()*products.length)];this.shortageProductId=product.id;this.toast(`there is shortage of ${product.name} product`);this.publish()}
 private snapshot():Snapshot{const customer=this.checkoutCustomer(),fridge=this.nearestFridge();return{driving:this.driving,carView:this.carView,restockerSeconds:Math.ceil(this.restockerSeconds),dayReport:this.dayReport?{...this.dayReport}:null,cashEvent:this.cashEvent?{amount:this.cashEvent.amount,endsAt:this.cashEvent.endsAt,active:this.cashEvent.active}:null,parkingEvent:this.parkingEvent?{amount:this.parkingEvent.amount,endsAt:this.parkingEvent.endsAt,active:this.parkingEvent.active}:null,security:{cctvOn:this.cctvOn,guardSeconds:Math.ceil(this.guardSeconds),inventoryLoss:this.inventoryLoss,thiefActive:!!this.thief},parking:{level:this.parkingLevel,spaces:this.parkingSpaces(),parked:this.parkedCars.filter(car=>car.state!=='out').length,upgradeCost:PARKING_UPGRADE_COST[this.parkingLevel]??0},orders:this.vanOrders.map(order=>({id:order.id,supplier:order.supplier,cartons:order.cartons,eta:Math.ceil(order.eta)})),day:this.day,isNight:isNightAt(this.dayElapsed),clock:clockAt(this.dayElapsed),electricityDebt:this.electricityDebt,waste:this.wasteMeshes.length,shopOpen:this.shopOpen,fridgeNearby:!!fridge,fridgeOpen:!!fridge&&this.fridgeDoorOpen(fridge),cash:this.cash,revenue:this.revenue,served:this.served,customers:this.shoppers.length,staff:this.staff,cashierSeconds:Math.ceil(this.cashierSeconds),cleanerSeconds:Math.ceil(this.cleanerSeconds),entranceDoorOpen:this.entranceDoorOpen>.8,level:this.level,camera:this.cameraMode,stock:products.map(p=>({...p,tier:this.priceTiers.get(p.id)??'maintain'})),shortage:this.shortageProductId?{id:this.shortageProductId,name:products.find(p=>p.id===this.shortageProductId)?.name??this.shortageProductId}:null,order:customer?this.remainingItems(customer).map(id=>products.find(x=>x.id===id)?.name??id).join(', '):'',checkout:customer&&customer.checkoutStage?{method:customer.paymentMethod??'card',stage:customer.checkoutStage,total:customer.paymentTotal??0,scannedTotal:this.scannedTotal(customer),paid:customer.amountPaid??0,cashTendered:customer.cashTendered??0,changeDue:Math.max(0,Math.round((customer.amountPaid??0)-(customer.paymentTotal??0))),changeGiven:customer.changeGiven??0,cardEntry:customer.cardEntry??'',itemsScanned:customer.scanned,itemsTotal:customer.items.length,lastItem:(()=>{const r=this.registerState.get(customer.lane);return r&&r.lastName?{name:r.lastName,price:r.lastPrice}:null})(),remaining:Math.max(0,customer.items.length-customer.scanned),paymentApproved:!!customer.paymentApproved,paymentError:customer.paymentError??'',satisfaction:Math.round(customer.satisfaction??100),changeNotes:[...(customer.changeNotes??[])]}:null,cashierView:this.cashierView,firstFloorUnlocked:this.firstFloorUnlocked,upstairs:this.upstairs,lastApproval:this.lastApproval?{method:this.lastApproval.method,total:this.lastApproval.total,approved:this.lastApproval.approved}:null,prompt:this.interactionPrompt(),computerOpen:this.computerOpen,deliveries:this.deliveries.map(d=>({id:d.id,qty:d.qty})),dropped:this.droppedPackages.map(d=>({id:d.id,qty:d.qty})),carrying:this.carrying?{id:this.carrying.id,qty:this.carrying.qty}:null,carryingCartonOpen:!!this.carrying?.mesh.userData.cartonOpened,cartonBinNearby:!!this.carrying&&this.carrying.qty===0&&Math.hypot(this.player.x+3.2,this.player.z-18.2)<2.2,carryingFixture:this.carryingFixture??(this.carryingDecoration?'decoration':null),inHouse:this.inHouse,needs:{...this.needs},fixtures:fixtureCatalog.map(f=>({id:f.id,name:f.name,cost:f.cost,placed:this.fixtures.filter(x=>x.id===f.id).length})),decorations:decorCatalog.map(d=>({id:d.id,name:d.name,cost:d.cost,placed:this.placedDecor.filter(x=>x.id===d.id).length}))}}
 private spawnThief():void{
  const fixture=this.fixtures.filter(f=>!f.upper).sort((a,b)=>b.displayedProducts.length-a.displayedProducts.length)[0];
    if(!fixture){
    this.thiefCooldown=120+Math.random()*90;
    return
  }
  const root=new THREE.Group(),hoodie=mat('#343c48',.88),skin=mat('#956b50'),pants=mat('#252d35'),cap=mat('#20282f');
  const body=new THREE.Mesh(new THREE.CapsuleGeometry(.27,.43,4,10),hoodie);body.position.y=1.02;root.add(body);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.22,12,10),skin);head.position.y=1.56;root.add(head);
  const hat=new THREE.Mesh(new THREE.SphereGeometry(.235,12,8),cap);hat.scale.y=.35;hat.position.set(0,1.75,-.015);root.add(hat);
  for(const side of [-1,1]){const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.085,.35,3,7),pants);leg.position.set(side*.13,.43,0);root.add(leg)}
  const bag=new THREE.Mesh(new THREE.BoxGeometry(.34,.38,.16),mat('#6a5945'));bag.position.set(0,1.0,-.3);root.add(bag);
  root.traverse(o=>{if((o as THREE.Mesh).isMesh){(o as THREE.Mesh).castShadow=true;(o as THREE.Mesh).receiveShadow=true}});
  root.position.set((Math.random()-.5)*.8,0,15.1);this.scene.add(root);
  const start=root.position.clone(),target=this.getFixtureApproachPoint(fixture,start)??new THREE.Vector3(fixture.x,0,fixture.z+1.5);
  this.thief={root,target,path:this.findShopperPath(start,target),pathIndex:0,elapsed:0,repath:0,targetFixture:fixture,stolen:[],exiting:false};
  this.toast(this.cctvOn?'CCTV monitoring: a suspicious shopper entered. The cameras are watching them.':'SECURITY ALERT! A suspicious shopper entered. Find them and press USE nearby, or rent a guard.');
}
private updateThief(dt:number):void{
  if(!this.thief){this.thiefCooldown-=dt;if(this.thiefCooldown<=0)this.spawnThief();return}
  const thief=this.thief;thief.elapsed+=dt;
  if(thief.elapsed>=1&&!thief.exiting&&this.cctvOn&&Math.random()<SECURITY.cctvCatchChance){thief.exiting=true;thief.target.set(0,0,15.25);thief.path=this.findShopperPath(thief.root.position,thief.target);thief.pathIndex=0;this.toast('CCTV monitoring spotted the suspicious shopper. They left without stealing.');}else if(thief.elapsed>=1&&!thief.exiting){
    const fixture=thief.targetFixture,display=fixture.displayedProducts.pop();
    if(display){
      fixture.mesh.remove(display.mesh);fixture.displayCount=fixture.displayedProducts.length;
      const product=products.find(item=>item.id===display.id);if(product)product.qty=Math.max(0,product.qty-1);
      display.mesh.scale.setScalar(.46);display.mesh.position.set(0,1.08,.2);thief.root.add(display.mesh);
      thief.stolen.push({id:display.id,fixture,mesh:display.mesh});
      this.toast('SECURITY ALERT: A product was stolen! Stop the shoplifter before they leave.');
    }
    thief.exiting=true;thief.target.set(0,0,15.25);thief.path=this.findShopperPath(thief.root.position,thief.target);thief.pathIndex=0;
  }
  thief.repath-=dt;
  if(thief.repath<=0){
    const waypoint=thief.path[thief.pathIndex]??thief.target;
    if(thief.root.position.distanceTo(waypoint)<.32&&thief.pathIndex<thief.path.length-1)thief.pathIndex++;
    const next=thief.path[thief.pathIndex]??thief.target,delta=new THREE.Vector3(next.x-thief.root.position.x,0,next.z-thief.root.position.z);
    if(delta.length()>.08){
      delta.normalize().multiplyScalar(2.15*dt);const candidate=thief.root.position.clone().add(delta);
      const crowdBlocked=this.shoppers.some(shopper=>shopper.root.position.distanceTo(candidate)<.72);if(this.segmentClear(thief.root.position,candidate)&&!crowdBlocked){thief.root.position.copy(candidate);thief.root.rotation.y=Math.atan2(delta.x,delta.z)}
      else{thief.path=this.findShopperPath(thief.root.position,thief.target);thief.pathIndex=0;thief.repath=.35}
    }else thief.repath=.2;
  }
  if(thief.elapsed>=10){
    this.scene.remove(thief.root);
    for(const item of thief.stolen){item.mesh.parent?.remove(item.mesh);item.mesh.traverse(o=>{if((o as THREE.Mesh).isMesh){const mesh=o as THREE.Mesh;mesh.geometry.dispose();for(const material of(Array.isArray(mesh.material)?mesh.material:[mesh.material]))material.dispose()}})}
    this.thief=undefined;this.thiefCooldown=100+Math.random()*90;this.inventoryLoss+=thief.stolen.length;this.toast(thief.stolen.length?`The suspicious shopper escaped with ${thief.stolen.length} item(s). Inventory loss is now ${this.inventoryLoss}. Use CCTV and rent a security guard.`:'The suspicious shopper left with nothing. Inventory is safe.');this.persistGameState();
  }
}
private stopThief(message='Security stopped the shoplifter. Recovered products were returned to the shelves.'):void{
  const thief=this.thief;if(!thief)return;
  for(const item of thief.stolen){
    const product=products.find(candidate=>candidate.id===item.id);if(product)product.qty=Math.min(product.max,product.qty+1);
    if(this.fixtures.includes(item.fixture)&&item.fixture.displayCount<this.fixtureDisplayCapacity(item.fixture.id)){
      item.mesh.parent?.remove(item.mesh);item.mesh.scale.setScalar(1);this.positionShelfProduct(item.mesh,item.fixture,item.fixture.displayedProducts.length);
      item.fixture.mesh.add(item.mesh);item.fixture.displayedProducts.push({id:item.id,mesh:item.mesh});item.fixture.displayCount=item.fixture.displayedProducts.length;
    }else item.mesh.parent?.remove(item.mesh);
  }
    this.scene.remove(thief.root);this.thief=undefined;this.thiefCooldown=100+Math.random()*90;

  this.toast(message);this.persistGameState();this.publish();
}
private advanceDay():void{const reportDay=this.day;this.day++;const bill=10+this.electricityDebt;this.dayCosts+=bill;if(this.cash>=bill){this.cash-=bill;this.electricityDebt=0;this.toast(`Day ${this.day}: electricity bill ₹${bill} paid.`)}else{this.electricityDebt=bill+10;this.toast(`Day ${this.day}: electricity bill unpaid. ₹${this.electricityDebt} carried forward, including ₹10 late fee.`)}this.dayReport={day:reportDay,sales:this.daySales,costs:this.dayCosts,profit:this.daySales-this.dayCosts,lostShoppers:this.dayLostShoppers};this.daySales=0;this.dayCosts=0;this.dayLostShoppers=0;this.persistGameState();this.publish()}
 private generateCustomerWaste(originX:number):void{const count=Math.min(2,1+Math.floor(this.wasteGeneration/8));this.wasteGeneration++;for(let n=0;n<count&&this.wasteMeshes.length<45;n++){const x=clamp(originX+(Math.random()-.5)*8,-11,11),z=-7+Math.random()*15;if(this.shopperSpotBlocked(x,z))continue;const litter=new THREE.Group();if(Math.random()<.24){const puddle=new THREE.Mesh(new THREE.CircleGeometry(.18+Math.random()*.16,20),new THREE.MeshStandardMaterial({color:'#8ca6a2',roughness:.12,metalness:.12,transparent:true,opacity:.72}));puddle.rotation.x=-Math.PI/2;puddle.position.y=.012;litter.add(puddle);for(let i=0;i<2;i++){const glint=new THREE.Mesh(new THREE.CircleGeometry(.035,10),new THREE.MeshBasicMaterial({color:'#d9eeee',transparent:true,opacity:.45}));glint.rotation.x=-Math.PI/2;glint.position.set((Math.random()-.5)*.24,.018,(Math.random()-.5)*.18);litter.add(glint)}}else{const wrapper=new THREE.Mesh(new THREE.BoxGeometry(.16,.025,.11),new THREE.MeshStandardMaterial({color:['#e4b74e','#d95a45','#e8e2d0','#4c8c75'][Math.floor(Math.random()*4)],roughness:.86}));wrapper.position.y=.035;wrapper.rotation.set((Math.random()-.5)*.35,Math.random()*Math.PI,(Math.random()-.5)*.3);wrapper.castShadow=true;litter.add(wrapper);const fold=new THREE.Mesh(new THREE.BoxGeometry(.055,.032,.12),mat('#f3e7c9',.9));fold.position.set(.025,.025,0);fold.rotation.y=.4;litter.add(fold)}litter.position.set(x,0,z);litter.userData.waste=true;this.scene.add(litter);this.wasteMeshes.push(litter)}this.publish()}
 private cleanNearbyWaste():boolean{let nearest=-1,distance=2.1;for(let i=0;i<this.wasteMeshes.length;i++){const p=this.wasteMeshes[i].position,d=Math.hypot(this.player.x-p.x,this.player.z-p.z);if(d<distance){distance=d;nearest=i}}if(nearest<0)return false;const [waste]=this.wasteMeshes.splice(nearest,1);this.scene.remove(waste);waste.traverse(o=>{if((o as THREE.Mesh).isMesh){const mesh=o as THREE.Mesh;mesh.geometry.dispose();for(const material of(Array.isArray(mesh.material)?mesh.material:[mesh.material]))material.dispose()}});this.toast(`Cleaned litter with the staff broom. ${this.wasteMeshes.length} mess(es) remain.`);this.publish();return true}
 private publish():void{const s=this.snapshot(),key=JSON.stringify(s);if(key!==this.snapshotCache){this.snapshotCache=key;this.onUpdate(s)}}
 private makeSkyDome():void{
  const uniforms={top:{value:new THREE.Color('#6fb2ea')},horizon:{value:new THREE.Color('#e6efe9')},sun:{value:new THREE.Color('#fff2c8')},night:{value:0},time:{value:0}}
  const material=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms,
   vertexShader:/* glsl */`varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
   fragmentShader:/* glsl */`uniform vec3 top; uniform vec3 horizon; uniform vec3 sun; uniform float night; uniform float time; varying vec3 vDir;
    float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    float valueNoise(vec2 p){
      vec2 i=floor(p), f=fract(p);
      f=f*f*(3.0-2.0*f);
      float a=hash(i), b=hash(i+vec2(1.0,0.0)), c=hash(i+vec2(0.0,1.0)), d=hash(i+vec2(1.0,1.0));
      return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
    }
    float fbm(vec2 p){
      float v=0.0, a=0.5;
      for(int i=0;i<4;i++){ v+=a*valueNoise(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; }
      return v;
    }
    // Raymarched cloud layer: march a short ray through a slab high above the market.
    float cloudMarch(vec3 rd){
      if(rd.y<=0.03) return 0.0;
      const int STEPS=5;
      float t0=22.0/rd.y, t1=52.0/rd.y;
      float dt=(t1-t0)/float(STEPS);
      float acc=0.0;
      for(int i=0;i<STEPS;i++){
        float dist=t0+dt*(float(i)+0.5);
        vec3 p=rd*dist;
        vec2 uv=p.xz*0.034+vec2(time*0.012,time*0.005);
        float density=fbm(uv+vec2(0.0,dist*0.004));
        float detail=fbm(uv*3.4-vec2(time*0.03,0.0));
        density=smoothstep(0.45,0.62,density+detail*0.34)*(0.45+detail*1.15);
        density*=smoothstep(20.0,30.0,p.y)*(1.0-smoothstep(44.0,54.0,p.y));
        acc+=density*dt;
      }
      return clamp(acc*0.045,0.0,1.0);
    }
    void main(){
      vec3 dir=normalize(vDir); float h=clamp(dir.y,-1.0,1.0);
      vec3 col=mix(horizon,top,pow(max(h,0.0),0.55)); col=mix(col,horizon*0.94,smoothstep(0.0,-0.35,h));
      vec3 sunDir=normalize(vec3(-0.38,0.62,0.3));
      float s=max(dot(dir,sunDir),0.0); col+=sun*(pow(s,750.0)*2.4+pow(s,16.0)*0.3);
      vec2 cell=floor(dir.xz/(abs(dir.y)+0.3)*110.0); col+=vec3(0.85,0.92,1.0)*smoothstep(0.9965,1.0,hash(cell))*night*smoothstep(0.06,0.45,h);
      if(dir.y>0.03){
        float cloud=cloudMarch(dir);
        float silver=pow(s,5.0);
        vec3 cloudDay=mix(vec3(0.56,0.63,0.74),vec3(1.0,0.98,0.94),silver*0.85+0.22);
        vec3 cloudCol=mix(cloudDay,vec3(0.07,0.09,0.15),night);
        col=mix(col,cloudCol,clamp(cloud*1.35,0.0,1.0));
      }
      gl_FragColor=vec4(col,1.0);
      #include <colorspace_fragment>
    }`})
  const dome=new THREE.Mesh(new THREE.SphereGeometry(85,24,14),material);dome.name='sky-dome';dome.frustumCulled=false;dome.renderOrder=-10;this.skyDome=dome;this.skyUniforms=uniforms;this.scene.add(dome)
 }
 private updateSkyDome(f:number):void{
  if(!this.skyUniforms)return
  this.skyUniforms.top.value.copy(this.skyTopDay).lerp(this.skyTopNight,f);this.skyUniforms.horizon.value.copy(this.skyColor);this.skyUniforms.sun.value.copy(this.skySunDay).lerp(this.skySunNight,f*.75);this.skyUniforms.night.value=f
 }
 private makeStore():void{const floor=new THREE.Mesh(new THREE.PlaneGeometry(34,32),mat('#b6b2a6',.48));floor.rotation.x=-Math.PI/2;floor.position.set(0,-.03,0);floor.receiveShadow=true;this.scene.add(floor);const tileGeometry=new THREE.BoxGeometry(1.96,.025,1.96),ceramicMap=ceramicTileTexture(),ceramicA=new THREE.MeshStandardMaterial({map:ceramicMap,color:'#d6d1c4',roughness:.38,metalness:.02}),ceramicB=new THREE.MeshStandardMaterial({map:ceramicMap,color:'#c1bbad',roughness:.4,metalness:.02}),tileBatches=[new THREE.InstancedMesh(tileGeometry,ceramicA,136),new THREE.InstancedMesh(tileGeometry,ceramicB,136)],tileCounts=[0,0],tileTransform=new THREE.Object3D();for(let ix=0,x=-16;x<=16;x+=2,ix++)for(let iz=0,z=-15;z<=15;z+=2,iz++){const batch=(ix+iz)%2;tileTransform.position.set(x,-.015,z);tileTransform.updateMatrix();tileBatches[batch].setMatrixAt(tileCounts[batch]++,tileTransform.matrix)}for(const tiles of tileBatches){tiles.receiveShadow=true;tiles.instanceMatrix.needsUpdate=true;this.scene.add(tiles)}
  const wallMap=marketWallTexture(),wallMat=new THREE.MeshStandardMaterial({map:wallMap,color:'#e4ded1',roughness:.82});const back=new THREE.Mesh(new THREE.BoxGeometry(32,7,.35),wallMat);back.position.set(0,3.5,-15.5);this.scene.add(back);for(const x of [-15.8,15.8]){const side=new THREE.Mesh(new THREE.BoxGeometry(.35,7,31),wallMat);side.position.set(x,3.5,0);this.scene.add(side)}
  const roof=box(32,.35,31,'#f7f5ee');roof.position.set(0,7,-.1);this.scene.add(roof);for(let x=-12;x<=12;x+=6)for(let z=-11;z<=9;z+=6){const panel=box(3.8,.08,1.25,'#e8e6dc');panel.position.set(x,6.78,z);this.scene.add(panel)} this.makeCeilingLights(); this.makeSwitchboard(); this.makeHouse()
  this.sign('NAMASTE MARKET','Fresh • Local • Everyday',0,5,-14.95,7.8,'#0d6255');this.sign('FRESH PRODUCE','Farm fresh today',-10.5,3.2,-4.5,2.6,'#347744');this.sign('BAKERY','Baked this morning',-10,3.2,5.4,2.4,'#9a5b30');this.sign('CHILLED & DAIRY','Keep it cool',0,3.2,-13.9,2.6,'#277e9a');this.sign('DRINKS','Thanda refreshment',10,3.2,-5,2.4,'#ca6a25');
  this.addPlacedFixture('shelf',0,-2.3,0);for(const p of products)if(p.qty>0&&this.fixtureAccepts(this.fixtures[0],p))this.addShelfProducts(p,p.qty,this.fixtures[0])
  // Two checkouts and small card terminals.
  for(const x of [-3.4,3.4]){const counter=new THREE.Mesh(new THREE.BoxGeometry(3.8,1.1,1.15),new THREE.MeshStandardMaterial({map:woodColorTexture(),bumpMap:woodBumpTexture(),bumpScale:.012,color:'#d9ad7e',roughness:.46}));counter.position.set(x,.57,7.3);counter.castShadow=true;counter.receiveShadow=true;this.scene.add(counter);const belt=box(2.9,.08,.75,'#343a3c');belt.position.set(x,1.17,7.15);this.scene.add(belt);const scannerBase=box(.48,.08,.34,'#263438');scannerBase.position.set(x-.72,1.25,6.73);this.scene.add(scannerBase);const scannerTop=box(.38,.05,.26,'#d93c3c');scannerTop.position.set(x-.72,1.32,6.73);this.scene.add(scannerTop);const beam=box(.045,.38,.045,'#ff4d4d');beam.position.set(x-.72,1.48,6.73);const beamMaterial=beam.material as THREE.MeshStandardMaterial;beamMaterial.emissive.set('#ff2424');beamMaterial.emissiveIntensity=.15;beam.visible=false;this.scene.add(beam);this.scannerBeams.set(x,beam);const screen=box(.34,.32,.08,'#243948');screen.position.set(x+1.3,1.28,7.3);this.scene.add(screen);const drawer=new THREE.Group(),drawerBase=box(.62,.12,.50,'#263438'),tray=box(.56,.035,.42,'#43514c');drawer.add(drawerBase,tray);drawer.position.set(x+.60,1.27,6.55);this.scene.add(drawer);this.cashDrawers.set(x,drawer);const terminal=new THREE.Group(),terminalBase=box(.43,.075,.33,'#263438'),terminalScreen=box(.32,.16,.025,'#102c2a');terminalScreen.position.set(0,.13,-.06);const terminalPad=box(.30,.025,.18,'#62736d');terminalPad.position.set(0,.06,.06);terminal.add(terminalBase,terminalScreen,terminalPad);terminal.position.set(x+1.10,1.24,6.88);this.scene.add(terminal);this.posTerminals.set(x,terminal);this.obstacles.push({x,z:7.3,w:3.8,d:1.15})}
  this.makeCheckoutExtras();this.makeStoreStairs()
  const apron=new THREE.Mesh(new THREE.PlaneGeometry(28,12),mat('#b8b9ae',.62));apron.rotation.x=-Math.PI/2;apron.position.set(0,-.02,20.7);apron.receiveShadow=true;this.scene.add(apron);for(let x=-12;x<=12;x+=2){const seam=new THREE.Mesh(new THREE.BoxGeometry(.025,.012,11.2),mat('#a4a69b',.84));seam.position.set(x,.005,20.8);this.scene.add(seam)}const curb=box(28,.18,.35,'#8b9189');curb.position.set(0,.08,26.5);this.scene.add(curb);
  // Continuous paved far sidewalk supports the relocated house and shops beyond the road (z=38.5).
  const farSidewalk=new THREE.Mesh(new THREE.PlaneGeometry(32,15),mat('#b8b9ae',.62));farSidewalk.rotation.x=-Math.PI/2;farSidewalk.position.set(0,-.01,46);farSidewalk.receiveShadow=true;this.scene.add(farSidewalk)
  this.makeRoadLights()
  // Expanded city road, houses, traffic and pedestrians around the market frontage.
  this.city=new CityLife(this.scene,this.roadLampGlass); this.city.setNight(this.nightFactor)
  this.town=new Town(this.scene)
  this.sign('TOWN','Houses, shops, roads and parks this way',92,3.6,32.5,5.2,'#0d6255')
  this.sign('TOWN','Houses, shops, roads and parks this way',-92,3.6,32.5,5.2,'#0d6255',Math.PI)
  this.sign('TOWN','Welcome to the town • houses • shops • parks',0,4.2,32.5,9.5,'#0d6255')
  // Framed glass entrance with two automatic sliding leaves.
  const glassMaterial=new THREE.MeshPhysicalMaterial({color:'#b9e0e2',transparent:true,opacity:.34,roughness:.12,metalness:.08,clearcoat:.8,depthWrite:false});for(const x of [-3.05,3.05]){const pane=new THREE.Mesh(new THREE.BoxGeometry(2.05,3.05,.08),glassMaterial.clone());pane.position.set(x,1.58,14.55);this.scene.add(pane)}for(const x of [-5.6,5.6]){const sidePane=new THREE.Mesh(new THREE.BoxGeometry(1.35,2.6,.08),glassMaterial.clone());sidePane.position.set(x,1.35,14.55);this.scene.add(sidePane)}
  const frame=box(6.4,.16,.22,'#425a56');frame.position.set(0,3.12,14.48);this.scene.add(frame);const track=box(4.55,.08,.32,'#5b706b');track.position.set(0,2.98,14.48);this.scene.add(track);const threshold=box(4.35,.045,.48,'#a6b3aa');threshold.position.set(0,.025,14.48);this.scene.add(threshold)
  for(const side of [-1,1]){const leaf=new THREE.Group(),glass=new THREE.Mesh(new THREE.BoxGeometry(2.02,2.84,.055),glassMaterial.clone());glass.position.y=1.43;leaf.add(glass);for(const x of [-.98,.98]){const stile=box(.055,2.92,.09,'#526a64');stile.position.set(x,1.44,0);leaf.add(stile)}for(const y of [.035,2.86]){const rail=box(2.0,.055,.09,'#526a64');rail.position.y=y;leaf.add(rail)}const handle=box(.045,.52,.09,'#d9be80');handle.position.set(side<0? .72:-.72,1.35,.08);leaf.add(handle);leaf.position.set(side*1.02,0,14.45);this.entranceDoors.push(leaf);this.scene.add(leaf)}
  this.sign('WELCOME • SWAGAT','Automatic sliding doors',0,3.78,14.48,4,'#14705d')
  const office=box(4.8,3.5,.25,'#b99c78');office.position.set(-12.5,1.75,-12.7);this.scene.add(office);this.sign('MANAGER','Store office',-12.5,3.3,-12.5,2.8,'#75583b');this.obstacles.push({x:-12.5,z:-12.7,w:4.8,d:2})
  // Ceiling beams, cameras, wall clock and promotional bunting.
  for(let x=-14;x<=14;x+=7){const beam=box(.12,.25,30,'#c7c5ba');beam.position.set(x,6.55,-.2);this.scene.add(beam)}
  for(const [x,z] of [[-14,-12],[14,-12],[-14,10],[14,10]] as number[][]){const cam=box(.32,.2,.26,'#29373a');cam.position.set(x,5.8,z);this.scene.add(cam)}
  const clock=new THREE.Mesh(new THREE.CircleGeometry(.42,24),mat('#faf6e9'));clock.position.set(13,4.5,-15.25);this.scene.add(clock);this.sign('SPECIAL OFFERS','Weekend value • Save more',5,4.5,-14.9,4.5,'#b63732')
  // Staff cleaning station: a metal pedal bin and a clearly visible broom beside the staff-only office wall.
  const bin=new THREE.Group(),binBody=new THREE.Mesh(new THREE.CylinderGeometry(.28,.24,.62,18),new THREE.MeshStandardMaterial({color:'#3c6c67',metalness:.38,roughness:.42}));binBody.position.y=.32;bin.add(binBody);const binRim=new THREE.Mesh(new THREE.TorusGeometry(.27,.035,8,20),new THREE.MeshStandardMaterial({color:'#c6d0ca',metalness:.72,roughness:.28}));binRim.rotation.x=Math.PI/2;binRim.position.y=.63;bin.add(binRim);const binLid=new THREE.Mesh(new THREE.CylinderGeometry(.29,.29,.055,18),mat('#253d3b',.42));binLid.position.y=.66;bin.add(binLid);bin.position.set(-8.8,0,-11.35);bin.traverse(o=>{if((o as THREE.Mesh).isMesh){(o as THREE.Mesh).castShadow=true;(o as THREE.Mesh).receiveShadow=true}});this.scene.add(bin)
  const recycle=new THREE.Group(),green=new THREE.MeshStandardMaterial({color:'#218456',roughness:.52}),darkGreen=new THREE.MeshStandardMaterial({color:'#124c3d',roughness:.68}),recycleBody=new THREE.Mesh(new THREE.BoxGeometry(.88,.88,.68),green);recycleBody.position.y=.46;recycleBody.castShadow=true;recycle.add(recycleBody);const opening=new THREE.Mesh(new THREE.BoxGeometry(.57,.045,.43),darkGreen);opening.position.set(0,.92,0);recycle.add(opening);const lip=new THREE.Mesh(new THREE.BoxGeometry(.98,.09,.78),mat('#d6e5d9',.38));lip.position.y=.96;recycle.add(lip);const recycleSign=new THREE.Mesh(new THREE.BoxGeometry(.53,.24,.025),mat('#f3f6ed',.72));recycleSign.position.set(0,.59,.356);recycle.add(recycleSign);recycle.position.set(-3.2,0,18.2);recycle.traverse(o=>{if((o as THREE.Mesh).isMesh){(o as THREE.Mesh).castShadow=true;(o as THREE.Mesh).receiveShadow=true}});this.scene.add(recycle);this.cartonReturnBin=recycle;const zone=new THREE.Group(),zoneFill=new THREE.Mesh(new THREE.CircleGeometry(1.2,36),new THREE.MeshBasicMaterial({color:'#42d88a',transparent:true,opacity:.16,depthWrite:false}));zoneFill.rotation.x=-Math.PI/2;zoneFill.position.y=.018;zone.add(zoneFill);const zoneRing=new THREE.Mesh(new THREE.TorusGeometry(1.2,.035,8,48),new THREE.MeshBasicMaterial({color:'#43e18c',transparent:true,opacity:.95}));zoneRing.rotation.x=Math.PI/2;zoneRing.position.y=.026;zone.add(zoneRing);zone.position.set(-3.2,0,18.2);zone.visible=false;this.scene.add(zone);this.cartonReturnZone=zone;this.sign('CARTON RETURN','RECYCLE EMPTY BOXES',-3.2,2.1,18.0,3.8,'#147b4c');
  const broom=new THREE.Group(),handle=new THREE.Mesh(new THREE.CylinderGeometry(.025,.032,1.42,10),new THREE.MeshStandardMaterial({color:'#a97842',roughness:.62}));handle.position.y=.72;handle.rotation.z=-.13;broom.add(handle);const ferrule=new THREE.Mesh(new THREE.CylinderGeometry(.055,.045,.12,10),mat('#6a7771'));ferrule.position.set(.09,.08,0);broom.add(ferrule);const bristles=new THREE.Mesh(new THREE.ConeGeometry(.16,.27,12),new THREE.MeshStandardMaterial({color:'#d5b66e',roughness:.95}));bristles.position.set(.09,-.08,0);bristles.rotation.z=-Math.PI/2;broom.add(bristles);broom.position.set(-9.45,0,-11.25);broom.rotation.z=-.16;broom.traverse(o=>{if((o as THREE.Mesh).isMesh)(o as THREE.Mesh).castShadow=true});this.scene.add(broom)
 }
 private makeHouse():void{
  const g=this.houseGroup; g.name='player-house'; g.visible=false; this.scene.add(g)
  const wallMat=new THREE.MeshStandardMaterial({color:'#f1e5d2',roughness:.88,side:THREE.DoubleSide})
  const addWall=(w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material=wallMat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.receiveShadow=true;g.add(m);return m}
  const addBox=(w:number,h:number,d:number,color:string,x:number,y:number,z:number)=>{const m=box(w,h,d,color);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m}
  const floor=new THREE.Mesh(new THREE.BoxGeometry(12,.16,12),mat('#b58b5f',.72));floor.position.set(0,-.08,64);floor.receiveShadow=true;g.add(floor)
  const washFloor=new THREE.Mesh(new THREE.BoxGeometry(5.5,.03,5.5),mat('#dce9e8',.5));washFloor.position.set(2.9,.02,61.15);washFloor.receiveShadow=true;g.add(washFloor)
  addWall(.2,3.6,12,-6,1.8,64);addWall(.2,3.6,12,6,1.8,64);addWall(12,3.6,.2,0,1.8,58);addWall(12,3.6,.2,0,1.8,70)
  addWall(1.2,3.6,.18,-5.2,1.8,64);addWall(5.6,3.6,.18,0,1.8,64);addWall(1.2,3.6,.18,5.2,1.8,64);addWall(.18,3.6,5.5,0,1.8,61.25)
  addBox(12,.12,12,'#f7f2e8',0,3.56,64)
  const door=addBox(1.35,2.25,.1,'#3c7a70',0,1.13,69.86);door.castShadow=false
  addBox(.12,.1,1.5,'#c9a35a',-4.4,.62,59.6);addBox(2.0,.32,1.5,'#6f523b',-3.4,.24,59.6);addBox(1.9,.22,1.4,'#f5f1e6',-3.4,.55,59.6);addBox(.72,.16,.46,'#ffffff',-3.95,.72,59.06);addBox(1.25,.12,1.38,'#3d7d75',-2.95,.68,59.6)
  addBox(.62,.82,1.0,'#d8d2c6',5.34,.41,61.4);addBox(.74,.1,1.12,'#eef2f1',5.3,.86,61.4);addBox(.06,.28,.06,'#aeb6b4',5.62,1.04,61.4);addBox(1.5,.1,1.5,'#cfd9d8',4.75,.05,59.15);addBox(.08,2.1,.08,'#aeb6b4',5.55,1.15,58.55);addBox(.42,.08,.42,'#c9d2d0',5.05,2.16,58.85);addBox(.5,.45,.66,'#f5f2ea',1.1,.25,58.82);addBox(.56,.52,.2,'#e5e1d7',1.1,.72,58.45)
  for(const [x,z] of [[-3.2,66.4],[3.0,66.2]]){addBox(2.0,.06,1.0,'#c7a06c',x,.04,z);addBox(.5,.03,.5,'#f0e6d2',x,.08,z)}
  for(const [x,z] of [[-2.4,66.4],[2.2,62.5]]){const panel=box(1.3,.07,.55,'#fff5da');panel.position.set(x,3.47,z);(panel.material as THREE.MeshStandardMaterial).emissive.set('#fff0c8');(panel.material as THREE.MeshStandardMaterial).emissiveIntensity=.45;g.add(panel);const glowMat=new THREE.MeshBasicMaterial({map:glowTexture(),color:'#ffe7bf',transparent:true,opacity:.12,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});const halo=new THREE.Mesh(new THREE.PlaneGeometry(2.6,2.6),glowMat);halo.rotation.x=-Math.PI/2;halo.position.set(x,3.4,z);halo.name='house-glow';halo.renderOrder=2;g.add(halo)}
  this.houseObstacles.push({x:-3.4,z:59.6,w:2.0,d:1.5},{x:5.3,z:61.4,w:.64,d:1.12},{x:4.75,z:59.15,w:1.5,d:1.5},{x:1.1,z:58.85,w:.6,d:.7},{x:-5.2,z:64,w:1.2,d:.25},{x:0,z:64,w:5.6,d:.25},{x:5.2,z:64,w:1.2,d:.25},{x:0,z:61.25,w:.25,d:5.5})
  this.addPlacedFixture('fridge',HOUSE_SPOTS.fridge.x,HOUSE_SPOTS.fridge.z,Math.PI/2,undefined,0,[],true)
  this.addPlacedFixture('shelf',HOUSE_SPOTS.shelf.x,HOUSE_SPOTS.shelf.z,-Math.PI/2,undefined,0,[],true)
  this.sign('YOUR HOUSE','Press USE at the door to enter',HOUSE_DOOR.x,3.55,40.2,4.2,'#2f655b')
 }
 private enterHouse():void{this.inHouse=true;this.houseGroup.visible=true;this.player.set(0,0,68.7);this.yaw=0;this.avatarYaw=Math.PI;this.pitch=-.06;this.moveVelocity.set(0,0,0);this.cameraReady=false;this.updateDayNight(0,true);this.audio.play('pickup');this.toast('Welcome home. Stock the house fridge and shelf, then eat, drink, wash and sleep here.');this.publish()}
 private exitHouse():void{this.inHouse=false;this.houseGroup.visible=false;this.player.set(HOUSE_DOOR.x,0,40.1);this.yaw=Math.PI;this.avatarYaw=0;this.moveVelocity.set(0,0,0);this.cameraReady=false;this.updateDayNight(0,true);this.toast('You left your house.');this.publish()}
 private houseFixture(kind:'fridge'|'shelf'):PlacedFixture|undefined{return this.houseFixtures.find(f=>f.house&&f.id===kind)}
 private eatOrDrinkFromHouse(kind:'fridge'|'shelf'):void{
  const fixtures=(kind==='fridge'?[this.houseFixture('fridge')]:[this.houseFixture('shelf')]).filter((f):f is PlacedFixture=>!!f)
  const items=fixtures.flatMap(f=>f.displayedProducts.map(d=>({fixture:f,id:d.id,product:products.find(p=>p.id===d.id)!})).filter(e=>!!e.product))
  if(!items.length){this.toast(kind==='fridge'?'The house fridge is empty. Carry a carton here and press SCAN / USE to stock it.':'The house shelf is empty. Carry a carton here and press SCAN / USE to stock it.');return}
  const isDrink=(id:string)=>{const c=products.find(p=>p.id===id)?.category;return c==='Drinks'||c==='Chilled'}
  const wantDrink=this.needs.thirst<=this.needs.hunger
  const pick=items.find(e=>wantDrink?isDrink(e.id):!isDrink(e.id))??items[0]
  this.consumeHouseItem(pick.fixture,pick.id)
  const product=products.find(p=>p.id===pick.id)!
  if(isDrink(product.id)){this.needs.thirst=Math.min(100,this.needs.thirst+(product.category==='Drinks'?42:30));this.toast(`You drank ${product.name}. Thirst restored.`)}
  else{this.needs.hunger=Math.min(100,this.needs.hunger+40);this.needs.energy=Math.min(100,this.needs.energy+8);this.toast(`You ate ${product.name}. Hunger restored.`)}
  this.audio.play('pickup');this.updateNeeds(0);this.publish()
 }
 private consumeHouseItem(fixture:PlacedFixture,id:string):void{
  const index=fixture.displayedProducts.findIndex(d=>d.id===id);if(index<0)return
  const [display]=fixture.displayedProducts.splice(index,1);display.mesh.parent?.remove(display.mesh);this.disposeProductMesh(display.mesh);this.reflowFixtureProducts(fixture)
  const product=products.find(p=>p.id===id);if(product)product.qty=Math.max(0,product.qty-1)
 }
 private washInHouse():void{this.needs.hygiene=Math.min(100,this.needs.hygiene+70);this.audio.play('pickup');this.toast('You washed at the washbasin. Hygiene restored.');this.updateNeeds(0);this.publish()}
 private sleepInHouse():void{
  const night=this.isNightPhase()
  if(night){this.dayElapsed=0;this.advanceDay();this.needs.energy=100;this.needs.hunger=Math.max(0,this.needs.hunger-8);this.needs.hygiene=Math.max(0,this.needs.hygiene-5);this.updateDayNight(0,true);this.lastNightPhase=this.isNightPhase();this.audio.play('win');this.toast(`You slept through the night. Good morning, day ${this.day}.`)}
  else{this.dayElapsed=Math.min(this.dayLength-1,this.dayElapsed+120);this.needs.energy=Math.min(100,this.needs.energy+30);this.audio.play('pickup');this.toast('You rested on the bed. Energy restored. Sleep at night to skip to morning.')}
  this.updateNeeds(0);this.updateDayNight(0,true);this.publish()
 }
 private updateNeeds(dt:number):void{
  if(dt>0){
   const night=this.isNightPhase();this.needs.hunger=Math.max(0,this.needs.hunger-NEED_RATES.hunger*dt*(this.needs.energy<15?1.4:1));this.needs.thirst=Math.max(0,this.needs.thirst-NEED_RATES.thirst*dt);this.needs.energy=Math.max(0,this.needs.energy-NEED_RATES.energy*dt*(night?1.25:1)*(this.needs.hunger<10?1.6:1));this.needs.hygiene=Math.max(0,this.needs.hygiene-NEED_RATES.hygiene*dt)
   // A bar that reaches zero costs 40% of current cash and is refilled to full.
   for(const key of NEED_KEYS){if(this.needs[key]>0)continue;const fee=Math.round(this.cash*NEED_PENALTY_RATE);this.cash=Math.max(0,this.cash-fee);this.dayCosts+=fee;this.needs[key]=100;this.needWarned[key]=false;this.audio.play('cash');this.toast(fee>0?`Your ${NEED_LABELS[key]} bar is empty. ₹${fee.toLocaleString('en-IN')} (40% of your cash) was deducted. The bar is full again.`:`Your ${NEED_LABELS[key]} bar is empty. You had no cash, so no money was taken. The bar is full again.`);this.persistGameState();this.publish()}
  }
  for(const key of NEED_KEYS){const value=this.needs[key];if(value<25&&!this.needWarned[key]){this.needWarned[key]=true;this.toast(NEED_WARNINGS[key])}else if(value>40)this.needWarned[key]=false}
 }
 private interactHouse():boolean{
  const p=this.player
  if(Math.hypot(p.x-HOUSE_SPOTS.exit.x,p.z-HOUSE_SPOTS.exit.z)<1.4){this.exitHouse();return true}
  if(this.carryingDecoration){this.placeDecoration();return true}
  if(this.carryingFixture){this.placeFixture();return true}
  if(this.carrying?.qty===0){this.toast('Carry the empty, open carton outside to the green recycling zone.');return true}
  if(this.carrying){this.placeCarriedProduct();return true}
  if(Math.hypot(p.x-HOUSE_SPOTS.bed.x,p.z-HOUSE_SPOTS.bed.z)<2.1){this.sleepInHouse();return true}
  if(Math.hypot(p.x-HOUSE_SPOTS.wash.x,p.z-HOUSE_SPOTS.wash.z)<1.9){this.washInHouse();return true}
  const fridge=this.houseFixture('fridge'),shelf=this.houseFixture('shelf')
  if(fridge&&Math.hypot(p.x-fridge.x,p.z-fridge.z)<2.2){this.eatOrDrinkFromHouse('fridge');return true}
  if(shelf&&Math.hypot(p.x-shelf.x,p.z-shelf.z)<2.2){this.eatOrDrinkFromHouse('shelf');return true}
  return false
 }
 private makeCeilingLights():void{
  const frameMat=new THREE.MeshStandardMaterial({color:'#cfd6d4',roughness:.4,metalness:.45});
  const diffuser=new THREE.MeshStandardMaterial({color:'#fff6df',emissive:'#fff1cf',emissiveIntensity:.26,roughness:.3});
  this.ceilingLampMaterial=diffuser;
  for(const x of [-8,8])for(const z of [-11,-3.5,4,11.5]){
   const fixture=new THREE.Group();fixture.position.set(x,6.56,z);
   const frame=new THREE.Mesh(new THREE.BoxGeometry(3.35,.12,1.35),frameMat);fixture.add(frame);
   const lens=new THREE.Mesh(new THREE.BoxGeometry(3.15,.06,1.15),diffuser);lens.position.y=-.075;fixture.add(lens);
   if(z===4){const light=new THREE.PointLight('#fff2d6',0,30,2);light.name='ceiling-light';light.position.set(0,-.5,0);fixture.add(light);this.ceilingLights.push(light)}
   this.scene.add(fixture);
  }
 }
 private makeSwitchboard():void{
  const x=15.56,y=1.62,z=13.55,board=new THREE.Group();board.position.set(x,y,z);board.rotation.y=-Math.PI/2;
  const plate=box(1.02,1.22,.09,'#c7cecc');board.add(plate);
  const cover=box(.88,1.08,.05,'#e9ecea');cover.position.z=.055;board.add(cover);
  const breaker=box(.32,.26,.07,'#d24a3c');breaker.position.set(-.24,.36,.09);board.add(breaker);
  const handle=box(.14,.12,.06,'#222b2d');handle.position.set(-.24,.40,.125);board.add(handle);
  const lampMat=new THREE.MeshStandardMaterial({color:'#ffe08a',emissive:'#ffc94d',emissiveIntensity:1.6,roughness:.3});this.switchboardLamp=lampMat;
  const lamp=new THREE.Mesh(new THREE.SphereGeometry(.045,14,10),lampMat);lamp.position.set(.26,.38,.1);board.add(lamp);
  for(const sw of [[-.24,.08],[-.24,-.2],[0,.08],[0,-.2],[.24,.08],[.24,-.2]]){
   const seat=box(.19,.23,.05,'#f4f6f3');seat.position.set(sw[0],sw[1],.09);board.add(seat);
   const rocker=box(.11,.14,.05,'#2e383a');rocker.position.set(sw[0],sw[1]+.015,.125);rocker.rotation.x=.18;board.add(rocker);
   const ledMat=new THREE.MeshStandardMaterial({color:'#7be0a1',emissive:'#43d17c',emissiveIntensity:1.1,roughness:.35});
   const led=new THREE.Mesh(new THREE.SphereGeometry(.016,8,6),ledMat);led.position.set(sw[0]+.07,sw[1]+.085,.12);board.add(led);
  }
  for(const px of [-.25,.25]){const pipe=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,4.2,10),mat('#aeb6b4',.4));pipe.position.set(px,2.71,-.02);board.add(pipe)}
  this.scene.add(board);
  this.sign('SWITCHBOARD','Market lights & power',15.42,.84,13.55,1.5,'#24443f',-Math.PI/2);
 }
 private makeRoadLights():void{
  const iron=new THREE.MeshStandardMaterial({color:'#253a35',metalness:.78,roughness:.3}),bronze=new THREE.MeshStandardMaterial({color:'#b88b4c',metalness:.68,roughness:.3}),glass=new THREE.MeshStandardMaterial({color:'#ffdc8a',emissive:'#ffc45e',emissiveIntensity:1.35,roughness:.24,transparent:true,opacity:.88}),halo=new THREE.MeshBasicMaterial({color:'#ffd783',transparent:true,opacity:.13,depthWrite:false}); this.roadLampGlass=glass; this.roadLampHalo=halo
  for(const side of [-1,1])for(const z of [17.4,21.4,25.8,39.0,47.2,50.0,52.8]){
   const post=new THREE.Group();post.position.set(side*13.15,0,z);post.userData.role='roadside-lamp'
   const add=(geometry:THREE.BufferGeometry,material:THREE.Material,x:number,y:number,depth:number)=>{const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,depth);mesh.castShadow=true;mesh.receiveShadow=true;post.add(mesh);return mesh}
   add(new THREE.CylinderGeometry(.28,.34,.18,16),iron,0,.09,0)
   add(new THREE.CylinderGeometry(.09,.13,.20,14),bronze,0,.27,0)
   add(new THREE.CylinderGeometry(.055,.075,3.48,12),iron,0,2.1,0)
   for(const y of [.43,3.72]){const ring=add(new THREE.TorusGeometry(y===.43?.105:.085,.025,8,20),bronze,0,y,0);ring.rotation.x=Math.PI/2}
   const armPath=new THREE.CatmullRomCurve3([new THREE.Vector3(0,3.76,0),new THREE.Vector3(-side*.12,4.08,0),new THREE.Vector3(-side*.46,4.16,0),new THREE.Vector3(-side*.94,4.08,0)])
   add(new THREE.TubeGeometry(armPath,12,.045,8,false),bronze,0,0,0)
   const lx=-side*.97,ly=3.98
   add(new THREE.CylinderGeometry(.035,.035,.2,8),bronze,lx,4.01,0)
   add(new THREE.BoxGeometry(.44,.46,.40),glass,lx,ly,0)
   for(const x of [-.23,.23])for(const depth of [-.21,.21])add(new THREE.BoxGeometry(.035,.55,.035),iron,lx+x,ly,depth)
   for(const y of [ly-.28,ly+.28])add(new THREE.BoxGeometry(.5,.045,.46),bronze,lx,y,0)
   const roof=add(new THREE.ConeGeometry(.36,.24,4),iron,lx,4.34,0);roof.rotation.y=Math.PI/4
   add(new THREE.SphereGeometry(.055,10,8),bronze,lx,4.48,0)
   add(new THREE.SphereGeometry(.38,14,10),halo,lx,ly,0)
   add(new THREE.SphereGeometry(.78,16,12),halo,lx,ly,0)
   // The legacy light marker stays for save and scene checks, but the warm pool below draws
   // the night glow at a fraction of the cost of a real point light.
   const lampLight=new THREE.PointLight('#ffd28a',0,26,2);lampLight.name='roadside-lamp-light';lampLight.visible=false;lampLight.position.set(lx,ly,0);post.add(lampLight)
   const poolMat=new THREE.MeshBasicMaterial({map:glowTexture(),color:'#ffd38a',transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});const pool=new THREE.Mesh(new THREE.PlaneGeometry(8,8),poolMat);pool.rotation.x=-Math.PI/2;pool.position.set(lx,.04,0);pool.renderOrder=2;post.add(pool);this.roadLampPools.push(poolMat)
   bakeStaticGroup(post,{plainStandard:true})
   this.scene.add(post);this.obstacles.push({x:post.position.x,z,w:.36,d:.36})
  }
 }
 private isNightPhase():boolean{return isNightAt(this.dayElapsed)}
 private updateDayNight(dt:number,force=false):void{
  const phase=this.isNightPhase(),target=phase?1:0
  if(force)this.nightFactor=target
  else{this.nightFactor+=(target-this.nightFactor)*(1-Math.exp(-2.2*dt));if(Math.abs(target-this.nightFactor)<.001)this.nightFactor=target}
  const lightTarget=this.ceilingLightsOn?1:0,lightActive=Math.abs(lightTarget-this.ceilingLightLevel)>.001
  if(force)this.ceilingLightLevel=lightTarget
  else{const rate=this.ceilingLightsOn?2.4:6;this.ceilingLightLevel+=(lightTarget-this.ceilingLightLevel)*(1-Math.exp(-rate*dt));if(Math.abs(lightTarget-this.ceilingLightLevel)<.001)this.ceilingLightLevel=lightTarget}
  const followX=this.player.x,followZ=this.player.z;this.sunLight.target.position.set(followX,0,followZ);this.sunLight.position.set(followX-10,18,followZ+7)
  const changedPhase=phase!==this.lastNightPhase,floorChanged=this.lastUpstairs!==this.upstairs
  if(!force&&!changedPhase&&!floorChanged&&Math.abs(this.nightFactor-this.lastNightApplied)<.002&&!lightActive)return
  this.lastNightPhase=phase;this.lastNightApplied=this.nightFactor;this.lastUpstairs=this.upstairs;const f=this.nightFactor
  this.city?.setNight(f)
  this.town?.setNight(f)
  this.skyColor.copy(this.daySky).lerp(this.nightSky,f);(this.scene.fog as THREE.Fog).color.copy(this.skyColor)
  this.updateSkyDome(f)
  this.hemiLight.color.copy(this.dayHemi).lerp(this.nightHemi,f);this.hemiLight.groundColor.copy(this.dayGround).lerp(this.nightGround,f);this.hemiLight.intensity=0.85-0.84*f+(this.inHouse||this.upstairs?.55:0)
  this.sunLight.color.copy(this.daySun).lerp(this.nightSun,f);this.sunLight.intensity=1.16-1.15*f
  for(const pool of this.roadLampPools)pool.opacity=f*f*.7+f*.1
  if(this.roadLampGlass)this.roadLampGlass.emissiveIntensity=.2+3.2*f
  if(this.roadLampHalo)this.roadLampHalo.opacity=.03+.5*f
  for(const mat of this.parkingLampMats)mat.emissiveIntensity=.25+3.0*f
  // Parking lamps also use painted light pools only, so the whole lot adds no real light cost.
  for(const pool of this.parkingPoolMats)pool.opacity=.02+f*.72
  const l=this.ceilingLightLevel
  // The two shop ceiling lights are the only real point lights left. Hide them in daytime so
  // shaders skip point-light maths completely while the sun is up.
  for(const light of this.ceilingLights){const intensity=(.04+2.3*f)*l;light.intensity=intensity;const on=f>.02&&this.ceilingLightsOn;if(light.visible!==on)light.visible=on}
  if(this.ceilingLampMaterial)this.ceilingLampMaterial.emissiveIntensity=(.04+.18*f)*l
  this.houseGroup.traverse(o=>{if(o.name==='house-glow'&&(o as THREE.Mesh).isMesh){const m=(o as THREE.Mesh).material as THREE.MeshBasicMaterial;m.opacity=.12+f*.5}})
  if(this.switchboardLamp)this.switchboardLamp.emissiveIntensity=.15+1.4*l
  for(const decor of this.placedDecor)this.applyDecorationNightLighting(decor.mesh)
  for(const fixture of [...this.fixtures,...this.houseFixtures])this.applyFixtureNightLighting(fixture.mesh)
  if(changedPhase&&!force)this.publish()
 }
 private applyDecorationNightLighting(mesh:THREE.Group):void{
  const f=this.nightFactor,glow=.3+2.2*f
  mesh.traverse(o=>{
   if((o as THREE.Mesh).isMesh){const m=o as THREE.Mesh;for(const mat of(Array.isArray(m.material)?m.material:[m.material])){const sm=mat as THREE.MeshStandardMaterial;const base=sm.userData?.baseEmissive;if(typeof base==='number')sm.emissiveIntensity=base*glow}}
   if((o as THREE.Sprite).isSprite)(o as THREE.Sprite).material.opacity=.06+f*.55
  })
 }
 private applyFixtureNightLighting(mesh:THREE.Group):void{
  const f=this.nightFactor,glow=1+1.0*f
  mesh.traverse(o=>{
   if((o as THREE.Mesh).isMesh){const m=o as THREE.Mesh;for(const mat of(Array.isArray(m.material)?m.material:[m.material])){const sm=mat as THREE.MeshStandardMaterial;const base=sm.userData?.baseEmissive;if(typeof base==='number'&&sm.emissive){const color=sm.userData?.baseEmissiveColor;if(typeof color==='number')sm.emissive.setHex(color);sm.emissiveIntensity=base*glow}}}
  })
 }
 private fixtureLabel(title:string,subtitle:string,color:string):THREE.Mesh{const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=320;const ctx=canvas.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,512,160);ctx.fillStyle='#fff8e9';ctx.textAlign='center';ctx.font='900 88px system-ui';ctx.shadowColor='#102b26';ctx.shadowBlur=8;ctx.fillText(title,512,132,968);ctx.shadowBlur=0;ctx.font='700 46px system-ui';ctx.fillText(subtitle,512,244,968);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;return new THREE.Mesh(new THREE.PlaneGeometry(1.5,.48),new THREE.MeshStandardMaterial({map:texture,emissive:'#ffffff',emissiveMap:texture,emissiveIntensity:.72,roughness:.75,side:THREE.DoubleSide}))}
 private makeDecorationMesh(id:DecorId):THREE.Group{
  const root=new THREE.Group();
  // A subtle reusable micro-grain normal-height map gives wood, stone, ceramic and fabric
  // surfaces tactile detail without adding extra geometry or a large texture download.
  const grainCanvas=document.createElement('canvas');grainCanvas.width=128;grainCanvas.height=128;
  const grainContext=grainCanvas.getContext('2d')!;const grainPixels=grainContext.createImageData(128,128);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){const i=(y*128+x)*4;const wave=Math.sin(x*.31+Math.sin(y*.17)*2)*7;const noise=((x*17+y*31+x*y*7)%29)-14;const value=Math.max(0,Math.min(255,128+wave+noise));grainPixels.data[i]=value;grainPixels.data[i+1]=value;grainPixels.data[i+2]=value;grainPixels.data[i+3]=255}
  grainContext.putImageData(grainPixels,0,0);const grainMap=new THREE.CanvasTexture(grainCanvas);grainMap.wrapS=THREE.RepeatWrapping;grainMap.wrapT=THREE.RepeatWrapping;grainMap.repeat.set(2,2);grainMap.anisotropy=4;
  const material=(color:string,roughness=.58,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness,bumpMap:grainMap,bumpScale:roughness>.7?.026:.012});
  const physical=(color:string,roughness=.24,metalness=.05,clearcoat=.8)=>new THREE.MeshPhysicalMaterial({color,roughness,metalness,clearcoat,clearcoatRoughness:.16,bumpMap:grainMap,bumpScale:.009});
  const add=(geometry:THREE.BufferGeometry,mat:THREE.Material,x=0,y=0,z=0,parent:THREE.Group=root)=>{const mesh=new THREE.Mesh(geometry,mat);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh};
  const box=(w:number,h:number,d:number,color:string,x=0,y=0,z=0,rough=.58,metal=0)=>add(new THREE.BoxGeometry(w,h,d),material(color,rough,metal),x,y,z);
  const cyl=(rt:number,rb:number,h:number,color:string,x=0,y=0,z=0,segments=32,rough=.55,metal=0)=>add(new THREE.CylinderGeometry(rt,rb,h,segments),material(color,rough,metal),x,y,z);
  const sphere=(r:number,color:string,x=0,y=0,z=0,segments=24,rough=.52)=>add(new THREE.SphereGeometry(r,segments,Math.max(12,Math.floor(segments*.65))),material(color,rough),x,y,z);
  const torus=(r:number,t:number,color:string,x=0,y=0,z=0,rx=0)=>{const m=add(new THREE.TorusGeometry(r,t,12,64),material(color,.3,.72),x,y,z);m.rotation.x=rx;return m};
  const tube=(points:THREE.Vector3[],radius:number,color:string)=>{const curve=new THREE.CatmullRomCurve3(points);return add(new THREE.TubeGeometry(curve,Math.max(24,points.length*8),radius,8,false),material(color,.4,.48))};
  const texture=(kind:'rug'|'poster'|'chalk'|'clock'|'glass',title='')=>{
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;const c=canvas.getContext('2d')!;
   if(kind==='rug'){const base=c.createLinearGradient(0,0,512,512);base.addColorStop(0,'#1c4a40');base.addColorStop(.5,'#153a33');base.addColorStop(1,'#1f5145');c.fillStyle=base;c.fillRect(0,0,512,512);for(let i=0;i<512;i+=4){c.fillStyle='rgba(255,255,255,.025)';c.fillRect(0,i,512,1);c.fillRect(i,0,1,512)}c.strokeStyle='#d8ae64';c.lineWidth=18;c.strokeRect(25,25,462,462);c.strokeStyle='#f0d69f';c.lineWidth=4;c.strokeRect(46,46,420,420);for(let y=84;y<450;y+=42)for(let x=84;x<450;x+=42){const alt=(x+y)%84;c.fillStyle=alt?'#c48749':'#e6c88d';c.beginPath();c.moveTo(x,y-8);c.lineTo(x+8,y);c.lineTo(x,y+8);c.lineTo(x-8,y);c.closePath();c.fill();c.fillStyle=alt?'#e6c88d':'#a66a37';c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fill()}for(const [x,y] of [[70,70],[442,70],[70,442],[442,442]]){c.fillStyle='#d9b16b';c.beginPath();c.arc(x,y,16,0,Math.PI*2);c.fill();c.fillStyle='#173f38';c.beginPath();c.arc(x,y,8,0,Math.PI*2);c.fill()}c.fillStyle='rgba(15,42,36,.88)';c.beginPath();c.ellipse(256,256,176,92,0,0,Math.PI*2);c.fill();c.strokeStyle='#e7c98f';c.lineWidth=5;c.beginPath();c.ellipse(256,256,166,82,0,0,Math.PI*2);c.stroke();c.fillStyle='#f7e8c8';c.font='bold 48px Georgia';c.textAlign='center';c.textBaseline='middle';c.fillText(title,256,252,300)}
   if(kind==='poster'){const paper=c.createLinearGradient(0,0,0,512);paper.addColorStop(0,'#fff5da');paper.addColorStop(1,'#ecd6a8');c.fillStyle=paper;c.fillRect(0,0,512,512);c.fillStyle='#176653';c.fillRect(16,16,480,480);c.fillStyle='#fff3d9';c.fillRect(32,32,448,448);c.fillStyle='#f1c76a';c.beginPath();c.arc(375,130,58,0,Math.PI*2);c.fill();for(let i=0;i<12;i++){const a=i*Math.PI/6;c.strokeStyle='#e9ad4b';c.lineWidth=6;c.beginPath();c.moveTo(375+Math.cos(a)*70,130+Math.sin(a)*70);c.lineTo(375+Math.cos(a)*90,130+Math.sin(a)*90);c.stroke()}c.fillStyle='#7eb06a';c.beginPath();c.moveTo(40,360);c.quadraticCurveTo(140,250,256,345);c.quadraticCurveTo(380,240,472,350);c.lineTo(472,460);c.lineTo(40,460);c.closePath();c.fill();c.fillStyle='#4f8b56';c.beginPath();c.moveTo(40,400);c.quadraticCurveTo(170,335,300,405);c.quadraticCurveTo(400,355,472,400);c.lineTo(472,460);c.lineTo(40,460);c.closePath();c.fill();for(const [x,y,col] of [[95,390,'#d95a45'],[145,375,'#e79a3f'],[200,390,'#7ea84b'],[315,380,'#d95a45'],[370,392,'#e3b65d']] as const){c.fillStyle=col;c.beginPath();c.arc(x,y,16,0,Math.PI*2);c.fill();c.fillStyle='rgba(255,255,255,.35)';c.beginPath();c.arc(x-5,y-5,5,0,Math.PI*2);c.fill()}c.fillStyle='#b94130';c.font='bold 52px Arial';c.textAlign='center';c.fillText(title||'FRESH TODAY',256,100,420);c.fillStyle='#176653';c.font='bold 30px Arial';c.fillText('GOOD • LOCAL • FRESH',256,152,400);c.strokeStyle='#176653';c.lineWidth=4;c.strokeRect(32,32,448,448)}
   if(kind==='chalk'){const board=c.createLinearGradient(0,0,512,512);board.addColorStop(0,'#1b302b');board.addColorStop(1,'#12231f');c.fillStyle=board;c.fillRect(0,0,512,512);for(let i=0;i<45;i++){c.fillStyle='rgba(255,255,255,.025)';c.beginPath();c.arc((i*97)%512,(i*57)%512,10+(i%5)*7,0,Math.PI*2);c.fill()}c.strokeStyle='#d3b67a';c.lineWidth=12;c.strokeRect(15,15,482,482);c.fillStyle='#f6ecd2';c.textAlign='center';c.font='bold 44px Georgia';c.fillText(title||'TODAY’S SPECIALS',256,95,440);c.strokeStyle='#f6ecd2';c.lineWidth=3;c.beginPath();c.moveTo(80,122);c.lineTo(432,122);c.stroke();c.font='30px Georgia';['Fresh produce','Daily essentials','Great value'].forEach((line,i)=>{c.fillStyle=i===0?'#f6d98f':'#f1e8d4';c.fillText(line,256,198+i*74,400);c.fillStyle='#e8c579';c.beginPath();c.arc(96,190+i*74,5,0,Math.PI*2);c.fill()});c.strokeStyle='rgba(246,236,210,.75)';c.lineWidth=3;c.beginPath();c.moveTo(355,410);c.lineTo(415,442);c.moveTo(415,410);c.lineTo(355,442);c.stroke();c.fillStyle='#e9a05a';c.beginPath();c.arc(390,330,26,0,Math.PI*2);c.fill();c.fillStyle='#8fb06b';c.beginPath();c.ellipse(410,310,15,8,-.6,0,Math.PI*2);c.fill()}
   if(kind==='clock'){const face=c.createRadialGradient(256,230,20,256,256,250);face.addColorStop(0,'#fff8e7');face.addColorStop(.75,'#f2e2bd');face.addColorStop(1,'#dcc18e');c.fillStyle=face;c.fillRect(0,0,512,512);c.strokeStyle='#a97b3e';c.lineWidth=24;c.beginPath();c.arc(256,256,224,0,Math.PI*2);c.stroke();c.strokeStyle='#d9b36c';c.lineWidth=4;c.beginPath();c.arc(256,256,205,0,Math.PI*2);c.stroke();c.fillStyle='#40574c';c.strokeStyle='#40574c';c.textAlign='center';c.textBaseline='middle';c.font='bold 36px Georgia';const nums=['12','1','2','3','4','5','6','7','8','9','10','11'];for(let i=0;i<12;i++){const a=i*Math.PI/6,r=158;c.fillText(nums[i],256+Math.sin(a)*r,256-Math.cos(a)*r)}for(let i=0;i<60;i++){const a=i*Math.PI/30,r1=i%5===0?184:192,r2=200;c.lineWidth=i%5===0?5:2;c.beginPath();c.moveTo(256+Math.sin(a)*r1,256-Math.cos(a)*r1);c.lineTo(256+Math.sin(a)*r2,256-Math.cos(a)*r2);c.stroke()}c.fillStyle='#344c42';c.font='bold 28px Georgia';c.fillText('MARKET',256,155);c.beginPath();c.arc(256,256,11,0,Math.PI*2);c.fill();c.strokeStyle='#344c42';c.lineWidth=11;c.beginPath();c.moveTo(256,256);c.lineTo(256,172);c.moveTo(256,256);c.lineTo(322,286);c.stroke();c.strokeStyle='#b64a36';c.lineWidth=4;c.beginPath();c.moveTo(256,256);c.lineTo(292,186);c.stroke()}
   if(kind==='glass'){const grad=c.createLinearGradient(0,0,512,512);grad.addColorStop(0,'#0b4651');grad.addColorStop(.45,'#1b8790');grad.addColorStop(1,'#062d45');c.fillStyle=grad;c.fillRect(0,0,512,512);for(let i=0;i<10;i++){c.strokeStyle=`rgba(180,240,240,${.05+(i%3)*.03})`;c.lineWidth=3;c.beginPath();c.moveTo((i*71)%512,0);c.bezierCurveTo((i*97)%512,170,(i*53)%512,330,(i*83)%512,512);c.stroke()}for(let i=0;i<22;i++){const x=30+(i*83)%450,y=80+(i*137)%360;c.fillStyle=i%2?'#f0a94c':'#e8d7a0';c.beginPath();c.ellipse(x,y,20,12,0,0,Math.PI*2);c.fill();c.fillStyle='#152f35';c.beginPath();c.arc(x+9,y-3,3,0,Math.PI*2);c.fill();c.fillStyle='rgba(255,255,255,.35)';c.beginPath();c.ellipse(x-6,y-5,8,3,0,0,Math.PI*2);c.fill()}const sand=c.createLinearGradient(0,370,0,512);sand.addColorStop(0,'rgba(230,200,140,.85)');sand.addColorStop(1,'#b58c58');c.fillStyle=sand;c.fillRect(0,380,512,132);for(let i=0;i<90;i++){c.fillStyle=i%2?'rgba(90,65,40,.5)':'rgba(255,240,200,.45)';c.beginPath();c.arc((i*73)%512,390+(i*29)%110,3,0,Math.PI*2);c.fill()}c.fillStyle='rgba(255,255,255,.16)';c.fillRect(30,0,55,512)}
   const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;return map;
  };
  const paint=(draw:(c:CanvasRenderingContext2D,w:number,h:number)=>void,w=512,h=512)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const c=canvas.getContext('2d')!;draw(c,w,h);const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;return map};
  const flat=(kind:'rug'|'poster'|'chalk'|'clock'|'glass',title:string)=>new THREE.MeshStandardMaterial({map:texture(kind,title),roughness:kind==='glass'?.2:.72,metalness:kind==='glass'?.12:0});
  let woodTex:THREE.Texture|undefined,fabricTex:THREE.Texture|undefined,stoneTex:THREE.Texture|undefined,petalTex:THREE.Texture|undefined;
  const woodSurface=()=>woodTex??=paint((c,w,h)=>{c.fillStyle='#b07a4a';c.fillRect(0,0,w,h);for(let i=0;i<70;i++){const y=(i*37)%h;c.strokeStyle=i%3?'rgba(70,38,18,.22)':'rgba(255,220,170,.16)';c.lineWidth=1+(i%3);c.beginPath();c.moveTo(0,y);c.bezierCurveTo(w*.3,y+Math.sin(i)*7,w*.65,y-Math.cos(i)*6,w,y+Math.sin(i*2)*5);c.stroke()}for(let i=0;i<5;i++){const x=(i*83+40)%w,y=(i*57+30)%h;c.strokeStyle='rgba(60,30,12,.3)';c.lineWidth=2;for(let r=4;r<24;r+=4){c.beginPath();c.ellipse(x,y,r,r*.55,i*.4,0,Math.PI*2);c.stroke()}}},256,256);
  const fabricSurface=()=>fabricTex??=paint((c,w,h)=>{c.fillStyle='#ffffff';c.fillRect(0,0,w,h);for(let y=0;y<h;y+=4){c.fillStyle='rgba(0,0,0,.06)';c.fillRect(0,y,w,1)}for(let x=0;x<w;x+=4){c.fillStyle='rgba(0,0,0,.04)';c.fillRect(x,0,1,h)}for(let y=8;y<h;y+=16)for(let x=(y/16%2)*8;x<w;x+=16){c.fillStyle='rgba(255,255,255,.35)';c.fillRect(x,y,2,2)}},128,128);
  const stoneSurface=()=>stoneTex??=paint((c,w,h)=>{c.fillStyle='#a7aaa4';c.fillRect(0,0,w,h);for(let i=0;i<2400;i++){const x=(i*73)%w,y=(i*151)%h,r=(i%4)*.6+.4;c.fillStyle=i%3?'rgba(60,65,62,.28)':'rgba(255,255,255,.38)';c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}},256,256);
  const petalSurface=()=>petalTex??=paint((c,w,h)=>{const g=c.createRadialGradient(w*.5,h*.4,0,w*.5,h*.5,w*.62);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.45,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(120,40,0,.4)');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(255,255,255,.25)';c.lineWidth=2;for(let i=0;i<6;i++){const a=i*Math.PI/3;c.beginPath();c.moveTo(w*.5,h*.5);c.lineTo(w*.5+Math.cos(a)*w*.5,h*.5+Math.sin(a)*h*.5);c.stroke()}},128,128);
  const ceramicSurface=(base:string)=>paint((c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#ffffff');g.addColorStop(.55,base);g.addColorStop(1,'rgba(0,0,0,.22)');c.fillStyle=g;c.fillRect(0,0,w,h);for(let i=0;i<650;i++){const x=(i*97)%w,y=(i*53)%h;c.fillStyle=i%2?'rgba(255,255,255,.35)':'rgba(0,0,0,.12)';c.beginPath();c.arc(x,y,(i%3)*.7+.5,0,Math.PI*2);c.fill()}},128,128);
  const leafSurface=paint((c,w,h)=>{c.fillStyle='#ffffff';c.fillRect(0,0,w,h);const g=c.createLinearGradient(0,0,w,0);g.addColorStop(0,'rgba(0,40,10,.25)');g.addColorStop(.5,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(0,30,10,.25)');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(40,70,30,.35)';c.lineWidth=2;c.beginPath();c.moveTo(w*.5,0);c.lineTo(w*.5,h);c.stroke();for(let y=10;y<h;y+=14){c.lineWidth=1;c.beginPath();c.moveTo(w*.5,y);c.lineTo(w*.18,y+10);c.moveTo(w*.5,y);c.lineTo(w*.82,y+10);c.stroke()}},128,256);
  const leaf=(x:number,y:number,z:number,scale:number,angle:number,color:string)=>{const m=add(new THREE.SphereGeometry(1,18,12),new THREE.MeshStandardMaterial({color,map:leafSurface,roughness:.62,bumpMap:grainMap,bumpScale:.008}),x,y,z);m.scale.set(.12*scale,.42*scale,.055*scale);m.rotation.z=angle;m.rotation.x=.25;return m};
  const glowMat=(color:string,emissiveColor:string,intensity=1.6,map?:THREE.Texture)=>new THREE.MeshStandardMaterial({color,emissive:emissiveColor,emissiveIntensity:intensity,roughness:.22,metalness:.05,map,emissiveMap:map??null});
  const haloMap=paint((c,w,h)=>{const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.32,'rgba(255,255,255,.48)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(0,0,w,h)},128,128);
  const halo=(x:number,y:number,z:number,size:number,color:string)=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({map:haloMap,color,transparent:true,opacity:.5,blending:THREE.AdditiveBlending,depthWrite:false}));s.position.set(x,y,z);s.scale.set(size,size,1);root.add(s);return s};
  const wallLampMap=paint((c,w,h)=>{const g=c.createRadialGradient(w*.5,h*.3,0,w*.5,h*.5,w*.62);g.addColorStop(0,'#fffbe8');g.addColorStop(.45,'#ffe0a0');g.addColorStop(1,'#ffb04a');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(120,60,20,.25)';c.lineWidth=4;for(let y=20;y<h;y+=28){c.beginPath();c.moveTo(0,y);c.quadraticCurveTo(w/2,y+8,w,y);c.stroke()}},128,128);
  if(id==='potted-palm'){
   const potMat=new THREE.MeshStandardMaterial({map:ceramicSurface('#b56b43'),roughness:.82,bumpMap:grainMap,bumpScale:.02});add(new THREE.CylinderGeometry(.31,.39,.34,40),potMat,0,.17,0);cyl(.315,.315,.035,'#d3a36c',0,.345,0,40);torus(.30,.018,'#d5b17a',0,.31,0,Math.PI/2);cyl(.29,.29,.03,'#3d2c20',0,.365,0,32,.9);
   cyl(.055,.075,1.35,'#795035',0,1.0,0,16,.9);for(let i=0;i<13;i++){const a=i*Math.PI*2/13,reach=.82+(i%3)*.08;const end=new THREE.Vector3(Math.cos(a)*reach,1.55+Math.sin(i*2)*.12,Math.sin(a)*reach);tube([new THREE.Vector3(0,1.55,0),new THREE.Vector3(Math.cos(a)*.34,1.9,Math.sin(a)*.34),end],.025,'#557e3f');for(let j=1;j<=6;j++){const t=j/7,px=Math.cos(a)*reach*t,pz=Math.sin(a)*reach*t,py=1.55+.35*(1-t);leaf(px,py,pz,.72,a+(j%2?.35:-.35),j%2?'#4f8b45':'#79a951')}}sphere(.08,'#7eaa4c',0,1.88,0);
  }else if(id==='hanging-ferns'){
   const potMat=new THREE.MeshStandardMaterial({map:ceramicSurface('#b8784c'),roughness:.68,bumpMap:grainMap,bumpScale:.018});add(new THREE.CylinderGeometry(.25,.34,.30,32),potMat,0,2.05,0);torus(.25,.025,'#d5b17a',0,2.19,0,Math.PI/2);for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5])tube([new THREE.Vector3(Math.cos(a)*.18,2.2,Math.sin(a)*.18),new THREE.Vector3(Math.cos(a)*.42,2.42,Math.sin(a)*.42)],.018,'#806044');
   for(let i=0;i<12;i++){const a=i*Math.PI/6,len=.55+(i%4)*.12;for(let j=0;j<7;j++){const t=j/7;leaf(Math.cos(a)*(.12+t*.20),1.95-t*len,Math.sin(a)*(.12+t*.20),.72,a+(j%2?.25:-.25),j%3?'#4d8a48':'#75a94f')}}
   for(let i=0;i<7;i++){const a=i*Math.PI*2/7;sphere(.045,i%2?'#f1d27a':'#e9a25a',Math.cos(a)*.3,1.63-(i%3)*.12,Math.sin(a)*.3,14,.5)}
  }else if(id==='flower-vase'){
   const ceramic=new THREE.MeshPhysicalMaterial({map:ceramicSurface('#3f91a0'),color:'#ffffff',roughness:.16,metalness:.12,clearcoat:.95,clearcoatRoughness:.08,bumpMap:grainMap,bumpScale:.006});add(new THREE.CylinderGeometry(.18,.25,.42,48),ceramic,0,.25,0);add(new THREE.CylinderGeometry(.13,.18,.12,40),ceramic,0,.52,0);cyl(.12,.12,.045,'#e5c68d',0,.59,0,40,.3,.5);
   const petalA=new THREE.MeshStandardMaterial({map:petalSurface(),color:'#e7a34f',roughness:.52}),petalB=new THREE.MeshStandardMaterial({map:petalSurface(),color:'#d95f83',roughness:.52});
   for(let i=0;i<7;i++){const a=i*Math.PI*2/7,x=Math.cos(a)*.16,z=Math.sin(a)*.16; tube([new THREE.Vector3(0,.58,0),new THREE.Vector3(x,.83,z)],.012,'#3f7544');leaf(x*.55,.74+(i%2)*.05,z*.55,.34,a,'#5d9553');for(let p=0;p<5;p++){const b=p*Math.PI*2/5; add(new THREE.SphereGeometry(.075,14,10),p%2?petalA:petalB,x+Math.cos(b)*.075,.86,z+Math.sin(b)*.075)}sphere(.045,'#e8d07b',x,.86,z,12)}
  }else if(id==='welcome-rug'||id==='checkout-runner-rug'){
   const w=id==='welcome-rug'?1.8:1.12,d=id==='welcome-rug'?1.32:3.15;add(new THREE.BoxGeometry(w,.045,d),new THREE.MeshStandardMaterial({color:'#183f38',roughness:.96,bumpMap:grainMap,bumpScale:.035}),0,.03,0);const face=add(new THREE.PlaneGeometry(w-.06,d-.06),flat('rug',id==='welcome-rug'?'WELCOME':'MARKET FRESH'),0,.056,0);face.rotation.x=-Math.PI/2;face.material.side=THREE.DoubleSide;for(const x of [-w/2+.07,w/2-.07])for(const z of [-d/2+.07,d/2-.07])sphere(.035,'#d8b36c',x,.065,z,12,.3);
   if(id==='welcome-rug'){for(let i=0;i<10;i++){const z=-d/2+.10+i*(d-.2)/9;for(const s of [-1,1])box(.075,.014,.032,'#e6c88d',s*(w/2+.035),.035,z,.88)}}else{for(let i=0;i<17;i++){const x=-w/2+.10+i*(w-.2)/16;for(const s of [-1,1])box(.032,.014,.075,'#e6c88d',x,.035,s*(d/2+.035),.88)}}
  }else if(id==='floor-lamp'){
   cyl(.34,.38,.12,'#252e32',0,.06,0,48,.26,.8);torus(.29,.025,'#d4ad69',0,.13,0,Math.PI/2);cyl(.045,.055,1.48,'#b98a4d',0,.91,0,24,.24,.82);for(const y of [.35,1.48])torus(.07,.018,'#e4c17d',0,y,0,Math.PI/2);
   const shade=new THREE.Mesh(new THREE.CylinderGeometry(.22,.42,.48,48,1,true),new THREE.MeshStandardMaterial({map:fabricSurface(),color:'#e9d4a6',emissive:'#ffcf7a',emissiveMap:fabricSurface(),emissiveIntensity:.35,roughness:.74,side:THREE.DoubleSide}));shade.position.y=1.72;root.add(shade);cyl(.16,.16,.035,'#f6e6bd',0,1.47,0,32,.3);const bulb=new THREE.Mesh(new THREE.SphereGeometry(.10,20,16),new THREE.MeshStandardMaterial({color:'#fff0bd',emissive:'#ffd77a',emissiveIntensity:1.4,roughness:.25}));bulb.position.y=1.52;root.add(bulb);
  }else if(id==='pendant-light'){
   cyl(.035,.035,.95,'#4d5553',0,2.25,0,16,.3,.8);cyl(.055,.055,.08,'#c99d57',0,1.79,0,24,.25,.8);const shade=new THREE.Mesh(new THREE.CylinderGeometry(.18,.48,.34,48,1,true),new THREE.MeshStandardMaterial({map:fabricSurface(),color:'#c99c5d',emissive:'#ffbf66',emissiveMap:fabricSurface(),emissiveIntensity:.3,roughness:.5,metalness:.25,side:THREE.DoubleSide}));shade.position.y=1.58;root.add(shade);torus(.47,.025,'#e3bd7a',0,1.41,0,Math.PI/2);add(new THREE.SphereGeometry(.09,20,16),glowMat('#fff0bd','#ffd77a',1.4),0,1.38,0);
  }else if(id==='fairy-lights'){
   const pts:THREE.Vector3[]=[];for(let i=0;i<=24;i++){const x=-2+i/6;pts.push(new THREE.Vector3(x,2.25-Math.sin(i/24*Math.PI)*.35,0))}tube(pts,.018,'#343d36');for(let i=0;i<13;i++){const t=i/12,x=-2+4*t,y=2.25-Math.sin(t*Math.PI)*.35;const wire=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.16,8),material('#414b43'));wire.position.set(x,y-.08,0);root.add(wire);const bulb=new THREE.Mesh(new THREE.SphereGeometry(.075,16,12),new THREE.MeshStandardMaterial({color:i%3===0?'#f4a65c':i%3===1?'#f8df8c':'#8dd6c1',emissive:i%3===0?'#ff8a38':i%3===1?'#ffe08a':'#5ccbb0',emissiveIntensity:1.25,roughness:.2}));bulb.position.set(x,y-.18,0);root.add(bulb)}
  }else if(id==='wall-clock'){
   cyl(.46,.46,.09,'#6c482b',0,1.8,0,64,.34,.48);torus(.44,.035,'#d2ad67',0,1.8,.055,Math.PI/2);const face=add(new THREE.CircleGeometry(.405,64),flat('clock',''),0,1.8,.052);face.rotation.x=0;face.material.side=THREE.DoubleSide;box(.018,.28,.018,'#344b42',0,1.88,.07,.3);box(.22,.018,.02,'#344b42',.10,1.8,.075,.3);const second=add(new THREE.BoxGeometry(.006,.27,.006),material('#b64a36',.35,.2),-.03,1.87,.082);second.rotation.z=-.9;sphere(.035,'#c99d57',0,1.8,.09,16,.25);const glass=add(new THREE.CircleGeometry(.40,48),new THREE.MeshPhysicalMaterial({color:'#ffffff',transparent:true,opacity:.12,roughness:.04,clearcoat:1,depthWrite:false}),0,1.8,.096);glass.renderOrder=2;
  }else if(id==='framed-art'||id==='offer-poster'){
   const w=id==='framed-art'?1.0:.86,h=id==='framed-art'?.82:1.0;box(w,.055,h,'#5b3928',0,1.72,0,.38,.18);box(w-.10,.025,h-.10,'#d3b37a',0,1.72,.04,.36,.28);const art=add(new THREE.PlaneGeometry(w-.16,h-.16),flat('poster',id==='offer-poster'?'SPECIAL OFFER':'FRESH MARKET'),0,1.72,.06);art.material.side=THREE.DoubleSide;const glass=add(new THREE.PlaneGeometry(w-.10,h-.10),new THREE.MeshPhysicalMaterial({color:'#ffffff',transparent:true,opacity:.1,roughness:.03,clearcoat:1,depthWrite:false}),0,1.72,.075);glass.renderOrder=2;if(id==='framed-art'){sphere(.15,'#df9c54',-.22,1.67,.085,20);sphere(.11,'#5c9873',.2,1.8,.09,20);box(.5,.02,.02,'#477a64',0,1.5,.09)}else{for(const x of [-w/2+.05,w/2-.05])sphere(.018,'#d9b56c',x,1.72+h/2-.03,.07,10,.3)}
  }else if(id==='chalkboard-menu'){
   box(1.05,.88,.10,'#6a472d',0,1.55,0,.42,.1);box(.94,.77,.035,'#172b27',0,1.55,.07,.94);const board=add(new THREE.PlaneGeometry(.86,.69),flat('chalk','TODAY’S SPECIALS'),0,1.55,.095);board.material.side=THREE.DoubleSide;for(const x of [-.38,.38]){cyl(.035,.04,.78,'#8b603b',x,.42,0,16,.5);sphere(.07,'#d2ad67',x,.06,0,16,.3)}box(1.18,.08,.14,'#9a6c43',0,.08,0,.5);box(.18,.026,.026,'#f5eedb',-.24,.125,.10,.85);box(.14,.026,.026,'#efc66d',-.03,.125,.10,.85);box(.24,.06,.1,'#3f362d',.27,.12,.09,.8);box(.22,.018,.085,'#b8a78d',.27,.155,.09,.85);
  }else if(id==='wooden-bench'){
   const woodMap=woodSurface();const wood=new THREE.MeshStandardMaterial({map:woodMap,color:'#d9ad7e',roughness:.48,bumpMap:grainMap,bumpScale:.015}),dark=new THREE.MeshStandardMaterial({map:woodMap,color:'#7a563e',roughness:.56,bumpMap:grainMap,bumpScale:.014});for(let i=0;i<5;i++){const slat=add(new THREE.BoxGeometry(1.48,.075,.105),wood,0,.56,-.22+i*.11);slat.rotation.x=-.04}add(new THREE.BoxGeometry(1.5,.07,.1),new THREE.MeshStandardMaterial({map:woodMap,color:'#c38a56',roughness:.5,bumpMap:grainMap,bumpScale:.015}),0,.68,-.25).rotation.x=-.12;for(const x of [-.56,.56]){add(new THREE.BoxGeometry(.12,.48,.12),dark,x,.28,0);add(new THREE.BoxGeometry(.12,.10,.58),dark,x,.40,0);for(const z of [-.2,.2])sphere(.032,'#c39a5d',x,.435,z,12,.28)}for(let i=0;i<3;i++)add(new THREE.BoxGeometry(.09,.48,.08),dark,-.38+i*.38,.28,-.22);add(new THREE.BoxGeometry(1.2,.05,.05),dark,0,.16,0);for(const x of [-.56,.56])for(const z of [-.22,.22])sphere(.028,'#c39a5d',x,.50,z,10,.28);
  }else if(id==='round-plant-stand'){
   const woodMap=woodSurface();const wood=new THREE.MeshStandardMaterial({map:woodMap,color:'#b98556',roughness:.52,bumpMap:grainMap,bumpScale:.014});add(new THREE.CylinderGeometry(.42,.48,.12,48),wood,0,.56,0);torus(.39,.025,'#d5ad69',0,.63,0,Math.PI/2);for(let i=0;i<3;i++){const a=i*Math.PI*2/3,x=Math.cos(a)*.28,z=Math.sin(a)*.28;add(new THREE.CylinderGeometry(.035,.045,.52,16),wood,x,.28,z)}add(new THREE.CylinderGeometry(.38,.38,.06,48),wood,0,.82,0);const potMat=new THREE.MeshStandardMaterial({map:ceramicSurface('#c07a4d'),roughness:.72,bumpMap:grainMap,bumpScale:.018});add(new THREE.CylinderGeometry(.23,.19,.28,32),potMat,0,.99,0);cyl(.21,.21,.02,'#3d2c20',0,1.13,0,24,.9);for(let i=0;i<9;i++){const a=i*Math.PI*2/9;leaf(Math.cos(a)*.16,1.28+Math.sin(i)*.05,Math.sin(a)*.16,.68,a+(i%2?.3:-.3),i%2?'#60964d':'#7aa85a')}
  }else if(id==='hanging-bunting'){
   const pts:THREE.Vector3[]=[];for(let i=0;i<=20;i++){const x=-2+i*.2;pts.push(new THREE.Vector3(x,2.25-Math.sin(i/20*Math.PI)*.3,0))}tube(pts,.018,'#72543a');const colors=['#d95e4c','#e3b65d','#4c9278','#4f789b','#d47b9c'];const fabric=fabricSurface();for(let i=0;i<11;i++){const t=i/10,x=-2+t*4,y=2.25-Math.sin(t*Math.PI)*.3;const shape=new THREE.Shape();shape.moveTo(-.12,0);shape.lineTo(.12,0);shape.lineTo(0,-.32);shape.closePath();const flag=add(new THREE.ShapeGeometry(shape),new THREE.MeshStandardMaterial({map:fabric,color:colors[i%colors.length],roughness:.78,side:THREE.DoubleSide,bumpMap:grainMap,bumpScale:.008}),x,y,0);flag.rotation.z=Math.sin(t*Math.PI)*.06;sphere(.02,'#e8c479',x,y,.025,10,.3)}for(const x of [-2,2])sphere(.05,'#c9a35a',x,2.25,0,14,.3);
  }else if(id==='window-decals'){
   const frost=paint((c,w,h)=>{c.clearRect(0,0,w,h);const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'rgba(255,255,255,.22)');g.addColorStop(.5,'rgba(210,245,245,.05)');g.addColorStop(1,'rgba(255,255,255,.18)');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(255,255,255,.55)';c.lineWidth=4;for(let i=0;i<12;i++){const x=(i*97)%w,y=(i*53)%h;c.beginPath();for(let j=0;j<6;j++){const a=j*Math.PI/3;c.moveTo(x,y);c.lineTo(x+Math.cos(a)*14,y+Math.sin(a)*14)}c.stroke()}},256,256);const glass=new THREE.MeshPhysicalMaterial({map:frost,color:'#b9e4df',transparent:true,opacity:.55,roughness:.1,metalness:.05,clearcoat:1,side:THREE.DoubleSide,depthWrite:false});add(new THREE.PlaneGeometry(1.35,1.1),glass,0,1.35,0);for(let i=0;i<5;i++){const a=i*Math.PI*2/5;add(new THREE.ShapeGeometry((()=>{const sh=new THREE.Shape();for(let j=0;j<10;j++){const r=j%2?.055:.13,x=Math.cos(j*Math.PI/5)*r,y=Math.sin(j*Math.PI/5)*r;if(j===0)sh.moveTo(x,y);else sh.lineTo(x,y)}sh.closePath();return sh})()),new THREE.MeshStandardMaterial({map:fabricSurface(),color:'#e7b95e',roughness:.32,metalness:.2,side:THREE.DoubleSide}),Math.cos(a)*.42,1.36+Math.sin(a)*.32,.03)}for(let i=0;i<5;i++)sphere(.045,i%2?'#f2d78d':'#d8f0e8',-.4+i*.2,1.03+(i%2)*.03,.035,14,.28);
  }else if(id==='mini-fountain'){
   const stone=new THREE.MeshStandardMaterial({map:stoneSurface(),color:'#c6cbc6',roughness:.34,metalness:.28,bumpMap:grainMap,bumpScale:.02});add(new THREE.CylinderGeometry(.66,.78,.20,64),stone,0,.10,0);torus(.62,.035,'#c4a36d',0,.21,0,Math.PI/2);add(new THREE.CylinderGeometry(.48,.56,.22,64),stone,0,.31,0);torus(.46,.025,'#d8c18d',0,.43,0,Math.PI/2);add(new THREE.CylinderGeometry(.10,.13,.42,32),stone,0,.62,0);add(new THREE.CylinderGeometry(.24,.10,.09,40),stone,0,.85,0);
   const waterMap=paint((c,w,h)=>{const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.5);g.addColorStop(0,'#bff4ff');g.addColorStop(.35,'#62d2e0');g.addColorStop(1,'#1b7d96');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(255,255,255,.45)';for(let r=18;r<w*.48;r+=22){c.lineWidth=3;c.beginPath();c.arc(w/2,h/2,r,0,Math.PI*2);c.stroke()}},256,256);const water=add(new THREE.CircleGeometry(.44,48),new THREE.MeshPhysicalMaterial({map:waterMap,color:'#9fe7ee',transparent:true,opacity:.8,roughness:.06,metalness:.05,clearcoat:1}),0,.425,0);water.rotation.x=-Math.PI/2;add(new THREE.TorusGeometry(.41,.018,8,48),new THREE.MeshStandardMaterial({color:'#7fe3ee',emissive:'#45d5ee',emissiveIntensity:.8,roughness:.2}),0,.39,0).rotation.x=Math.PI/2;sphere(.12,'#a9e6ee',0,.99,0,24,.15);for(let i=0;i<10;i++){const a=i*Math.PI/5,r=.18+(i%2)*.1;add(new THREE.SphereGeometry(.035,12,8),new THREE.MeshPhysicalMaterial({color:'#bff3f8',transparent:true,opacity:.78,roughness:.06,metalness:.05,clearcoat:1}),Math.cos(a)*r,.78-(i%3)*.08,Math.sin(a)*r)}for(let i=0;i<3;i++){const a=i*Math.PI*2/3;add(new THREE.CylinderGeometry(.07,.07,.012,16),new THREE.MeshStandardMaterial({color:i===1?'#e8c56a':'#7fb36c',roughness:.6}),Math.cos(a)*.27,.432,Math.sin(a)*.27)}
  }else if(id==='aquarium-table'){
   const woodMap=woodSurface();const wood=new THREE.MeshStandardMaterial({map:woodMap,color:'#a8754a',roughness:.46,bumpMap:grainMap,bumpScale:.016});add(new THREE.BoxGeometry(1.3,.12,.86),wood,0,.18,0);for(const x of [-.54,.54])for(const z of [-.32,.32])add(new THREE.BoxGeometry(.09,.68,.09),wood,x,.52,z);add(new THREE.BoxGeometry(1.25,.10,.82),new THREE.MeshStandardMaterial({map:woodMap,color:'#c08b58',roughness:.42,bumpMap:grainMap,bumpScale:.016}),0,.88,0);
   const sandMap=paint((c,w,h)=>{c.fillStyle='#d6b87a';c.fillRect(0,0,w,h);for(let i=0;i<260;i++){c.fillStyle=i%3?'rgba(110,80,45,.45)':'rgba(255,244,205,.6)';c.beginPath();c.arc((i*73)%w,(i*29)%h,1+(i%3),0,Math.PI*2);c.fill()}},256,256);add(new THREE.BoxGeometry(1.08,.06,.64),new THREE.MeshStandardMaterial({map:sandMap,roughness:.92}),0,.40,0);
   const waterMap=paint((c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#7fdbe6');g.addColorStop(.5,'#1b93a8');g.addColorStop(1,'#0b5d78');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(255,255,255,.35)';c.lineWidth=3;for(let i=0;i<10;i++){c.beginPath();c.moveTo(0,(i*41)%h);c.bezierCurveTo(w*.3,(i*41+20)%h,w*.7,(i*41-20+h)%h,w,(i*41)%h);c.stroke()}},256,256);const water=new THREE.Mesh(new THREE.BoxGeometry(1.12,.48,.68),new THREE.MeshPhysicalMaterial({map:waterMap,color:'#9fe6f0',transparent:true,opacity:.46,roughness:.06,metalness:.06,clearcoat:1,depthWrite:false}));water.position.y=.61;root.add(water);for(const x of [-.61,.61])for(const z of [-.40,.40])box(.035,.54,.035,'#c5d7d0',x,.61,z,.18,.3);add(new THREE.BoxGeometry(1.0,.03,.035),new THREE.MeshStandardMaterial({color:'#dff9ff',emissive:'#7fe9ff',emissiveIntensity:.9,roughness:.2}),0,.845,.33);
   for(let i=0;i<5;i++){const fish=sphere(.075,i%2?'#f3a34e':'#e6d47b',-.38+i*.18,.55+(i%2)*.13,(i%3-.8)*.16,16,.22);fish.scale.set(1.45,.7,.55);const tail=add(new THREE.ConeGeometry(.06,.12,3),material('#f3a34e',.3),-.49+i*.18,.55+(i%2)*.13,(i%3-.8)*.16);tail.rotation.z=Math.PI/2}for(let i=0;i<6;i++){cyl(.025,.04,.18,'#6f9b64',-.42+i*.16,.44,(i%2)*.18,10,.8);sphere(.05,'#79ad72',-.42+i*.16,.54,(i%2)*.18,12)}for(let i=0;i<9;i++){const b=add(new THREE.SphereGeometry(.018+(i%3)*.005,10,8),new THREE.MeshPhysicalMaterial({color:'#e9fbff',transparent:true,opacity:.7,roughness:.05}),.34+Math.sin(i*1.7)*.16,.48+(i%5)*.08,(i%3-.9)*.16);b.castShadow=false}
  }else if(id==='mascot-statue'){
   const stone=new THREE.MeshStandardMaterial({map:stoneSurface(),color:'#8a8378',roughness:.5,metalness:.18,bumpMap:grainMap,bumpScale:.02});add(new THREE.CylinderGeometry(.42,.48,.18,48),stone,0,.09,0);torus(.40,.025,'#d4ad68',0,.19,0,Math.PI/2);
   const goldMap=paint((c,w,h)=>{c.fillStyle='#f3d686';c.fillRect(0,0,w,h);for(let i=0;i<320;i++){const x=(i*73)%w,y=(i*149)%h,r=2+(i%4)*1.6;c.fillStyle=i%2?'rgba(255,248,210,.35)':'rgba(170,115,35,.22)';c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}},128,128);const gold=new THREE.MeshStandardMaterial({map:goldMap,color:'#f2c660',roughness:.27,metalness:.72,bumpMap:grainMap,bumpScale:.01});add(new THREE.CylinderGeometry(.29,.34,.28,32),gold,0,.39,0);const body=add(new THREE.SphereGeometry(.31,32,20),gold,0,.83,0);body.scale.set(.82,1.05,.7);add(new THREE.SphereGeometry(.22,28,18),gold,0,1.23,0);for(const x of [-.11,.11]){sphere(.06,'#fff5da',x,1.28,.17,16,.25);sphere(.032,'#263b36',x,1.28,.215,12,.2)}const smile=add(new THREE.TorusGeometry(.075,.012,8,24,Math.PI),material('#704c37'),0,1.17,.20);smile.rotation.z=Math.PI;for(const x of [-.38,.38]){const arm=add(new THREE.CapsuleGeometry(.07,.32,4,10),gold,x,.83,0);arm.rotation.z=x<0?-.55:.55}for(const x of [-.14,.14])add(new THREE.CylinderGeometry(.065,.07,.22,16),gold,x,.25,0);
   const ribbon=add(new THREE.TorusGeometry(.18,.025,8,32),new THREE.MeshStandardMaterial({color:'#c43c34',roughness:.62}),0,.96,.02);ribbon.rotation.x=Math.PI/2;add(new THREE.CylinderGeometry(.075,.075,.02,24),gold,0,.98,.17);add(new THREE.SphereGeometry(.06,18,12),new THREE.MeshStandardMaterial({color:'#e9c15b',roughness:.24,metalness:.7,emissive:'#8a5a16',emissiveIntensity:.2}),0,.98,.19);
   const plaqueMap=paint((c,w,h)=>{c.fillStyle='#3a2f24';c.fillRect(0,0,w,h);c.strokeStyle='#d4ad68';c.lineWidth=10;c.strokeRect(10,10,w-20,h-20);c.fillStyle='#f4d89d';c.font='bold 78px Georgia';c.textAlign='center';c.textBaseline='middle';c.fillText('MARKET DAY',w/2,h/2+4)},512,160);add(new THREE.PlaneGeometry(.5,.16),new THREE.MeshStandardMaterial({map:plaqueMap,roughness:.45,metalness:.25}),0,.09,.485);
  }else if(id==='festival-marigold-garland'){
   const points:THREE.Vector3[]=[];for(let i=0;i<=32;i++){const x=-2+i/8;points.push(new THREE.Vector3(x,2.15-Math.sin(i/32*Math.PI)*.42,0))}tube(points,.025,'#8b5d35');const petal=petalSurface();const orange=new THREE.MeshStandardMaterial({map:petal,color:'#f3a72c',roughness:.74}),deep=new THREE.MeshStandardMaterial({map:petal,color:'#e77a20',roughness:.74}),yellow=new THREE.MeshStandardMaterial({map:petal,color:'#f8cf53',roughness:.7});
   for(let i=0;i<25;i++){const t=i/24,x=-2+t*4,y=2.15-Math.sin(t*Math.PI)*.42;for(let j=0;j<5;j++){const a=j*Math.PI*2/5;add(new THREE.SphereGeometry(.075,12,10),j%2?orange:deep,x+Math.cos(a)*.07,y+Math.sin(a)*.07,.02)}add(new THREE.SphereGeometry(.045,12,10),yellow,x,y,.06);if(i%4===1)leaf(x+.03,y-.05,.01,.36,.9,'#4f8a48');if(i%6===2){const bell=add(new THREE.SphereGeometry(.05,12,10),new THREE.MeshStandardMaterial({color:'#e8c26a',roughness:.24,metalness:.72}),x,y-.22,.02);bell.scale.y=1.15;add(new THREE.CylinderGeometry(.008,.008,.16,8),material('#8b5d35',.5),x,y-.14,.02)}}
   for(const x of [-2,2])add(new THREE.CylinderGeometry(.02,.035,.18,10),material('#b33d2e',.7),x,2.1,0);
  }else if(id==='led-cove-strip'){
   cyl(.25,.29,.06,'#2b3033',0,.03,0,48,.22,.85);torus(.24,.018,'#c9a35a',0,.065,0,Math.PI/2);
   const alu=material('#c8cdd0',.22,.9);add(new THREE.BoxGeometry(.12,.06,1.45),material('#33393c',.3,.7),0,.07,0);
   add(new THREE.BoxGeometry(.10,1.52,.10),alu,0,.83,0);
   const ledMap=paint((c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);['#ff4d6d','#ffb347','#ffe66d','#6be675','#4dd8ff','#a56bff'].forEach((col,i,a)=>g.addColorStop(i/(a.length-1),col));c.fillStyle=g;c.fillRect(0,0,w,h);c.fillStyle='rgba(255,255,255,.22)';for(let y=12;y<h;y+=28)c.fillRect(0,y,w,3);c.fillStyle='rgba(255,255,255,.35)';for(let x=0;x<w;x+=16)c.fillRect(x,0,1,h)},64,512);
   add(new THREE.BoxGeometry(.04,1.38,.14),glowMat('#ffffff','#ffffff',2.1,ledMap),0,.83,.015);
   add(new THREE.BoxGeometry(.13,.05,.16),material('#b88948',.28,.85),0,1.6,0);add(new THREE.BoxGeometry(.13,.05,.16),material('#b88948',.28,.85),0,.07,0);
   halo(0,.95,.08,.9,'#9fdcff');
  }else if(id==='festival-string-lights'){
   const pts:THREE.Vector3[]=[];for(let i=0;i<=28;i++){const t=i/28,x=-2+t*4;pts.push(new THREE.Vector3(x,2.35-Math.sin(t*Math.PI)*.42,0))}tube(pts,.02,'#2f3a33');
   const cols=[['#ff5b4a','#ff3d2e'],['#ffd15c','#ffb020'],['#6dff9b','#2bd46e'],['#5ec9ff','#2e9fff'],['#ff8ad8','#ff5cc4']];
   const bulbMap=paint((c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.45,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,.08)');c.fillStyle=g;c.fillRect(0,0,w,h);c.fillStyle='rgba(255,255,255,.5)';for(let x=4;x<w;x+=16)c.fillRect(x,0,2,h)},128,128);
   for(let i=0;i<11;i++){const t=(i+.5)/11,x=-2+t*4,y=2.35-Math.sin(t*Math.PI)*.42;const [c1,c2]=cols[i%cols.length];
    add(new THREE.CylinderGeometry(.035,.045,.11,12),material('#3c473f',.4,.5),x,y-.06,0);
    const bulb=add(new THREE.SphereGeometry(.085,20,16),glowMat(c1,c2,1.9,bulbMap),x,y-.2,0);bulb.scale.set(1,1.25,1);
    halo(x,y-.2,.04,.55,c2);add(new THREE.CylinderGeometry(.012,.02,.05,8),material('#4a554d',.35,.5),x,y-.31,0);
   }
   for(const x of [-2,2])sphere(.05,'#c9a35a',x,2.35,0,16,.3);
  }else if(id==='warm-fairy-curtain'){
   box(3.4,.05,.06,'#3a332c',0,2.42,0,.35,.6);for(const x of [-1.66,1.66])sphere(.055,'#c9a35a',x,2.42,0,16,.28);
   const warmMap=paint((c,w,h)=>{const g=c.createRadialGradient(w*.5,h*.3,0,w*.5,h*.3,w*.55);g.addColorStop(0,'#fffbe8');g.addColorStop(.4,'#ffe3a0');g.addColorStop(1,'#ffb347');c.fillStyle=g;c.fillRect(0,0,w,h)},64,64);
   for(let s=0;s<9;s++){const x=-1.52+s*.38,len=1.1+((s*37)%5)*.13;const pts:THREE.Vector3[]=[];for(let j=0;j<=10;j++){const t=j/10;pts.push(new THREE.Vector3(x+Math.sin(s*2.1+t*3)*.02,2.4-t*len,.02))}tube(pts,.008,'#6a5a44');
    for(let j=0;j<7;j++){const t=(j+.5)/7,y=2.4-t*len;add(new THREE.SphereGeometry(.038,12,10),glowMat('#fff3c4','#ffbf55',2,warmMap),x,y,.04);if(j%2===0)halo(x,y,.06,.28,'#ffc56b')}}
   for(let i=0;i<4;i++){const star=add(new THREE.OctahedronGeometry(.07,0),glowMat('#ffe9a8','#ffb84d',1.8),-1.3+i*.86,1.05-(i%2)*.14,.05);star.rotation.y=.4}
  }else if(id==='paper-lantern-string'){
   const pts:THREE.Vector3[]=[];for(let i=0;i<=24;i++){const t=i/24;pts.push(new THREE.Vector3(-2+t*4,2.35-Math.sin(t*Math.PI)*.3,0))}tube(pts,.02,'#4a3a2a');
   const paperMap=(base:string)=>paint((c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(255,255,255,.35)');g.addColorStop(.5,base);g.addColorStop(1,'rgba(80,30,10,.35)');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(120,60,20,.32)';c.lineWidth=3;for(let y=18;y<h;y+=26){c.beginPath();c.moveTo(0,y);c.quadraticCurveTo(w/2,y+8,w,y);c.stroke()}c.strokeStyle='rgba(90,40,15,.35)';for(let x=0;x<w;x+=w/8){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()}},256,256);
   const cols=['#ffcf7a','#ff9d7a','#ffe7a1','#ffb36b'];
   for(let i=0;i<5;i++){const t=(i+.5)/5,x=-2+t*4,y=2.35-Math.sin(t*Math.PI)*.3;const map=paperMap(cols[i%cols.length]);
    const lantern=add(new THREE.SphereGeometry(.25,32,20),glowMat('#ffffff','#ffffff',1.35,map),x,y-.48,0);lantern.scale.y=1.12;
    add(new THREE.CylinderGeometry(.10,.13,.07,20),material('#7a4a24',.4,.35),x,y-.22,0);add(new THREE.CylinderGeometry(.12,.10,.06,20),material('#7a4a24',.4,.35),x,y-.76,0);
    add(new THREE.CylinderGeometry(.01,.01,.2,8),material('#4a3a2a',.4,.3),x,y-.12,0);add(new THREE.CylinderGeometry(.025,.04,.16,10),material('#c2402e',.7),x,y-.87,0);
    halo(x,y-.48,.1,.7,cols[i%cols.length]);
   }
  }else if(id==='neon-open-sign'){
   box(1.4,.72,.06,'#0b1116',0,1.95,0,.25,.4);box(1.46,.78,.035,'#2a3238',0,1.95,-.02,.28,.75);
   const neonMap=paint((c,w,h)=>{c.fillStyle='#070b10';c.fillRect(0,0,w,h);c.strokeStyle='#22e6ff';c.lineWidth=10;c.shadowColor='#22e6ff';c.shadowBlur=28;c.strokeRect(36,36,w-72,h-72);c.font='900 190px Arial';c.textAlign='center';c.textBaseline='middle';c.shadowColor='#ff2f8f';c.shadowBlur=40;c.fillStyle='#ff7ac2';c.fillText('OPEN',w/2,h/2-24);c.shadowBlur=18;c.fillStyle='#fff0f8';c.fillText('OPEN',w/2,h/2-24);c.shadowBlur=12;c.shadowColor='#ffd166';c.font='700 44px Arial';c.fillStyle='#ffe4a8';c.fillText('MARKET • 24 HRS',w/2,h-72)},1024,512);
   add(new THREE.PlaneGeometry(1.34,.66),new THREE.MeshStandardMaterial({map:neonMap,emissive:'#ffffff',emissiveMap:neonMap,emissiveIntensity:2.2,roughness:.3,metalness:.05}),0,1.95,.034);
   const tubePts=[new THREE.Vector3(-.62,.28,0),new THREE.Vector3(.62,.28,0),new THREE.Vector3(.68,.22,0),new THREE.Vector3(.68,-.22,0),new THREE.Vector3(.62,-.28,0),new THREE.Vector3(-.62,-.28,0),new THREE.Vector3(-.68,-.22,0),new THREE.Vector3(-.68,.22,0)];
   add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tubePts,true),80,.016,8,true),glowMat('#4de8ff','#22e6ff',2.4),0,1.95,.055);
   for(const x of [-.5,.5]){add(new THREE.CylinderGeometry(.014,.014,.24,8),material('#8b8f91',.3,.85),x,2.41,0);sphere(.04,'#c9a35a',x,2.53,0,12,.25)}
   halo(0,1.95,.12,1.9,'#ff5cae');
  }else if(id==='track-spotlights'){
   const steel=material('#2a2f33',.28,.85);for(const x of [-.55,0,.55])add(new THREE.CylinderGeometry(.012,.012,.28,8),material('#8d9296',.3,.85),x,2.55,0);
   add(new THREE.BoxGeometry(1.65,.075,.11),steel,0,2.38,0);add(new THREE.BoxGeometry(1.55,.03,.05),material('#c9a35a',.26,.85),0,2.33,0);
   const lensMap=paint((c,w,h)=>{const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);g.addColorStop(0,'#fffbe6');g.addColorStop(.35,'#ffe29a');g.addColorStop(1,'#ffb238');c.fillStyle=g;c.fillRect(0,0,w,h)},128,128);
   for(let i=0;i<3;i++){const x=-.52+i*.52;
    add(new THREE.CylinderGeometry(.03,.03,.14,12),steel,x,2.28,0);
    const head=new THREE.Group();head.position.set(x,2.16,.04);head.rotation.x=.62;head.rotation.z=(i-1)*.22;root.add(head);
    add(new THREE.CylinderGeometry(.11,.15,.26,24),material('#383f44',.3,.75),0,0,0,head);add(new THREE.CylinderGeometry(.155,.155,.03,24),material('#c9a35a',.24,.85),0,-.12,0,head);
    const lens=add(new THREE.CircleGeometry(.125,24),glowMat('#fff3cf','#ffca66',2.4,lensMap),0,-.14,0,head);lens.rotation.x=Math.PI/2;
    const cone=new THREE.Mesh(new THREE.ConeGeometry(.38,.85,24,1,true),new THREE.MeshBasicMaterial({color:'#ffe1a0',transparent:true,opacity:.13,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));cone.position.set(0,-.56,0);head.add(cone);
    halo(x,1.98,.32,.65,'#ffd27a');
   }
  }else if(id==='arc-floor-lamp'){
   add(new THREE.CylinderGeometry(.26,.30,.09,48),physical('#e7e2d8',.28,.05,.65),0,.045,0);add(new THREE.TorusGeometry(.27,.02,10,48),material('#b98d4f',.28,.82),0,.10,0).rotation.x=Math.PI/2;
   const chrome=material('#cfd4d6',.16,.92);const arcPts=[new THREE.Vector3(0,.08,0),new THREE.Vector3(0,.9,0),new THREE.Vector3(0,1.7,0),new THREE.Vector3(.16,2.1,0),new THREE.Vector3(.5,2.28,0),new THREE.Vector3(.84,2.14,0),new THREE.Vector3(.95,1.9,0)];
   add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts),80,.032,12,false),chrome);
   add(new THREE.CylinderGeometry(.012,.012,.4,8),material('#2f3436',.5),.95,1.71,0);
   const linenMap=paint((c,w,h)=>{c.fillStyle='#f3e6ca';c.fillRect(0,0,w,h);c.strokeStyle='rgba(180,150,100,.25)';c.lineWidth=1;for(let x=0;x<w;x+=8){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()}for(let y=0;y<h;y+=8){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}c.fillStyle='rgba(255,255,255,.35)';c.fillRect(0,0,w,h*.25)},256,256);
   add(new THREE.CylinderGeometry(.23,.30,.30,48,1,true),new THREE.MeshStandardMaterial({map:linenMap,color:'#fff2d6',emissive:'#ffc15e',emissiveMap:linenMap,emissiveIntensity:1.15,roughness:.75,side:THREE.DoubleSide}),.95,1.36,0);
   add(new THREE.TorusGeometry(.23,.015,8,48),material('#b98d4f',.25,.82),.95,1.51,0).rotation.x=Math.PI/2;add(new THREE.TorusGeometry(.30,.015,8,48),material('#b98d4f',.25,.82),.95,1.21,0).rotation.x=Math.PI/2;
   add(new THREE.SphereGeometry(.09,20,16),glowMat('#fff5d6','#ffc86b',2.1),.95,1.34,0);halo(.95,1.34,0,.85,'#ffcf7a');
  }else if(id==='glowing-wall-sign'){
   box(1.62,.78,.08,'#2f3a35',0,1.72,0,.3,.55);box(1.7,.86,.04,'#c9a35a',0,1.72,-.025,.25,.85);
   const signMap=paint((c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#fff9e8');g.addColorStop(1,'#ffe8b8');c.fillStyle=g;c.fillRect(0,0,w,h);c.fillStyle='#2c8a5e';c.beginPath();c.ellipse(116,250,66,150,-.5,0,Math.PI*2);c.fill();c.fillStyle='#1f6f4a';c.beginPath();c.ellipse(112,250,22,110,-.5,0,Math.PI*2);c.fill();c.fillStyle='#d23b2f';c.font='900 150px Georgia';c.textAlign='left';c.textBaseline='middle';c.fillText('FRESH',220,185);c.fillStyle='#176b58';c.font='900 112px Georgia';c.fillText('MARKET',220,315);c.fillStyle='#b07825';c.font='700 42px Arial';c.fillText('DAILY • LOCAL • FRESH',226,420);c.strokeStyle='#176b58';c.lineWidth=14;c.strokeRect(22,22,w-44,h-44)},1024,512);
   add(new THREE.PlaneGeometry(1.5,.66),new THREE.MeshStandardMaterial({map:signMap,emissive:'#fff2cf',emissiveMap:signMap,emissiveIntensity:1.15,roughness:.34,metalness:.02}),0,1.72,.044);
   for(const x of [-.62,.62])sphere(.03,'#d9b56c',x,2.18,.02,12,.25);box(1.2,.05,.12,'#2f3a35',0,1.28,.02,.35,.5);halo(0,1.72,.1,1.4,'#ffe2a0');
  }else if(id==='cluster-pendant-lamps'){
   add(new THREE.CylinderGeometry(.22,.26,.05,32),material('#2f3439',.3,.7),0,2.5,0);add(new THREE.TorusGeometry(.22,.018,8,32),material('#c9a35a',.24,.85),0,2.47,0).rotation.x=Math.PI/2;
   const glassMap=paint((c,w,h)=>{const g=c.createRadialGradient(w*.4,h*.35,0,w*.5,h*.5,w*.62);g.addColorStop(0,'#fff7df');g.addColorStop(.45,'#ffd58a');g.addColorStop(.8,'#e08f43');g.addColorStop(1,'#8a4a22');c.fillStyle=g;c.fillRect(0,0,w,h);c.strokeStyle='rgba(255,255,255,.28)';c.lineWidth=4;for(let i=0;i<7;i++){c.beginPath();c.moveTo(w*.5,h*.1);c.quadraticCurveTo(w*.12+i*w*.13,h*.5,w*.5,h*.9);c.stroke()}c.strokeStyle='rgba(120,60,20,.35)';c.lineWidth=6;c.beginPath();c.moveTo(w*.5,h*.16);c.lineTo(w*.5,h*.88);c.stroke()},256,256);
   const spots=[[-.5,1.28],[.06,1.52],[.52,1.12]];
   for(let i=0;i<spots.length;i++){const [x,y]=spots[i],socketTop=y+.24,len=2.475-socketTop;
    add(new THREE.CylinderGeometry(.012,.012,len,8),material('#2d3336',.45),x,socketTop+len/2,0);
    add(new THREE.CylinderGeometry(.07,.09,.14,20),material('#c9a35a',.24,.86),x,y+.17,0);add(new THREE.TorusGeometry(.075,.015,8,24),material('#8a6a36',.3,.8),x,y+.11,0).rotation.x=Math.PI/2;
    const globe=add(new THREE.SphereGeometry(.21,32,24),glowMat('#ffffff','#ffbf5e',1.65,glassMap),x,y,0);globe.scale.y=1.08;
    add(new THREE.TorusGeometry(.07,.016,8,20),glowMat('#fff2c4','#fff0b0',2.6),x,y,.02).rotation.y=Math.PI/2;halo(x,y,.08,.75,'#ffcb70');
   }
  }else if(id==='crystal-chandelier'){
   add(new THREE.CylinderGeometry(.15,.2,.06,32),material('#2f3439',.3,.75),0,2.55,0);const gold=material('#d4ad68',.22,.9);
   for(let i=0;i<6;i++){const link=add(new THREE.TorusGeometry(.035,.011,8,16),gold,0,2.48-i*.075,0);link.rotation.y=i%2?Math.PI/2:0}
   add(new THREE.CylinderGeometry(.035,.045,.5,16),gold,0,2,0);
   const crystalMat=new THREE.MeshPhysicalMaterial({color:'#fff6dd',roughness:.06,metalness:.08,clearcoat:1,clearcoatRoughness:.05,transparent:true,opacity:.9,emissive:'#ffe6a8',emissiveIntensity:.5});const crystalMat2=glowMat('#fff4cf','#ffcf7a',1.4);
   for(const [r,y,n] of [[.42,1.78,10],[.27,1.55,7]] as const){add(new THREE.TorusGeometry(r,.028,10,64),gold,0,y,0).rotation.x=Math.PI/2;add(new THREE.CylinderGeometry(r*.55,r*.55,.02,48),gold,0,y+.02,0);
    for(let i=0;i<n;i++){const a=i*Math.PI*2/n,x=Math.cos(a)*r,z=Math.sin(a)*r;add(new THREE.CylinderGeometry(.045,.055,.07,14),gold,x,y+.055,z);add(new THREE.SphereGeometry(.048,16,12),crystalMat2,x,y+.135,z).scale.set(1,1.35,1);halo(x,y+.14,z,.42,'#ffd58a');const drop=add(new THREE.OctahedronGeometry(.055,0),crystalMat,x,y-.11,z);drop.scale.set(.75,1.8,.75);add(new THREE.SphereGeometry(.02,10,8),glowMat('#fff5d6','#ffd27a',1.5),x,y-.04,z)}}
   const centre=add(new THREE.OctahedronGeometry(.13,0),crystalMat,0,1.36,0);centre.scale.set(.8,1.9,.8);add(new THREE.CylinderGeometry(.012,.012,.18,8),gold,0,1.5,0);
   halo(0,1.6,0,1.5,'#ffd88f');halo(0,1.85,0,1.9,'#ffe1a3');
  }else if(id==='wall-sconce-light'){
   box(.36,.52,.06,'#2f3a35',0,1.9,0,.32,.55);box(.30,.44,.03,'#c9a35a',0,1.9,.03,.25,.85);
   add(new THREE.CylinderGeometry(.035,.045,.18,16),material('#c9a35a',.24,.86),0,1.88,.14);
   const glass=add(new THREE.SphereGeometry(.19,32,24),glowMat('#fff4d2','#ffd27a',2.4,wallLampMap),0,1.88,.3);glass.scale.set(1,1.25,.85);
   add(new THREE.CylinderGeometry(.20,.16,.05,24),material('#c9a35a',.24,.86),0,2.12,.3);add(new THREE.CylinderGeometry(.16,.11,.05,24),material('#c9a35a',.24,.86),0,1.64,.3);
   halo(0,1.88,.44,1.25,'#ffd58a');
  }else if(id==='twin-wall-sconce'){
   box(.94,.5,.06,'#2f3a35',0,1.95,0,.32,.55);box(.88,.44,.03,'#c9a35a',0,1.95,.03,.25,.85);
   for(const x of [-.34,.34]){
    add(new THREE.CylinderGeometry(.03,.04,.22,14),material('#c9a35a',.24,.86),x,1.92,.14);add(new THREE.CylinderGeometry(.03,.03,.14,12),material('#c9a35a',.24,.86),x,1.92,.24).rotation.x=Math.PI/2;
    const glass=add(new THREE.SphereGeometry(.17,28,20),glowMat('#fff4d2','#ffd27a',2.6,wallLampMap),x,1.92,.4);glass.scale.set(1,1.3,.85);
    add(new THREE.CylinderGeometry(.18,.14,.05,20),material('#c9a35a',.24,.86),x,2.14,.4);add(new THREE.CylinderGeometry(.14,.09,.05,20),material('#c9a35a',.24,.86),x,1.7,.4);
    halo(x,1.92,.52,1.1,'#ffd58a');
   }
  }else if(id==='triple-wall-sconce'){
   box(1.4,.5,.06,'#2f3a35',0,1.95,0,.32,.55);box(1.34,.44,.03,'#c9a35a',0,1.95,.03,.25,.85);
   for(const x of [-.46,0,.46]){
    add(new THREE.CylinderGeometry(.03,.04,.22,14),material('#c9a35a',.24,.86),x,1.92,.14);add(new THREE.CylinderGeometry(.03,.03,.14,12),material('#c9a35a',.24,.86),x,1.92,.24).rotation.x=Math.PI/2;
    const glass=add(new THREE.SphereGeometry(.19,28,20),glowMat('#fff4d2','#ffd27a',2.8,wallLampMap),x,1.92,.42);glass.scale.set(1,1.3,.85);
    add(new THREE.CylinderGeometry(.2,.15,.05,20),material('#c9a35a',.24,.86),x,2.16,.42);add(new THREE.CylinderGeometry(.15,.1,.05,20),material('#c9a35a',.24,.86),x,1.68,.42);
    halo(x,1.92,.56,1.25,'#ffd58a');
   }
  }else if(id==='wall-floodlight'){
   box(1.5,.42,.08,'#2a3136',0,2.0,0,.32,.7);box(1.56,.36,.04,'#c9a35a',0,1.74,.02,.25,.85);
   const beam=add(new THREE.BoxGeometry(1.38,.26,.06),glowMat('#fffbe8','#ffe0a0',3.2,wallLampMap),0,2.0,.08);beam.rotation.x=.18;
   for(const x of [-.62,.62])sphere(.04,'#d9b56c',x,2.22,.02,12,.25);
   const flare=new THREE.Mesh(new THREE.PlaneGeometry(1.5,.5),new THREE.MeshBasicMaterial({map:haloMap,color:'#fff0c4',transparent:true,opacity:.5,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));flare.position.set(0,2.0,.16);flare.rotation.x=-.22;root.add(flare);
   halo(0,2.0,.3,2.1,'#ffe2a0');
  }else if(id==='mega-wall-floodlight'){
   box(2.0,.5,.08,'#22292e',0,2.05,0,.3,.75);box(2.06,.44,.04,'#c9a35a',0,1.76,.02,.24,.85);
   for(const y of [1.88,2.22]){
    const lamp=add(new THREE.BoxGeometry(1.86,.26,.06),glowMat('#fffbe8','#ffe6a8',3.4,wallLampMap),0,y,.09);lamp.rotation.x=.2;
    halo(0,y,.26,2.2,'#ffe7b0');
   }
   for(const x of [-.86,.86])sphere(.045,'#d9b56c',x,2.32,.02,12,.25);
   const flare=new THREE.Mesh(new THREE.PlaneGeometry(2.4,.9),new THREE.MeshBasicMaterial({map:haloMap,color:'#fff4d0',transparent:true,opacity:.6,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));flare.position.set(0,2.05,.2);flare.rotation.x=-.2;root.add(flare);
  }
  const decorLightConfig:Record<string,{color:string;intensity:number;distance:number;y:number}>={'floor-lamp':{color:'#ffd27a',intensity:5,distance:9,y:1.55},'pendant-light':{color:'#ffcf7a',intensity:4.6,distance:8.5,y:1.35},'fairy-lights':{color:'#ffe0a0',intensity:3.2,distance:7,y:2},'led-cove-strip':{color:'#bfe9ff',intensity:3.6,distance:7.5,y:.95},'festival-string-lights':{color:'#ffd08a',intensity:3.8,distance:7.5,y:2},'warm-fairy-curtain':{color:'#ffcf7a',intensity:4,distance:7.5,y:1.9},'paper-lantern-string':{color:'#ffb45e',intensity:5.2,distance:9.2,y:1.85},'neon-open-sign':{color:'#ff5cae',intensity:4,distance:7.5,y:1.9},'track-spotlights':{color:'#ffe0a0',intensity:5.2,distance:9.2,y:1.95},'arc-floor-lamp':{color:'#ffcf7a',intensity:5.8,distance:10,y:1.35},'glowing-wall-sign':{color:'#ffe2a0',intensity:4.6,distance:8.5,y:1.7},'cluster-pendant-lamps':{color:'#ffc56b',intensity:6,distance:10,y:1.35},'crystal-chandelier':{color:'#ffd88f',intensity:7,distance:11,y:1.65},'wall-sconce-light':{color:'#ffd58a',intensity:14,distance:17,y:1.88},'twin-wall-sconce':{color:'#ffd58a',intensity:18,distance:19,y:1.92},'triple-wall-sconce':{color:'#ffd995',intensity:22,distance:21,y:1.92},'wall-floodlight':{color:'#ffe2a0',intensity:27,distance:24,y:2.0},'mega-wall-floodlight':{color:'#ffe7b0',intensity:34,distance:28,y:2.05}};
  const lightConfig=decorLightConfig[id];if(lightConfig){const glowMat=new THREE.SpriteMaterial({map:glowTexture(),color:lightConfig.color,transparent:true,opacity:.06,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});const glow=new THREE.Sprite(glowMat);glow.name='decor-glow';glow.position.set(0,lightConfig.y,0);glow.scale.setScalar(Math.min(2.8,lightConfig.distance*.26));root.add(glow)}
  root.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.isMesh){mesh.castShadow=true;mesh.receiveShadow=true;if(mesh.geometry instanceof THREE.BufferGeometry&&mesh.geometry.getAttribute('normal')===undefined)mesh.geometry.computeVertexNormals()}});
  root.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.isMesh){for(const mat of(Array.isArray(mesh.material)?mesh.material:[mesh.material])){const sm=mat as THREE.MeshStandardMaterial;if(sm.emissive&&(sm.emissive.getHex()!==0||sm.emissiveMap)&&sm.userData.baseEmissive===undefined)sm.userData.baseEmissive=sm.emissiveIntensity??1}}})
  root.userData.decorationId=id;
  return root;
 }
 private makeFixtureMesh(id:FixtureId,ghost=false):THREE.Group{const group=new THREE.Group(),add=(w:number,h:number,d:number,color:string,x:number,y:number,z:number)=>{const mesh=box(w,h,d,color);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh};if(id==='shelf'||id==='booktable'||id==='bakerytable'){const brushed=brushedMetalTexture(),wood=woodColorTexture(),woodBump=woodBumpTexture();const frame=new THREE.MeshStandardMaterial({color:'#2f544b',metalness:.64,roughness:.34,bumpMap:brushed,bumpScale:.014,roughnessMap:brushed}),shelfMetal=new THREE.MeshStandardMaterial({color:'#d9ded8',metalness:.55,roughness:.3,bumpMap:brushed,bumpScale:.012,roughnessMap:brushed}),warmWood=new THREE.MeshStandardMaterial({color:'#c99a62',roughness:.52,map:wood,bumpMap:woodBump,bumpScale:.03}),tray=new THREE.MeshStandardMaterial({color:'#f1e5ce',roughness:.46,map:wood,bumpMap:woodBump,bumpScale:.022}),back=new THREE.MeshStandardMaterial({color:'#ece8dd',roughness:.82,bumpMap:paintNoiseTexture(),bumpScale:.01});const addMaterial=(w:number,h:number,d:number,material:THREE.Material,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh};for(const x of [-.79,.79]){addMaterial(.09,1.96,.09,frame,x,.98,-.02);addMaterial(.15,.08,1.18,warmWood,x,.07,0);addMaterial(.10,.08,.10,frame,x,.13,-.50);addMaterial(.12,.06,.12,shelfMetal,x,.035,.02);for(const y of [.28,.86,1.44])addMaterial(.055,.13,.055,frame,x,y,-.42)}addMaterial(1.48,1.70,.045,back,0,1.02,-.53);for(const y of [.27,.85,1.43]){addMaterial(1.5,.07,.98,tray,0,y,0);addMaterial(1.52,.09,.075,frame,0,y+.055,.49);addMaterial(1.42,.035,.018,warmWood,0,y+.108,.535);addMaterial(1.42,.045,.025,back,0,y-.055,.54);addMaterial(1.35,.035,.055,shelfMetal,0,y-.105,-.40);for(const x of [-.55,.55])addMaterial(.055,.12,.10,frame,x,y-.09,-.40);const priceRail=add(1.36,.075,.025,'#f8f5e9',0,y-.005,.548);priceRail.material=new THREE.MeshStandardMaterial({map:priceRailTexture(),roughness:.5})}addMaterial(1.6,.14,.14,frame,0,1.84,.04);addMaterial(1.52,.10,.11,warmWood,0,1.96,.04);const top=this.fixtureLabel(id==='booktable'?'BOOKSHELF':id==='bakerytable'?'BAKERY COUNTER':'MARKET PICKS',id==='booktable'?'READ • LEARN • GROW':id==='bakerytable'?'FRESH BAKED • DAILY':'GROCERIES • DAILY ESSENTIALS',id==='booktable'?'#5b4a8a':id==='bakerytable'?'#a0522d':'#176b58');top.scale.set(1.38,.32,1);top.position.set(0,1.96,.105);group.add(top);const shelfStrip=new THREE.MeshStandardMaterial({color:'#fff6df',emissive:'#ffe0a0',emissiveIntensity:.55,roughness:.36});for(const y of [.27,.85,1.43])addMaterial(1.34,.028,.03,shelfStrip,0,y+.132,.552);for(const x of [-.62,-.22,.22,.62]){add(.03,1.78,.06,'#d4a34d',x,1.03,.56);add(.035,.11,.10,'#b68a4e',x,.12,.04)}for(const z of [-.42,.42])addMaterial(1.45,.035,.035,frame,0,1.78,z)}else if(id==='fridge'){
   const brushed=brushedMetalTexture(),paint=paintNoiseTexture()
   const body=new THREE.MeshPhysicalMaterial({color:'#dce3e9',metalness:.4,roughness:.3,clearcoat:.72,clearcoatRoughness:.19,bumpMap:brushed,bumpScale:.008,roughnessMap:brushed})
   const inner=new THREE.MeshStandardMaterial({color:'#edf3f3',roughness:.5,bumpMap:paint,bumpScale:.008})
   const steel=new THREE.MeshStandardMaterial({color:'#c2cbd2',metalness:.86,roughness:.26,bumpMap:brushed,bumpScale:.012,roughnessMap:brushed})
   const dark=new THREE.MeshStandardMaterial({color:'#202a30',metalness:.22,roughness:.68})
   const gasket=new THREE.MeshStandardMaterial({color:'#182126',roughness:.88})
   const shelfGlass=new THREE.MeshPhysicalMaterial({color:'#eef4f2',metalness:.02,roughness:.18,transparent:true,opacity:.18,depthWrite:false,clearcoat:.85})
   const coolStrip=new THREE.MeshStandardMaterial({color:'#f2fdff',emissive:'#c8f4ff',emissiveIntensity:.65,roughness:.3})
   const doorGlass=new THREE.MeshPhysicalMaterial({color:'#e8f3f0',metalness:.01,roughness:.06,transparent:true,opacity:.08,depthWrite:false,clearcoat:1,clearcoatRoughness:.04,side:THREE.DoubleSide})
   const addMat=(w:number,h:number,d:number,material:THREE.Material,x:number,y:number,z:number,parent=group)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh}
   addMat(1.82,1.78,.09,body,0,.97,-.515)
   addMat(1.82,.10,1.08,body,0,1.89,-.02)
   addMat(1.82,.10,1.08,body,0,.05,-.02)
   addMat(1.78,1.75,.055,inner,0,1.01,-.46)
   addMat(.10,1.78,.88,inner,-.91,1.0,-.02);addMat(.10,1.78,.88,inner,.91,1.0,-.02)
   addMat(1.82,.12,1.08,steel,0,1.91,-.02);addMat(1.82,.11,1.08,dark,0,.10,-.02)
   for(const y of [.38,.87,1.36]){
    addMat(1.70,.025,.78,shelfGlass,0,y,-.015)
    addMat(1.56,.022,.03,coolStrip,0,y+.17,-.43)
    addMat(1.73,.03,.045,steel,0,y+.035,.365)
    addMat(1.68,.018,.045,dark,0,y-.02,-.395)
   }
   const interiorLightMarker=new THREE.Object3D();interiorLightMarker.name='fridge-interior-light';group.add(interiorLightMarker)
   for(const x of [-.72,.72])for(const z of [-.36,.36]){const foot=new THREE.Mesh(new THREE.CylinderGeometry(.075,.09,.12,12),dark);foot.position.set(x,.035,z);foot.castShadow=true;group.add(foot)}
   addMat(1.72,.16,.045,dark,0,.23,.535)
   for(let i=0;i<13;i++)addMat(.025,.105,.018,steel,-.66+i*.11,.23,.566)
   const header=add(1.88,.15,.08,'#bfcbd1',0,1.91,.535);(header.material as THREE.MeshStandardMaterial).metalness=.68;(header.material as THREE.MeshStandardMaterial).roughness=.28
   const label=this.fixtureLabel('FRESH & CHILLED','MILK  •  JUICE  •  DAIRY','#176f75');label.scale.set(1.02,.22,1);label.position.set(-.16,1.93,.584);group.add(label)
   addMat(.28,.13,.025,dark,.72,1.91,.59)
   const tempCanvas=document.createElement('canvas');tempCanvas.width=256;tempCanvas.height=96;const tempContext=tempCanvas.getContext('2d')!;tempContext.fillStyle='#071318';tempContext.fillRect(0,0,256,96);tempContext.fillStyle='#61ffa6';tempContext.font='bold 64px monospace';tempContext.textAlign='center';tempContext.fillText('4°C',128,70)
   const tempTexture=new THREE.CanvasTexture(tempCanvas);tempTexture.colorSpace=THREE.SRGBColorSpace;const tempDisplay=new THREE.Mesh(new THREE.PlaneGeometry(.25,.095),new THREE.MeshStandardMaterial({map:tempTexture,emissive:'#61ffa6',emissiveMap:tempTexture,emissiveIntensity:.7,roughness:.48}));tempDisplay.name='fridge-temperature-display';tempDisplay.position.set(.72,1.91,.607);group.add(tempDisplay)
   const door=new THREE.Group();door.name='fridge-main-door';door.userData.openSign=-1;door.position.set(-.94,.10,.535);group.add(door)
   const doorFrame=new THREE.MeshPhysicalMaterial({color:'#b7c3cb',metalness:.82,roughness:.24,clearcoat:.65,bumpMap:brushed,bumpScale:.01,roughnessMap:brushed})
   const doorWidth=1.86,doorHeight=1.80,doorMid=doorWidth/2
   for(const [w,h,d,x,y,z] of [[doorWidth,.095,.10,doorMid,doorHeight-.047,.025],[doorWidth,.095,.10,doorMid,.047,.025],[.085,doorHeight,.10,.043,doorHeight/2,.025],[.085,doorHeight,.10,doorWidth-.043,doorHeight/2,.025]] as const)addMat(w,h,d,doorFrame,x,y,z,door)
   const pane=addMat(doorWidth-.18,doorHeight-.19,.018,doorGlass,doorMid,doorHeight/2,.035,door);pane.name='fridge-glass-door-pane';pane.castShadow=false
   for(const x of [.10,doorWidth-.10])addMat(.018,doorHeight-.28,.025,gasket,x,doorHeight/2,.013,door)
   const handle=new THREE.Mesh(new THREE.CapsuleGeometry(.025,.34,4,10),steel);handle.name='fridge-door-handle';handle.position.set(doorWidth-.20,1.04,.105);handle.castShadow=true;door.add(handle)
   for(const y of [.84,1.22]){const mount=new THREE.Mesh(new THREE.CylinderGeometry(.033,.033,.055,12),steel);mount.rotation.x=Math.PI/2;mount.position.set(doorWidth-.20,y,.075);door.add(mount)}
   const doorBin=new THREE.MeshPhysicalMaterial({color:'#d9e7e7',metalness:.05,roughness:.19,transparent:true,opacity:.62,depthWrite:false,clearcoat:.8})
   for(const y of [.48,.94,1.40]){addMat(.74,.025,.16,doorBin,1.02,y,-.085,door);addMat(.74,.035,.018,steel,1.02,y+.035,.0,door);for(const x of [.66,1.38])addMat(.025,.12,.16,steel,x,y+.06,-.085,door)}
   for(const x of [-.91,.91])for(const y of [.22,1.72]){const hinge=new THREE.Mesh(new THREE.CylinderGeometry(.04,.04,.15,12),steel);hinge.position.set(x,y,.53);hinge.castShadow=true;group.add(hinge)}
   const kick=add(1.82,.13,.07,'#26373c',0,.18,.555);(kick.material as THREE.MeshStandardMaterial).metalness=.5
   const priceRail=add(1.72,.035,.018,'#dce8df',0,.31,.562);priceRail.userData.priceRail=true;priceRail.material=new THREE.MeshStandardMaterial({map:priceRailTexture(),roughness:.5})}else if(id==='produce'){const woodTex=woodColorTexture(),woodBump=woodBumpTexture();const wood=new THREE.MeshStandardMaterial({color:'#80502f',roughness:.72,map:woodTex,bumpMap:woodBump,bumpScale:.028}),lightWood=new THREE.MeshStandardMaterial({color:'#d5a66e',roughness:.64,map:woodTex,bumpMap:woodBump,bumpScale:.024}),trim=new THREE.MeshStandardMaterial({color:'#68452f',roughness:.7,map:woodTex,bumpMap:woodBump,bumpScale:.02});const addMaterial=(w:number,h:number,d:number,material:THREE.Material,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh};addMaterial(1.62,.50,1.08,wood,0,.30,0);addMaterial(1.72,.09,1.15,lightWood,0,.59,0);for(const x of [-.55,0,.55]){addMaterial(.48,.09,.82,lightWood,x,.70,.03);addMaterial(.45,.08,.04,trim,x,.78,.45);addMaterial(.04,.16,.85,trim,x-.23,.75,.03);addMaterial(.04,.16,.85,trim,x+.23,.75,.03);addMaterial(.42,.025,.72,wood,x,.755,.03)}addMaterial(1.72,.07,.05,trim,0,.68,.58);for(const x of [-.78,.78])for(const z of [-.48,.48])addMaterial(.08,.58,.08,trim,x,.31,z);addMaterial(1.65,.035,.06,lightWood,0,.12,.55);const label=this.fixtureLabel('FRESH PRODUCE','FARM TODAY','#3f7745');label.position.set(0,.91,.60);group.add(label);for(const x of [-.48,0,.48])addMaterial(.035,.24,.035,trim,x,.78,.56);
  }else{
   const brushed=brushedMetalTexture(),woodTex=woodColorTexture(),woodBump=woodBumpTexture();const brass=new THREE.MeshStandardMaterial({color:'#c79b4b',metalness:.78,roughness:.24,bumpMap:brushed,bumpScale:.006,roughnessMap:brushed}),darkBrass=new THREE.MeshStandardMaterial({color:'#73512c',metalness:.72,roughness:.3,bumpMap:brushed,bumpScale:.008,roughnessMap:brushed}),wood=new THREE.MeshStandardMaterial({color:'#392d29',roughness:.34,map:woodTex,bumpMap:woodBump,bumpScale:.02}),velvet=new THREE.MeshStandardMaterial({color:'#174c43',roughness:.72,bumpMap:paintNoiseTexture(),bumpScale:.012}),cream=new THREE.MeshStandardMaterial({color:'#f0dfbd',roughness:.58})
   const base=new THREE.Mesh(new THREE.CylinderGeometry(.70,.76,.16,48),wood);base.position.y=.09;base.castShadow=true;group.add(base)
   const baseTrim=new THREE.Mesh(new THREE.TorusGeometry(.68,.025,10,48),brass);baseTrim.rotation.x=Math.PI/2;baseTrim.position.y=.16;group.add(baseTrim)
   const foot=new THREE.Mesh(new THREE.CylinderGeometry(.22,.28,.16,32),darkBrass);foot.position.y=.22;group.add(foot)
   const pole=new THREE.Mesh(new THREE.CylinderGeometry(.075,.105,1.92,24),brass);pole.position.y=1.19;pole.castShadow=true;group.add(pole)
   for(const y of [.48,1.03,1.58]){
    const collar=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,.075,24),darkBrass);collar.position.y=y;group.add(collar)
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.57,.035,10,48),brass);ring.rotation.x=Math.PI/2;ring.position.y=y+.06;ring.castShadow=true;group.add(ring)
    for(let i=0;i<5;i++){const angle=i*Math.PI*2/5,peg=new THREE.Group();peg.position.set(Math.cos(angle)*.48,y+.08,Math.sin(angle)*.48);peg.rotation.y=-angle;const stem=new THREE.Mesh(new THREE.CylinderGeometry(.025,.035,.13,10),darkBrass);stem.position.y=.065;peg.add(stem);const tip=new THREE.Mesh(new THREE.SphereGeometry(.052,12,10),brass);tip.position.y=.135;peg.add(tip);group.add(peg)}
   }
   const crown=new THREE.Mesh(new THREE.SphereGeometry(.14,20,16),brass);crown.position.y=2.19;group.add(crown)
   const cap=new THREE.Mesh(new THREE.CylinderGeometry(.16,.12,.10,24),darkBrass);cap.position.y=2.29;group.add(cap)
   const plaque=new THREE.Mesh(new THREE.BoxGeometry(1.05,.34,.055),velvet);plaque.position.set(0,2.02,.58);group.add(plaque)
   const plaqueTrim=new THREE.Mesh(new THREE.BoxGeometry(1.09,.38,.035),brass);plaqueTrim.position.set(0,2.02,.55);group.add(plaqueTrim);plaqueTrim.renderOrder=1;plaque.position.z=.585
   const sign=this.fixtureLabel('HATS & CAPS','STYLE YOUR EVERYDAY','#174c43');sign.scale.set(.98,.28,1);sign.position.set(0,2.02,.612);group.add(sign)
   for(const y of [.40,.95,1.50]){const accent=new THREE.Mesh(new THREE.TorusGeometry(.62,.012,6,48),cream);accent.rotation.x=Math.PI/2;accent.position.y=y;group.add(accent)}
  }group.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.isMesh){for(const mat of(Array.isArray(mesh.material)?mesh.material:[mesh.material])){const sm=mat as THREE.MeshStandardMaterial;if(sm.emissive&&(sm.emissive.getHex()!==0||sm.emissiveMap)&&sm.userData.baseEmissive===undefined){sm.userData.baseEmissive=sm.emissiveIntensity??1;sm.userData.baseEmissiveColor=sm.emissive.getHex()}}}});
  // Merge the static frame parts of each fixture; animated fridge door parts stay separate.
  bakeStaticGroup(group,{skip:mesh=>{for(let node:THREE.Object3D|null=mesh.parent;node;node=node.parent)if(node.name.endsWith('-door'))return true;return false}});
  if(ghost)group.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh,original=mesh.material as THREE.MeshStandardMaterial;const material=original.clone();material.transparent=true;material.opacity=.48;material.depthWrite=false;material.emissive.set('#6bd39a');material.emissiveIntensity=.22;mesh.material=material}});return group}
 private fridgeDoorOpen(fixture:PlacedFixture):boolean{const overrideUntil=Number(fixture.mesh.userData.fridgeOverrideUntil??0);if(this.t<overrideUntil)return!!fixture.mesh.userData.fridgeOpen;return this.shoppers.some(shopper=>shopper.phase==='shop'&&shopper.shoppingPlan[shopper.shoppingIndex]?.fixture===fixture&&shopper.root.position.distanceTo(shopper.target)<1.35)}
 private updateFridgeDoors(dt:number):void{for(const fixture of [...this.fixtures,...this.houseFixtures]){if(fixture.id!=='fridge')continue;const open=this.fridgeDoorOpen(fixture);for(const door of fixture.mesh.children){if(!door.name.startsWith('fridge-')||!door.name.endsWith('-door'))continue;const target=(door.userData.openSign as number)*(open?.92:0);door.rotation.y+= (target-door.rotation.y)*(1-Math.exp(-8*dt))}}}
 private addPlacedFixture(id:FixtureId,x:number,z:number,yaw:number,mesh=this.makeFixtureMesh(id),displayCount=0,displayedProducts:DisplayedProduct[]=[],house=false,upper=this.upstairs):PlacedFixture{const def=fixtureCatalog.find(f=>f.id===id)!,isUpper=!house&&upper;mesh.position.set(x,0,z);mesh.rotation.y=yaw;mesh.parent?.remove(mesh);if(house)this.houseGroup.add(mesh);else if(isUpper){this.ensureFirstFloor();(this.firstFloor??this.scene).add(mesh)}else this.scene.add(mesh);this.applyFixtureNightLighting(mesh);const fixture:PlacedFixture={id,name:def.name,mesh,x,z,yaw,displayCount,displayedProducts,house,upper:isUpper};if(house)this.houseFixtures.push(fixture);else this.fixtures.push(fixture);const rotated=Math.abs(Math.sin(yaw))>.5;const obstacle={x,z,w:(rotated?def.depth:def.width),d:(rotated?def.width:def.depth)};if(house)this.houseObstacles.push(obstacle);else if(isUpper){this.upstairsObstacles.push(obstacle);this.repathUpperShoppers()}else{this.obstacles.push(obstacle);this.repathShoppers()}return fixture}
 private decorationBlocksPath(id:DecorId):boolean{return ['potted-palm','wooden-bench','mini-fountain','aquarium-table','mascot-statue','round-plant-stand'].includes(id)}
 private decorationMount(id:DecorId):'floor'|'wall'|'ceiling'{
  if(['hanging-ferns','pendant-light','fairy-lights','hanging-bunting','festival-marigold-garland','festival-string-lights','warm-fairy-curtain','paper-lantern-string','track-spotlights','cluster-pendant-lamps','crystal-chandelier'].includes(id))return 'ceiling';
  if(['wall-clock','framed-art','offer-poster','chalkboard-menu','window-decals','neon-open-sign','glowing-wall-sign','wall-sconce-light','twin-wall-sconce','triple-wall-sconce','wall-floodlight','mega-wall-floodlight'].includes(id))return 'wall';
  return 'floor';
 }
 private decorSnap(id:DecorId,x:number,z:number,yaw:number,house=false):{x:number;z:number;yaw:number}{
  const mount=this.decorationMount(id);if(mount==='floor')return{x,z,yaw};
  if(house){
   if(mount==='ceiling')return{x:clamp(x,-5.2,5.2),z:clamp(z,58.9,69.3),yaw};
   const dNorth=Math.abs(z-58.1),dSouth=Math.abs(z-69.9),dLeft=Math.abs(x+5.9),dRight=Math.abs(5.9-x);
   if(dNorth<=dSouth&&dNorth<=dLeft&&dNorth<=dRight)return{x:clamp(x,-5.2,5.2),z:58.1,yaw:0};
   if(dSouth<=dLeft&&dSouth<=dRight)return{x:clamp(x,-5.2,5.2),z:69.9,yaw:Math.PI};
   if(dLeft<=dRight)return{x:-5.9,z:clamp(z,58.9,69.2),yaw:Math.PI/2};
   return{x:5.9,z:clamp(z,58.9,69.2),yaw:-Math.PI/2};
  }
  if(mount==='ceiling')return{x:clamp(x,-14.2,14.2),z:clamp(z,-13.4,12.6),yaw};
  if(id==='window-decals')return{x:clamp(x,-4.4,4.4),z:14.47,yaw:Math.PI};
  const dBack=Math.abs(z+15.325),dLeft=Math.abs(x+15.625),dRight=Math.abs(15.625-x);
  if(dBack<=dLeft&&dBack<=dRight)return{x:clamp(x,-14.3,14.3),z:-15.325,yaw:0};
  if(dLeft<=dRight)return{x:-15.625,z:clamp(z,-13.2,12.2),yaw:Math.PI/2};
  return{x:15.625,z:clamp(z,-13.2,12.2),yaw:-Math.PI/2};
 }
 private placeDecorationMesh(mesh:THREE.Group,id:DecorId,x:number,z:number,yaw:number,house=false):{x:number;z:number;yaw:number}{
  const mount=this.decorationMount(id),snapped=this.decorSnap(id,x,z,yaw,house);
  mesh.position.set(0,0,0);mesh.rotation.set(0,0,0);
  if(house&&mount!=='floor'){
   mesh.rotation.y=snapped.yaw;mesh.updateMatrixWorld(true);const bounds=new THREE.Box3(),part=new THREE.Box3();mesh.traverse(o=>{const m=o as THREE.Mesh;if(!m.isMesh||!m.geometry)return;if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();if(!m.geometry.boundingBox)return;part.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);bounds.union(part)});
   if(mount==='ceiling'){mesh.position.set(snapped.x,3.42-bounds.max.y,snapped.z);return snapped}
   if(snapped.yaw===0)mesh.position.set(snapped.x,0,58.1-bounds.min.z);
   else if(Math.abs(snapped.yaw-Math.PI)<.01)mesh.position.set(snapped.x,0,69.9-bounds.max.z);
   else if(snapped.yaw>0)mesh.position.set(-5.9-bounds.min.x,0,snapped.z);
   else mesh.position.set(5.9-bounds.max.x,0,snapped.z);
   return snapped;
  }
  if(mount==='floor'){mesh.position.set(snapped.x,0,snapped.z);mesh.rotation.y=snapped.yaw;return snapped}
  mesh.rotation.y=snapped.yaw;mesh.updateMatrixWorld(true);const bounds=new THREE.Box3(),part=new THREE.Box3();mesh.traverse(o=>{const m=o as THREE.Mesh;if(!m.isMesh||!m.geometry)return;if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();if(!m.geometry.boundingBox)return;part.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);bounds.union(part)});
  if(mount==='ceiling'){mesh.position.set(snapped.x,6.42-bounds.max.y,snapped.z);return snapped}
  if(id==='window-decals'){mesh.position.set(snapped.x,0,14.47-bounds.max.z);return snapped}
  if(snapped.yaw===0)mesh.position.set(snapped.x,0,-15.325-bounds.min.z);
  else if(snapped.yaw>0)mesh.position.set(-15.625-bounds.min.x,0,snapped.z);
  else mesh.position.set(15.625-bounds.max.x,0,snapped.z);
  return snapped;
 }
 private decorationFootprint(id:DecorId):{w:number;d:number}{if(id==='wooden-bench'||id==='aquarium-table')return{w:1.5,d:.85};if(id==='mini-fountain')return{w:1.35,d:1.35};if(id==='neon-open-sign'||id==='glowing-wall-sign')return{w:1.85,d:.4};if(id==='arc-floor-lamp')return{w:.9,d:.9};if(id==='wall-sconce-light')return{w:.6,d:.45};if(id==='twin-wall-sconce')return{w:1.1,d:.5};if(id==='triple-wall-sconce')return{w:1.6,d:.5};if(id==='wall-floodlight')return{w:1.7,d:.5};if(id==='mega-wall-floodlight')return{w:2.2,d:.5};if(id.includes('rug'))return id==='checkout-runner-rug'?{w:1.2,d:3.3}:{w:1.9,d:1.4};if(['potted-palm','hanging-ferns','mascot-statue','round-plant-stand'].includes(id))return{w:.85,d:.85};return{w:.75,d:.65}}
 private canPlaceDecoration(id:DecorId,x:number,z:number,yaw:number):boolean{
  const house=this.inHouse,mount=this.decorationMount(id),snap=this.decorSnap(id,x,z,yaw,house);x=snap.x;z=snap.z;yaw=snap.yaw;
  const size=this.decorationFootprint(id),rotated=Math.abs(Math.sin(yaw))>.5,w=rotated?size.d:size.w,d=rotated?size.w:size.d;
  const overlaps=(ox:number,oz:number,ow:number,od:number,pad=.12)=>Math.abs(x-ox)<w/2+ow/2+pad&&Math.abs(z-oz)<d/2+od/2+pad;
  if(mount!=='floor')return !this.placedDecor.some(p=>p!==this.previewDecoration&&!!p.house===house&&this.decorationMount(p.id)===mount&&(()=>{const s=this.decorationFootprint(p.id),r=Math.abs(Math.sin(p.yaw))>.5;return overlaps(p.x,p.z,r?s.d:s.w,r?s.w:s.d,.05)})());
  if(house){
   if(Math.abs(x)+w/2>5.9||z-d/2<58.1||z+d/2>69.9)return false;if(Math.hypot(x-this.player.x,z-this.player.z)<Math.max(w,d)/2+.7)return false;
   if(this.houseObstacles.some(o=>overlaps(o.x,o.z,o.w,o.d,.15)))return false;
   if(this.houseFixtures.some(f=>{const def=fixtureCatalog.find(v=>v.id===f.id)!;const r=Math.abs(Math.sin(f.yaw))>.5;return overlaps(f.x,f.z,r?def.depth:def.width,r?def.width:def.depth,.15)}))return false;
   return !this.placedDecor.some(d=>!!d.house&&d!==this.previewDecoration&&(()=>{const s=this.decorationFootprint(d.id),r=Math.abs(Math.sin(d.yaw))>.5;return overlaps(d.x,d.z,r?s.d:s.w,r?s.w:s.d,.12)})());
  }
  if(Math.abs(x)+w/2>13.7||z-d/2< -13.2||z+d/2>12.8)return false;if(Math.hypot(x-this.player.x,z-this.player.z)<Math.max(w,d)/2+.8)return false;
  if(this.obstacles.some(o=>overlaps(o.x,o.z,o.w,o.d,.2)))return false;
  if(this.fixtures.some(f=>{const def=fixtureCatalog.find(v=>v.id===f.id)!;const r=Math.abs(Math.sin(f.yaw))>.5;return overlaps(f.x,f.z,r?def.depth:def.width,r?def.width:def.depth,.2)}))return false;
  if(this.shoppers.some(s=>Math.hypot(s.root.position.x-x,s.root.position.z-z)<Math.max(w,d)/2+.45||Math.hypot(s.target.x-x,s.target.z-z)<Math.max(w,d)/2+.35))return false;
  return !this.placedDecor.some(d=>d!==this.previewDecoration&&(()=>{const s=this.decorationFootprint(d.id),r=Math.abs(Math.sin(d.yaw))>.5;return overlaps(d.x,d.z,r?s.d:s.w,r?s.w:s.d,.12)})());
 }
 private updateDecorationPreview():void{const p=this.previewDecoration;if(!p||!this.carryingDecoration||this.upstairs){if(this.decorationPreviewMarker)this.decorationPreviewMarker.visible=false;return}const dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));p.x=Math.round((this.player.x+dir.x*2.7)*2)/2;p.z=Math.round((this.player.z+dir.z*2.7)*2)/2;p.yaw=Math.round(this.yaw/(Math.PI/2))*(Math.PI/2)+p.rotation;const snapped=this.placeDecorationMesh(p.mesh,p.id,p.x,p.z,p.yaw,this.inHouse);p.x=snapped.x;p.z=snapped.z;p.yaw=snapped.yaw;p.valid=this.canPlaceDecoration(p.id,p.x,p.z,p.yaw);p.mesh.visible=false;const s=this.decorationFootprint(p.id);if(!this.decorationPreviewMarker||this.decorationPreviewMarker.userData.decorId!==p.id){if(this.decorationPreviewMarker)this.scene.remove(this.decorationPreviewMarker);const marker=new THREE.Group();marker.userData.decorId=p.id;const fill=new THREE.Mesh(new THREE.PlaneGeometry(s.w,s.d),new THREE.MeshBasicMaterial({color:'#37cb7b',transparent:true,opacity:.2,depthWrite:false,side:THREE.DoubleSide}));fill.rotation.x=-Math.PI/2;fill.position.y=.025;const outline=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-s.w/2,.045,-s.d/2),new THREE.Vector3(s.w/2,.045,-s.d/2),new THREE.Vector3(s.w/2,.045,s.d/2),new THREE.Vector3(-s.w/2,.045,s.d/2)]),new THREE.LineBasicMaterial({color:'#37cb7b'}));marker.add(fill,outline);this.decorationPreviewMarker=marker;this.scene.add(marker)}const color=p.valid?'#37cb7b':'#ed554c';((this.decorationPreviewMarker.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(color);((this.decorationPreviewMarker.children[1] as THREE.LineLoop).material as THREE.LineBasicMaterial).color.set(color);this.decorationPreviewMarker.position.set(p.x,0,p.z);this.decorationPreviewMarker.rotation.y=p.yaw;this.decorationPreviewMarker.visible=true}
 private placeDecoration():void{this.updateDecorationPreview();const p=this.previewDecoration;if(!p||!p.valid){this.toast('That decoration spot is blocked. Move or rotate until the preview is green.');return}p.mesh.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh){const material=m.material as THREE.MeshStandardMaterial;material.transparent=false;material.opacity=1;material.depthWrite=true;const glow=m.userData.decorEmissive as {color:number;intensity:number}|undefined;material.emissive.setHex(glow?glow.color:0x000000);material.emissiveIntensity=glow?glow.intensity:0;delete m.userData.decorEmissive}});this.placeDecorationMesh(p.mesh,p.id,p.x,p.z,p.yaw);p.mesh.visible=true;if(this.inHouse)this.houseGroup.add(p.mesh);else this.scene.add(p.mesh);this.placedDecor.push({id:p.id,mesh:p.mesh,x:p.x,z:p.z,yaw:p.yaw,house:this.inHouse});this.applyDecorationNightLighting(p.mesh);if(this.decorationBlocksPath(p.id)){const s=this.decorationFootprint(p.id),r=Math.abs(Math.sin(p.yaw))>.5;if(this.inHouse)this.houseObstacles.push({x:p.x,z:p.z,w:r?s.d:s.w,d:r?s.w:s.d});else{this.obstacles.push({x:p.x,z:p.z,w:r?s.d:s.w,d:r?s.w:s.d});this.repathShoppers()}}this.previewDecoration=undefined;this.carryingDecoration=undefined;if(this.decorationPreviewMarker)this.decorationPreviewMarker.visible=false;this.toast(`${decorCatalog.find(d=>d.id===p.id)!.name} placed.`);this.publish()}
 private discardCarriedDecoration():void{const preview=this.previewDecoration;if(!this.carryingDecoration||!preview)return;this.scene.remove(preview.mesh);preview.mesh.traverse(object=>{const mesh=object as THREE.Mesh;if(mesh.isMesh){mesh.geometry.dispose();const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];for(const material of materials)material.dispose()}});this.previewDecoration=undefined;this.carryingDecoration=undefined;if(this.decorationPreviewMarker)this.decorationPreviewMarker.visible=false;this.audio.play('pickup');this.toast(`${decorCatalog.find(d=>d.id===preview.id)?.name??'Decoration'} discarded in the trash. No refund is given.`);this.publish()}
 private pickupDecoration(item:PlacedDecor):void{if(this.carrying||this.carryingFixture||this.carryingDecoration){this.toast('Free your hands before moving a decoration.');return}this.placedDecor=this.placedDecor.filter(d=>d!==item);if(this.decorationBlocksPath(item.id)){if(item.house){const obstacle=this.houseObstacles.findIndex(o=>Math.abs(o.x-item.x)<.001&&Math.abs(o.z-item.z)<.001);if(obstacle>=0)this.houseObstacles.splice(obstacle,1)}else{const obstacle=this.obstacles.findIndex(o=>Math.abs(o.x-item.x)<.001&&Math.abs(o.z-item.z)<.001);if(obstacle>=0)this.obstacles.splice(obstacle,1);this.repathShoppers()}}this.scene.remove(item.mesh);item.mesh.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh){const material=(m.material as THREE.MeshStandardMaterial).clone();m.userData.decorEmissive={color:material.emissive.getHex(),intensity:material.emissiveIntensity};material.transparent=true;material.opacity=.52;material.depthWrite=false;material.emissive.set('#62d99a');material.emissiveIntensity=.18;m.material=material}});this.carryingDecoration=item.id;this.previewDecoration={id:item.id,mesh:item.mesh,x:item.x,z:item.z,yaw:item.yaw,rotation:0,valid:false};this.updateDecorationPreview();this.toast(`Picked up ${decorCatalog.find(d=>d.id===item.id)!.name}. Move, rotate and place it again.`);this.publish()}
 private updateFixturePreview():void{
  const preview=this.previewFixture
  if(!preview||!this.carryingFixture){if(this.fixturePreviewMarker)this.fixturePreviewMarker.visible=false;return}
  const dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw))
  preview.x=Math.round((this.player.x+dir.x*3)*2)/2;preview.z=Math.round((this.player.z+dir.z*3)*2)/2;preview.yaw=Math.round(this.yaw/(Math.PI/2))*(Math.PI/2)+preview.rotation
  preview.valid=this.canPlaceFixture(preview.id,preview.x,preview.z,preview.yaw);preview.mesh.position.set(preview.x,0,preview.z);preview.mesh.rotation.y=preview.yaw;preview.mesh.visible=false
  if(!this.fixturePreviewMarker||this.fixturePreviewMarker.userData.fixtureId!==preview.id){if(this.fixturePreviewMarker)this.scene.remove(this.fixturePreviewMarker);const def=fixtureCatalog.find(f=>f.id===preview.id)!;const marker=new THREE.Group();marker.userData.fixtureId=preview.id;const fill=new THREE.Mesh(new THREE.PlaneGeometry(def.width,def.depth),new THREE.MeshBasicMaterial({color:'#54ca87',transparent:true,opacity:.18,depthWrite:false,side:THREE.DoubleSide}));fill.rotation.x=-Math.PI/2;fill.position.y=.025;const points=[new THREE.Vector3(-def.width/2,.045,-def.depth/2),new THREE.Vector3(def.width/2,.045,-def.depth/2),new THREE.Vector3(def.width/2,.045,def.depth/2),new THREE.Vector3(-def.width/2,.045,def.depth/2)];const outline=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#54ca87',transparent:true,opacity:.96}));marker.add(fill,outline);this.fixturePreviewMarker=marker;this.scene.add(marker)}
  const color=preview.valid?'#37cb7b':'#ed554c';const fill=this.fixturePreviewMarker.children[0] as THREE.Mesh;const fillMaterial=fill.material as THREE.MeshBasicMaterial;fillMaterial.color.set(color);const line=this.fixturePreviewMarker.children[1] as THREE.LineLoop;((line.material as THREE.LineBasicMaterial).color).set(color);this.fixturePreviewMarker.position.set(preview.x,0,preview.z);this.fixturePreviewMarker.rotation.y=preview.yaw;this.fixturePreviewMarker.visible=true
 }

 private releaseHeldItems():void{
  if(this.carrying){const carried=this.carrying,mesh=this.carryMesh??carried.mesh;mesh.parent?.remove(mesh);mesh.visible=true;if(carried.qty===0){mesh.position.set(this.player.x,0,this.player.z);this.scene.add(mesh);this.droppedPackages.push({...carried,mesh})}else{this.deliveries.unshift({...carried,mesh});this.scene.add(mesh);this.positionDeliveryParcels()}this.carrying=undefined;this.carryMesh=undefined;this.carryHands?.parent?.remove(this.carryHands);this.carryHands=undefined}
  const preview=this.previewFixture
  if(preview){this.previewFixture=undefined;this.carryingFixture=undefined;if(this.fixturePreviewMarker)this.fixturePreviewMarker.visible=false;const origin=preview.origin
   if(origin?.kind==='placed'){preview.mesh.visible=true;preview.mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const m=(object as THREE.Mesh).material as THREE.MeshStandardMaterial;m.transparent=false;m.opacity=1;m.depthWrite=true;m.emissive.set('#000000');m.emissiveIntensity=0}});this.addPlacedFixture(preview.id,origin.x,origin.z,origin.yaw,preview.mesh,preview.displayCount,preview.displayedProducts,false,origin.upper===true)}
   else if(origin?.kind==='dropped'){preview.mesh.visible=true;preview.mesh.position.set(origin.x,0,origin.z);preview.mesh.rotation.y=origin.yaw;preview.mesh.parent?.remove(preview.mesh);if(origin.upper){this.ensureFirstFloor();(this.firstFloor??this.scene).add(preview.mesh)}else this.scene.add(preview.mesh);this.droppedFixtures.push({id:preview.id,mesh:preview.mesh,x:origin.x,z:origin.z,yaw:origin.yaw,displayCount:preview.displayCount,displayedProducts:preview.displayedProducts,upper:origin.upper===true})}
   else{this.scene.remove(preview.mesh);this.cash+=fixtureCatalog.find(item=>item.id===preview.id)!.cost}
  }
 }
 private updateThrownPackages(dt:number):void{const step=Math.min(dt,.05);for(const item of [...this.thrownPackages]){item.age+=step;item.velocity.y-=8.5*step;item.mesh.position.addScaledVector(item.velocity,step);if(item.mesh.position.y<0){item.mesh.position.y=0;item.velocity.y=Math.abs(item.velocity.y)*.15;item.velocity.x*=.45;item.velocity.z*=.45}if(item.age>.65&&item.velocity.length()<.35){item.mesh.position.y=0;this.thrownPackages=this.thrownPackages.filter(candidate=>candidate!==item)}}this.updateThrownFixtures(step)}
 private fixturePositionClear(id:FixtureId,x:number,z:number,yaw:number,upper=false):boolean{const def=fixtureCatalog.find(f=>f.id===id)!;const rotated=Math.abs(Math.sin(yaw))>.5,w=rotated?def.depth:def.width,d=rotated?def.width:def.depth
  if(upper){
   if(x-w/2<FIRST_FLOOR.buildMinX||x+w/2>FIRST_FLOOR.buildMaxX||z-d/2<FIRST_FLOOR.buildMinZ||z+d/2>FIRST_FLOOR.buildMaxZ)return false
   const stair=FIRST_FLOOR.stairZone
   if(Math.abs(x-stair.x)<w/2+stair.w/2&&Math.abs(z-stair.z)<d/2+stair.d/2)return false
   return !this.upstairsObstacles.some(o=>Math.abs(x-o.x)<w/2+o.w/2+SHOPPER_FIXTURE_CLEARANCE&&Math.abs(z-o.z)<d/2+o.d/2+SHOPPER_FIXTURE_CLEARANCE)
  }
  if(Math.abs(x)+w/2>14.2||z-d/2< -14.7||z+d/2>13.2)return false;return !this.obstacles.some(o=>Math.abs(x-o.x)<w/2+o.w/2+SHOPPER_FIXTURE_CLEARANCE&&Math.abs(z-o.z)<d/2+o.d/2+SHOPPER_FIXTURE_CLEARANCE)}
 private canPlaceFixture(id:FixtureId,x:number,z:number,yaw:number):boolean{const def=fixtureCatalog.find(f=>f.id===id)!;const rotated=Math.abs(Math.sin(yaw))>.5,w=rotated?def.depth:def.width,d=rotated?def.width:def.depth;if(Math.hypot(x-this.player.x,z-this.player.z)<Math.max(w,d)/2+1.25)return false;const upper=this.upstairs;if(upper&&this.shoppers.some(s=>s.phase==='upstairs'&&Math.hypot(s.root.position.x-x,s.root.position.z-z)<Math.max(w,d)/2+.7))return false;return this.fixturePositionClear(id,x,z,yaw,upper)}
 private findSafeRestoredFixturePosition(id:FixtureId,x:number,z:number,yaw:number,upper=false):{x:number;z:number}{if(this.fixturePositionClear(id,x,z,yaw,upper))return{x,z};for(const radius of [1,2,3,4,5,6,7,8,9])for(let i=0;i<24;i++){const angle=i*Math.PI/12,candidateX=Math.round((x+Math.cos(angle)*radius)*2)/2,candidateZ=Math.round((z+Math.sin(angle)*radius)*2)/2;if(this.fixturePositionClear(id,candidateX,candidateZ,yaw,upper))return{x:candidateX,z:candidateZ}}return{x,z}}
 private placeFixture():void{this.updateFixturePreview();const preview=this.previewFixture;if(!preview||!preview.valid){this.toast('That spot is blocked. Move or turn until the preview is clear, then place it.');return}const {id,mesh,x,z,yaw}=preview;this.previewFixture=undefined;this.carryingFixture=undefined;if(this.fixturePreviewMarker)this.fixturePreviewMarker.visible=false;mesh.visible=true;mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const m=(object as THREE.Mesh).material as THREE.MeshStandardMaterial;m.transparent=false;m.opacity=1;m.depthWrite=true;m.emissive.set('#000000');m.emissiveIntensity=0}});this.addPlacedFixture(id,x,z,yaw,mesh,preview.displayCount,preview.displayedProducts,false,this.upstairs);this.audio.play('pickup');this.toast(`${fixtureCatalog.find(f=>f.id===id)!.name} placed${this.upstairs?' on the second floor':''}. Carry products here to stock it.`);this.publish()}
 private pickupFixture(fixture:PlacedFixture):void{const index=this.fixtures.indexOf(fixture);if(index<0)return;this.fixtures.splice(index,1);const upper=!!fixture.upper,list=upper?this.upstairsObstacles:this.obstacles,obstacle=list.findIndex(o=>o.x===fixture.x&&o.z===fixture.z);if(obstacle>=0)list.splice(obstacle,1);if(upper)this.repathUpperShoppers();else this.repathShoppers();fixture.mesh.parent?.remove(fixture.mesh);fixture.mesh.visible=false;fixture.mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh,material=(mesh.material as THREE.MeshStandardMaterial).clone();material.transparent=true;material.opacity=.48;material.depthWrite=false;material.emissive.set('#6bd39a');material.emissiveIntensity=.22;mesh.material=material}});this.carryingFixture=fixture.id;this.previewFixture={id:fixture.id,mesh:fixture.mesh,x:fixture.x,z:fixture.z,yaw:fixture.yaw,rotation:0,valid:false,displayCount:fixture.displayCount,displayedProducts:fixture.displayedProducts,origin:{kind:'placed',x:fixture.x,z:fixture.z,yaw:fixture.yaw,upper}};this.updateFixturePreview();this.toast(`Picked up ${fixture.name}. Walk it to a clear spot and press PLACE; ROTATE to turn it.`);this.publish()}
 private throwFixture():void{const preview=this.previewFixture;if(!preview)return;const upper=this.upstairs,{id,mesh,yaw,displayCount,displayedProducts}=preview,dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));this.previewFixture=undefined;this.carryingFixture=undefined;if(this.fixturePreviewMarker)this.fixturePreviewMarker.visible=false;mesh.visible=true;mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const material=(object as THREE.Mesh).material as THREE.MeshStandardMaterial;material.transparent=false;material.opacity=1;material.depthWrite=true;material.emissive.set('#000000');material.emissiveIntensity=0}});mesh.parent?.remove(mesh);if(upper){this.ensureFirstFloor();(this.firstFloor??this.scene).add(mesh)}else this.scene.add(mesh);const px=upper?clamp(this.player.x+dir.x*.55,FIRST_FLOOR.buildMinX+1,FIRST_FLOOR.buildMaxX-1):this.player.x+dir.x*.55,pz=upper?clamp(this.player.z+dir.z*.55,FIRST_FLOOR.buildMinZ+1,FIRST_FLOOR.buildMaxZ-1):this.player.z+dir.z*.55;mesh.position.set(px,.45,pz);mesh.rotation.y=yaw;this.thrownFixtures.push({id,mesh,velocity:new THREE.Vector3(dir.x*3.2,1.7,dir.z*3.2),age:0,displayCount,displayedProducts,upper});this.toast(`Tossed ${fixtureCatalog.find(f=>f.id===id)!.name}. Walk up and press SCAN / USE to recover it.`);this.publish()}
 private updateThrownFixtures(step:number):void{for(const item of [...this.thrownFixtures]){item.age+=step;item.velocity.y-=8.5*step;item.mesh.position.addScaledVector(item.velocity,step);if(item.upper){item.mesh.position.x=clamp(item.mesh.position.x,FIRST_FLOOR.buildMinX+.6,FIRST_FLOOR.buildMaxX-.6);item.mesh.position.z=clamp(item.mesh.position.z,FIRST_FLOOR.buildMinZ+.6,FIRST_FLOOR.buildMaxZ-.6)}if(item.mesh.position.y<0){item.mesh.position.y=0;item.velocity.y=Math.abs(item.velocity.y)*.12;item.velocity.x*=.42;item.velocity.z*=.42}if(item.age>.65&&item.velocity.length()<.35){item.mesh.position.y=0;this.droppedFixtures.push({id:item.id,mesh:item.mesh,x:item.mesh.position.x,z:item.mesh.position.z,yaw:item.mesh.rotation.y,displayCount:item.displayCount,displayedProducts:item.displayedProducts,upper:item.upper});this.thrownFixtures=this.thrownFixtures.filter(candidate=>candidate!==item)}}}
 private pickupDroppedFixture(index:number):void{const dropped=this.droppedFixtures.splice(index,1)[0];dropped.mesh.parent?.remove(dropped.mesh);dropped.mesh.visible=false;dropped.mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh,material=(mesh.material as THREE.MeshStandardMaterial).clone();material.transparent=true;material.opacity=.48;material.depthWrite=false;material.emissive.set('#6bd39a');material.emissiveIntensity=.22;mesh.material=material}});this.carryingFixture=dropped.id;this.previewFixture={id:dropped.id,mesh:dropped.mesh,x:dropped.x,z:dropped.z,yaw:dropped.yaw,rotation:0,valid:false,displayCount:dropped.displayCount,displayedProducts:dropped.displayedProducts,origin:{kind:'dropped',x:dropped.x,z:dropped.z,yaw:dropped.yaw,upper:!!dropped.upper}};this.updateFixturePreview();this.toast(`Recovered ${fixtureCatalog.find(f=>f.id===dropped.id)!.name}. Place it anywhere or throw it again.`);this.publish()}
 private fixtureAccepts(fixture:PlacedFixture,p:StockItem):boolean{if(p.category==='Accessories')return fixture.id==='hatstand';if(p.category==='Drinks'||p.category==='Chilled')return fixture.id==='fridge';if(p.category==='Produce')return fixture.id==='produce'||(fixture.id==='shelf'&&!!fixture.house);if(p.category==='Books')return fixture.id==='booktable'||fixture.id==='shelf';if(p.category==='Bakery')return fixture.id==='bakerytable'||fixture.id==='shelf';return fixture.id==='shelf'}
 private nearestFridge():PlacedFixture|undefined{return [...this.fixtures,...this.houseFixtures].filter(f=>f.id==='fridge'&&Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.7).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z))[0]}
 private nearestFixture(product?:StockItem):PlacedFixture|undefined{return [...this.fixtures,...this.houseFixtures].filter(f=>!product||(this.fixtureAccepts(f,product)&&f.displayCount<this.fixtureDisplayCapacity(f.id))).filter(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.5).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z))[0]}
 private makeShopStatusBoard():void{
  const x=13.1,z=12.3
  const foot=box(1.72,.14,.62,'#43554d');foot.position.set(x,.07,z);this.scene.add(foot)
  const post=box(.13,1.45,.13,'#52675d');post.position.set(x,1.0,z);this.scene.add(post)
  const frame=box(2.72,1.18,.16,'#263e38');frame.position.set(x,2.45,z);this.scene.add(frame)
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=240;this.shopBoardContext=canvas.getContext('2d')!;this.shopBoardTexture=new THREE.CanvasTexture(canvas);this.shopBoardTexture.colorSpace=THREE.SRGBColorSpace
  const board=new THREE.Mesh(new THREE.PlaneGeometry(2.48,.94),new THREE.MeshBasicMaterial({map:this.shopBoardTexture,side:THREE.DoubleSide}));board.position.set(x,2.45,z+.091);this.scene.add(board)
  const canopy=box(2.86,.09,.34,'#c39e5d');canopy.position.set(x,3.08,z-.02);this.scene.add(canopy)
  this.obstacles.push({x,z,w:1.72,d:.62})
  this.updateShopStatusBoard()
 }

 private updateShopStatusBoard():void{if(!this.shopBoardContext||!this.shopBoardTexture)return;const ctx=this.shopBoardContext,open=this.shopOpen;ctx.fillStyle=open?'#168252':'#b53632';ctx.fillRect(0,0,640,240);ctx.fillStyle='#fff8e9';ctx.textAlign='center';ctx.font='bold 104px system-ui';ctx.fillText(open?'OPEN':'CLOSED',320,132);ctx.font='bold 24px system-ui';ctx.fillText(open?'USE TO CLOSE  •  SWAGAT':'USE TO OPEN  •  SWAGAT',320,198);this.shopBoardTexture.needsUpdate=true}
 private makeSupplierComputer():void{const desk=box(1.7,.16,.78,'#78583e');desk.position.set(-11,.88,-10.2);this.scene.add(desk);for(const x of [-11.68,-10.32]){const leg=box(.12,.78,.12,'#5c4636');leg.position.set(x,.43,-10.2);this.scene.add(leg)}const monitor=box(.82,.56,.08,'#263c3b');monitor.position.set(-11,1.28,-10.38);this.scene.add(monitor);const screen=box(.69,.42,.025,'#58b8a0');screen.position.set(-11,1.3,-10.33);(screen.material as THREE.MeshStandardMaterial).emissive.set('#176b5b');(screen.material as THREE.MeshStandardMaterial).emissiveIntensity=.5;this.scene.add(screen);const keyboard=box(.62,.045,.25,'#283333');keyboard.position.set(-11,.99,-9.9);this.scene.add(keyboard);this.sign('SUPPLIER COMPUTER','Press USE to order stock',-11,2.18,-10.35,2.5,'#0d6255');this.obstacles.push({x:-11,z:-10.2,w:1.7,d:.8})}
 private loadExteriorEnvironment():void{
  // The paved approach ends at the curb (z=26.5); the road spans z=26.5..38.5.
  // Put the complete house-and-shop row on the far sidewalk, not in the market forecourt.
  const streetShift=20,streetZ=23.05+streetShift
  this.obstacles.push({x:-8.5,z:streetZ,w:6.2,d:5.0},{x:2.9,z:streetZ,w:4.45,d:5.0},{x:7.5,z:streetZ,w:4.45,d:5.0},{x:12.1,z:streetZ,w:4.15,d:5.0})
  const modelUrl=`${import.meta.env.BASE_URL}assets/models/mini-market-street.glb`
  new GLTFLoader().load(modelUrl,g=>{
   g.scene.name='blender-mini-market-street'
   g.scene.position.z=streetShift
       g.scene.traverse(object=>{const mesh=object as THREE.Mesh;if(mesh.isMesh){mesh.castShadow=true;mesh.receiveShadow=true}})
    // Bake the 200+ imported street meshes down to one mesh per material so the city stays cheap.
    bakeStaticGroup(g.scene)
    // Keep every facade aimed toward the road; shift the house, all shops, and street trees together.
    this.scene.add(g.scene)
  },undefined,()=>{})
 }
 private makeDeliveryPoint():void{const x=5.2,z=18.3,pallet=box(6.4,.14,3.3,'#97714d');pallet.position.set(x,.07,z);this.scene.add(pallet);for(let i=0;i<9;i++){const slat=box(.11,.04,3.1,'#b68a5b');slat.position.set(x-2.8+i*.7,.16,z);this.scene.add(slat)}const stripe=new THREE.Mesh(new THREE.PlaneGeometry(6.9,3.8),new THREE.MeshBasicMaterial({color:'#e7bd55',transparent:true,opacity:.12,side:THREE.DoubleSide}));stripe.rotation.x=-Math.PI/2;stripe.position.set(x,.014,z);this.scene.add(stripe);this.obstacles.push({x,z,w:6.4,d:3.3});this.sign('SUPPLIER DELIVERY','Collect openable cartons here',x,2.35,16.52,5.1,'#b66b25');this.loadExteriorEnvironment()}
 private updateEntranceDoors(dt:number):void{const playerAtDoor=this.player.z>12.1&&this.player.z<17.4,active=playerAtDoor||this.shoppers.some(shopper=>shopper.root.position.z>12.1&&shopper.root.position.z<16);const target=active?1:0;this.entranceDoorOpen+=(target-this.entranceDoorOpen)*(1-Math.exp(-7*dt));if(this.entranceDoors[0])this.entranceDoors[0].position.x=-1.02-this.entranceDoorOpen*1.18;if(this.entranceDoors[1])this.entranceDoors[1].position.x=1.02+this.entranceDoorOpen*1.18}
 private makeCheckoutExtras():void{
  for(const lane of [-3.4,3.4]){
   const counterTop=new THREE.Mesh(new THREE.BoxGeometry(3.78,.045,1.12),new THREE.MeshStandardMaterial({map:woodColorTexture(),color:'#e0c49c',roughness:.52}))
   counterTop.name='checkout-counter';counterTop.position.set(lane,1.135,7.3);counterTop.userData.counterLane=lane;counterTop.receiveShadow=true;this.scene.add(counterTop);this.counterMeshes.push(counterTop)
   for(let i=0;i<9;i++){const slat=new THREE.Mesh(new THREE.BoxGeometry(.28,.025,.7),new THREE.MeshStandardMaterial({color:i%2?'#2f3638':'#3c4446',roughness:.62}));slat.position.set(lane-.98+i*.24,1.222,7.15);this.scene.add(slat)}
   for(const z of [6.78,7.52]){const rail=new THREE.Mesh(new THREE.BoxGeometry(2.96,.07,.05),new THREE.MeshStandardMaterial({color:'#8d9698',roughness:.34,metalness:.65}));rail.position.set(lane,1.22,z);this.scene.add(rail)}
   // Bagging area with stand and paper bags.
   const station=new THREE.Group();station.name='bag-station';station.position.set(lane+1.25,0,6.72)
   const standTop=box(.76,.06,.58,'#c9a26f');standTop.position.y=.84;station.add(standTop)
   const standPost=box(.08,.86,.08,'#8a6a45');standPost.position.set(.3,.42,0);station.add(standPost)
   for(let i=0;i<3;i++){const bag=box(.3,.34,.19,'#cf9b57');bag.position.set(i*.03,.17+i*.02,-i*.02);station.add(bag);const fold=box(.31,.02,.2,'#b98744');fold.position.set(i*.03,.345+i*.02,-i*.02);station.add(fold)}
   const bagOpen=box(.3,.34,.19,'#d7a765');bagOpen.position.set(-.05,.17,.16);station.add(bagOpen)
   const openInner=box(.25,.2,.14,'#7b5a3d');openInner.position.set(-.05,.24,.17);station.add(openInner)
   this.scene.add(station);this.bagStations.set(lane,station)
   // Live register screen facing the cashier.
   const canvas=document.createElement('canvas');canvas.width=256;canvas.height=160
   const ctx=canvas.getContext('2d') as unknown as CanvasRenderingContext2D
   const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace
   const display=new THREE.Mesh(new THREE.PlaneGeometry(.32,.26),new THREE.MeshBasicMaterial({map:texture}));display.position.set(lane+1.3,1.28,7.253);display.rotation.y=Math.PI;this.scene.add(display)
   this.registerState.set(lane,{ctx,texture,line:'READY',sub:'Scan items',amount:0,price:0,lastName:'',lastPrice:0})
   this.updateRegisterScreen(lane,'READY',0,0,'Scan items')
   // Live card machine screen.
   const tCanvas=document.createElement('canvas');tCanvas.width=256;tCanvas.height=128
   const tCtx=tCanvas.getContext('2d') as unknown as CanvasRenderingContext2D
   const tTex=new THREE.CanvasTexture(tCanvas);tTex.colorSpace=THREE.SRGBColorSpace
   const tDisplay=new THREE.Mesh(new THREE.PlaneGeometry(.3,.14),new THREE.MeshBasicMaterial({map:tTex}));tDisplay.position.set(lane+1.10,1.372,6.802);tDisplay.rotation.y=Math.PI;this.scene.add(tDisplay)
   this.terminalState.set(lane,{ctx:tCtx,texture:tTex});this.updateTerminalScreen(lane,['READY','₹—'],'#8bffad')
  }
 }
 private updateRegisterScreen(lane:number,line:string,amount:number,price:number,sub:string):void{
  const state=this.registerState.get(lane);if(!state)return
  state.line=line;state.amount=amount;state.sub=sub;state.price=price;if(price>0){state.lastName=line;state.lastPrice=price}
  const ctx=state.ctx
  ctx.fillStyle='#0c2422';ctx.fillRect(0,0,256,160)
  ctx.fillStyle='#8bffad';ctx.font='bold 15px system-ui';ctx.textAlign='center';ctx.fillText('NAMASTE MARKET',128,22)
  ctx.fillStyle='#ffe8b0';ctx.font='bold 20px system-ui';ctx.fillText(line.slice(0,20),128,52)
  ctx.fillStyle='#ffffff';ctx.font='bold 38px system-ui';ctx.fillText(amount>0?`₹${Math.round(amount)}`:'—',128,100)
  ctx.fillStyle='#b9d8bf';ctx.font='13px system-ui';ctx.fillText(sub.slice(0,30),128,138)
  state.texture.needsUpdate=true
 }
 private updateTerminalScreen(lane:number,lines:string[],color='#8bffad'):void{
  const state=this.terminalState.get(lane);if(!state)return
  const ctx=state.ctx;ctx.fillStyle='#061513';ctx.fillRect(0,0,256,128);ctx.textAlign='center';ctx.fillStyle=color
  ctx.font=(lines[0]?.length??0)>10?'bold 26px system-ui':'bold 40px system-ui';ctx.fillText(lines[0]??'',128,54)
  ctx.fillStyle='#d8efe0';ctx.font='bold 30px system-ui';ctx.fillText(lines[1]??'',128,104)
  state.texture.needsUpdate=true
 }
 private openCashierView(lane:number,announce:boolean):void{
  this.cashierView=true;this.cashierLane=lane<0?-3.4:3.4;this.cameraReady=false
  if(announce)this.toast('Cashier view: drag or tap each item across the scanner.')
 }
 closeCashierView():void{if(!this.cashierView)return;this.cashierView=false;this.drag=undefined;this.pendingPayment=undefined;this.cashierLane=null;this.cameraReady=false}
 private raycast(nx:number,ny:number):THREE.Intersection[]{this.camera.updateMatrixWorld();this.raycaster.setFromCamera(new THREE.Vector2(nx,ny),this.camera);return this.raycaster.intersectObjects(this.scene.children,true)}
 private findBeltItem(object:THREE.Object3D):{mesh:THREE.Group;shopper:Shopper}|undefined{
  for(let node:THREE.Object3D|null=object;node;node=node.parent){for(const shopper of this.shoppers){if(shopper.beltProducts.includes(node as THREE.Group))return{mesh:node as THREE.Group,shopper}}}
  return undefined
 }
 private findPaymentMesh(object:THREE.Object3D):Shopper|undefined{
  for(let node:THREE.Object3D|null=object;node;node=node.parent){for(const shopper of this.shoppers){if(shopper.paymentProp===node)return shopper}}
  return undefined
 }
 pointerDown(nx:number,ny:number):void{
  this.pointerStart={x:nx,y:ny};this.pointerMoved=false;this.pendingPayment=undefined
  if(!this.cashierView)return
  for(const hit of this.raycast(nx,ny)){
   const item=this.findBeltItem(hit.object)
   if(item){this.drag={mesh:item.mesh,shopper:item.shopper,lane:item.shopper.lane};return}
   const pay=this.findPaymentMesh(hit.object)
   if(pay){this.pendingPayment=pay;return}
  }
 }
 pointerMove(nx:number,ny:number):void{
  if(!this.drag||!this.cashierView)return
  if(Math.hypot(nx-this.pointerStart.x,ny-this.pointerStart.y)>.016)this.pointerMoved=true
  this.camera.updateMatrixWorld();this.raycaster.setFromCamera(new THREE.Vector2(nx,ny),this.camera)
  const point=new THREE.Vector3()
  if(!this.raycaster.ray.intersectPlane(this.pointerPlane,point))return
  const lane=this.drag.lane
  this.drag.mesh.position.set(clamp(point.x,lane-1.6,lane+1.6),1.28,clamp(point.z,6.35,8.2))
 }
 pointerUp(nx:number,ny:number):void{
  if(!this.cashierView){if(this.pointerMoved)return;for(const hit of this.raycast(nx,ny)){if(this.counterMeshes.includes(hit.object as THREE.Mesh)){const lane=Number(hit.object.userData.counterLane);const customer=this.checkoutCustomer(lane);if(customer&&!customer.checkoutStage)this.beginCheckout(customer);else this.openCashierView(lane,true);return}}return}
  if(this.drag){
   const {mesh,shopper,lane}=this.drag;this.drag=undefined
   if(shopper.checkoutStage==='scanning'&&shopper.beltProducts.includes(mesh)){
    const scanner=new THREE.Vector3(lane-.72,1.3,6.73),over=Math.hypot(mesh.position.x-scanner.x,mesh.position.z-scanner.z)<.78
    if(!this.pointerMoved||over)this.advanceScan(shopper,mesh)
    else{const idx=shopper.beltProducts.indexOf(mesh),col=idx%4,row=Math.floor(idx/4),home=new THREE.Vector3(lane+(col-1)*.55,1.23,7.08+(row%2)*.2);this.checkoutTransfers.push({mesh,from:mesh.position.clone(),to:home,elapsed:0,duration:.24,onComplete:()=>{if(shopper.checkoutStage==='scanning')mesh.position.copy(home)}})}
   }
   return
  }
  if(this.pendingPayment){const shopper=this.pendingPayment;this.pendingPayment=undefined;if(shopper.checkoutStage==='payment'&&!shopper.checkoutSettled)this.takeCustomerPayment();return}
  for(const hit of this.raycast(nx,ny)){const pay=this.findPaymentMesh(hit.object);if(pay&&pay.checkoutStage==='payment'&&!pay.checkoutSettled){this.takeCustomerPayment();return}}
 }
 private updateCheckoutVisuals():void{
  for(const [lane,drawer] of this.cashDrawers){const base=drawer.userData.basePos??(drawer.userData.basePos=drawer.position.clone());const open=this.drawerOpen.get(lane)??0;drawer.position.z=base.z-open*.42;drawer.position.y=base.y+open*.04}
  if(this.lastApproval&&this.t>this.lastApproval.until){this.lastApproval=undefined;this.publish()}
 }
 private makeStoreStairs():void{
  const group=buildStairs(true);group.position.set(FIRST_FLOOR.groundStair.x+.5,0,FIRST_FLOOR.groundStair.z);this.scene.add(group);this.stairsGroup=group
 }
 private ensureFirstFloor():void{
  if(this.firstFloor)return
  const built=buildFirstFloor();this.firstFloor=built.group;this.upstairsObstacles=built.obstacles;this.scene.add(built.group);built.group.visible=true
 }
 private setStairLock(locked:boolean):void{
  if(!this.stairsGroup)return
  const door=this.stairsGroup.getObjectByName('stair-door');if(door)door.rotation.y=locked?0:1.35
  const lock=this.stairsGroup.getObjectByName('stair-lock-light') as THREE.Mesh|undefined
  if(lock){const m=lock.material as THREE.MeshStandardMaterial;m.color.set(locked?'#e0453a':'#3be07a');m.emissive.set(locked?'#e0453a':'#3be07a')}
 }
 unlockFirstFloor():boolean{
  if(this.firstFloorUnlocked)return true
  if(this.cash<FIRST_FLOOR.cost){this.toast(`Second floor door locked. Needs ₹${FIRST_FLOOR.cost.toLocaleString('en-IN')} (you have ₹${this.cash.toLocaleString('en-IN')}).`);this.publish();return false}
  this.cash-=FIRST_FLOOR.cost;this.dayCosts+=FIRST_FLOOR.cost;this.firstFloorUnlocked=true;this.ensureFirstFloor();this.setStairLock(false);this.audio.play('win');this.persistGameState();this.toast(`Second floor permit paid! ₹${FIRST_FLOOR.cost.toLocaleString('en-IN')} paid. The door is open — walk up the stairs.`);this.publish();return true
 }
 private makeVentures():void{
  const parking=buildParkingLot();this.scene.add(parking.group);this.parkingSign=parking.sign;this.parkingBoom=parking.boom;this.parkingLampMats=parking.lamps;this.parkingPoolMats=parking.pools
  const dock=buildLoadingDock();this.scene.add(dock.group);for(const obstacle of dock.obstacles)this.obstacles.push(obstacle)
  if(this.guardSeconds>0)this.ensureGuard()
  this.makePersonalCar()
  this.paintParking()
 }
 private makePersonalCar():void{
  const mesh=buildCarMesh(PERSONAL_CAR_COLOR,{personal:true})
  mesh.name='personal-car';mesh.rotation.order='YXZ'
  const saved=this.savedCar,x=saved?clamp(saved.x,-4900,4900):-9.6,z=saved?clamp(saved.z,-4900,4900):21.2,heading=saved?.heading??0
  mesh.position.set(x,0,z);mesh.rotation.y=heading
  this.scene.add(mesh)
  this.personalCar={mesh,x,z,heading,speed:0,steer:0,pitch:0,roll:0}
 }
 private personalCarBlocks(x:number,z:number):boolean{
  const car=this.personalCar;if(!car||this.driving)return false
  const dx=x-car.x,dz=z-car.z,cos=Math.cos(car.heading),sin=Math.sin(car.heading)
  const lx=dx*cos-dz*sin,lz=dx*sin+dz*cos
  return Math.abs(lx)<1.15&&Math.abs(lz)<2.35
 }
 private playerSpotBlocked(x:number,z:number):boolean{
  if(!(x>-4900&&x<4900&&z>-4900&&z<4900))return true
  if(this.obstacles.some(o=>Math.abs(x-o.x)<o.w/2+.35&&Math.abs(z-o.z)<o.d/2+.35))return true
  if((this.town?.obstaclesNear(x,z,1)??this.townObstacles).some(o=>Math.abs(x-o.x)<o.w/2+.35&&Math.abs(z-o.z)<o.d/2+.35))return true
  if(this.parkedCars.some(car=>car.state==='parked'&&Math.abs(x-car.mesh.position.x)<1.05&&Math.abs(z-car.mesh.position.z)<1.95))return true
  return this.personalCarBlocks(x,z)
 }
 private enterPersonalCar():void{
  const car=this.personalCar;if(!car||this.driving)return
  if(this.carrying||this.carryingFixture||this.carryingDecoration){this.toast('Put down what you carry before driving your car.');return}
  this.driving=true;car.speed=0;car.steer=0
  this.player.set(car.x,0,car.z);this.yaw=car.heading+Math.PI;this.pitch=-.02;this.moveVelocity.set(0,0,0);this.cameraReady=false
  this.carView='COCKPIT'
  this.audio.play('pickup')
  this.toast('You are in your personal car. W / S drive, A / D steer, C changes camera, E to get out.')
  this.publish()
 }
 private exitPersonalCar():void{
  const car=this.personalCar;if(!car||!this.driving)return
  this.driving=false;car.speed=0;car.steer=0;this.moveVelocity.set(0,0,0)
  steerCarWheels(car.mesh,0)
  const cos=Math.cos(car.heading),sin=Math.sin(car.heading)
  let placed=false
  for(const [lx,lz] of [[-1.65,-.15],[1.65,-.15],[-1.65,.9],[1.65,.9]] as [number,number][]){
   const wx=car.x+lx*cos+lz*sin,wz=car.z-lx*sin+lz*cos
   if(!this.playerSpotBlocked(wx,wz)){this.player.set(wx,0,wz);placed=true;break}
  }
  if(!placed)this.player.set(car.x,0,car.z)
  this.avatarYaw=car.heading;this.pitch=-.06;this.cameraReady=false
  this.toast('You stepped out of your car.');this.publish()
 }
 private carBlocked(x:number,z:number):boolean{
  if(x<-4900||x>4900||z<-4900||z>4900)return true
  if(Math.abs(x)<16.2&&z<18.0)return true
  const r=1.35
  if(this.obstacles.some(o=>Math.abs(x-o.x)<o.w/2+r&&Math.abs(z-o.z)<o.d/2+r))return true
  if((this.town?.obstaclesNear(x,z,2)??this.townObstacles).some(o=>Math.abs(x-o.x)<o.w/2+r&&Math.abs(z-o.z)<o.d/2+r))return true
  for(const other of this.parkedCars){
   if(other.state==='out')continue
   const px=other.mesh.position.x,pz=other.mesh.position.z
   if(Math.abs(x-px)<1.8&&Math.abs(z-pz)<3.1)return true
  }
  return false
 }
 private updateDriving(dt:number,move:{x:number;y:number}):void{
  const car=this.personalCar;if(!car)return
  const throttle=clamp(move.y,-1,1),steerIn=clamp(move.x,-1,1),handbrake=this.input.held('sprint'),prevSpeed=car.speed
  const target=throttle>0.05?15*throttle:throttle<-0.05?5.5*throttle:0
  const sameWay=car.speed===0||Math.sign(target)===Math.sign(car.speed)
  if(handbrake){const decel=14*dt;car.speed=Math.abs(car.speed)<=decel?0:car.speed-Math.sign(car.speed)*decel}
  else if(target===0){const decel=4.2*dt;car.speed=Math.abs(car.speed)<=decel?0:car.speed-Math.sign(car.speed)*decel}
  else{const rate=(sameWay?(target>0?7.5:5.2):18)*dt;car.speed+=clamp(target-car.speed,-rate,rate)}
  const maxSteer=0.62/(1+Math.abs(car.speed)*0.075)
  car.steer+=(steerIn*maxSteer-car.steer)*(1-Math.exp(-9*dt))
  const yawDelta=(Math.abs(car.speed)>.05?car.speed/2.68*Math.tan(car.steer):0)*dt
  if(yawDelta){car.heading+=yawDelta;this.yaw+=yawDelta}
  const base=car.heading+Math.PI
  const rel=clamp(Math.atan2(Math.sin(this.yaw-base),Math.cos(this.yaw-base)),-2.35,2.35)
  this.yaw=base+rel
  const dx=Math.sin(car.heading)*car.speed*dt,dz=Math.cos(car.heading)*car.speed*dt
  if(this.carBlocked(car.x+dx,car.z+dz)){
   if(dx&&!this.carBlocked(car.x+dx,car.z)){car.x+=dx;car.speed*=.86}
   else if(dz&&!this.carBlocked(car.x,car.z+dz)){car.z+=dz;car.speed*=.86}
   else car.speed=0
  }else{car.x+=dx;car.z+=dz}
  car.mesh.position.set(car.x,0,car.z);car.mesh.rotation.y=car.heading
  const accel=(car.speed-prevSpeed)/Math.max(dt,.0001)
  car.pitch+=(-clamp(accel,-12,12)*.0035-car.pitch)*(1-Math.exp(-5*dt))
  car.roll+=(car.steer*car.speed*.011-car.roll)*(1-Math.exp(-5*dt))
  car.mesh.rotation.x=car.pitch;car.mesh.rotation.z=car.roll
  spinCarWheels(car.mesh,car.speed*dt);steerCarWheels(car.mesh,car.steer)
  this.player.set(car.x,0,car.z);this.moveVelocity.set(0,0,0)
 }
 private parkingSpaces():number{return PARKING_CAPACITY[clamp(this.parkingLevel,1,3)-1]}
 private paintParking():void{if(!this.parkingSign)return;const free=this.parkingSpaces()-this.parkedCars.filter(car=>car.state!=='out').length;if(this.parkingFreeShown===free)return;this.parkingFreeShown=free;paintParkingSign(this.parkingSign,free,this.parkingSpaces())}
 private freeParkingSpot():number{const used=new Set(this.parkedCars.filter(car=>car.state!=='out').map(car=>car.spot));for(let spot=0;spot<this.parkingSpaces();spot++)if(!used.has(spot))return spot;return -1}
 private parkingWalkPoint(spot:number):THREE.Vector3{const column=spot%6;return new THREE.Vector3(PARKING.bayX(column)+(column<5?1.38:-1.38),0,PARKING.aisleZ)}
 private releaseShopperFromCar(car:ParkedCar):void{
  for(const [shopper,owned] of this.shopperCars){if(owned!==car||shopper.phase!=='arriving')continue;const stand=this.parkingWalkPoint(car.spot);shopper.root.position.set(stand.x,0,stand.z);shopper.root.visible=true;shopper.phase='to-store';shopper.parkPath=[new THREE.Vector3(13.8,0,PARKING.aisleZ),new THREE.Vector3(9.2,0,15.5),new THREE.Vector3(0,0,15.2)];shopper.parkIndex=0;shopper.path=[];shopper.target.copy(shopper.parkPath[0]);shopper.blockedTimer=0;shopper.progressTimer=0;shopper.lastGoalDistance=Infinity;shopper.velocity.set(0,0,0);return}
 }
 private updateParkingWalk(c:Shopper,dt:number):void{
  const path=c.parkPath??[],mesh=c.root,speed=c.phase==='to-store'?2.4:Math.max(2.3,c.profile.walkSpeed*1.35)
  let wp=path[c.parkIndex??0]
  while(wp){
   const dx=wp.x-mesh.position.x,dz=wp.z-mesh.position.z,dist=Math.hypot(dx,dz)
   if(dist<.28){c.parkIndex=(c.parkIndex??0)+1;wp=path[c.parkIndex];continue}
   const step=Math.min(dist,speed*dt);mesh.position.x+=dx/dist*step;mesh.position.z+=dz/dist*step;mesh.rotation.y=Math.atan2(dx,dz)
   c.animationTime+=dt*7.0;this.poseShopperWalk(c,dt)
   c.velocity.set(dx/dist*speed,0,dz/dist*speed);return
  }
  c.velocity.set(0,0,0);this.poseShopperIdle(c,dt)
  if(c.phase==='to-store'){
   c.phase='shop';c.timer=.35;c.progressTimer=0;c.blockedTimer=0;c.lastGoalDistance=Infinity;c.recoveryFailures=0
   const stop=c.shoppingPlan[c.shoppingIndex]??c.shoppingPlan[0],approach=stop?this.getFixtureApproachPoint(stop.fixture,mesh.position):undefined
   if(approach)this.setShopperTarget(c,approach.x,approach.z);else{c.phase='leave';this.sendShopperToExit(c)}
  }else{
   this.releaseShoppingPlan(c);this.scene.remove(c.root)
   for(const item of c.scannedProducts){item.parent?.remove(item);this.disposeProductMesh(item)}
   for(const item of c.basketProducts)this.disposeProductMesh(item)
   this.releaseShopperCar(c);this.shoppers=this.shoppers.filter(shopper=>shopper!==c);this.refreshQueuePositions()
  }
 }
 private giveShopperCar(shopper:Shopper,spot:number):void{
  const row=spot<6?0:1,column=spot%6,x=PARKING.bayX(column),z=PARKING.rowZ[row]
  const mesh=buildCarMesh(randomCarColor());mesh.position.set(PARKING.entryX,0,28.6);mesh.rotation.y=Math.PI;this.scene.add(mesh)
  const path=[new THREE.Vector3(PARKING.entryX,0,23.2),new THREE.Vector3(PARKING.entryX,0,PARKING.aisleZ),new THREE.Vector3(x,0,PARKING.aisleZ),new THREE.Vector3(x,0,z)]
  const car:ParkedCar={mesh,spot,state:'in',path,pathIndex:0,speed:6};this.parkedCars.push(car);this.shopperCars.set(shopper,car);this.paintParking()
 }
 private releaseShopperCar(shopper:Shopper):void{
  const car=this.shopperCars.get(shopper);if(!car)return;this.shopperCars.delete(shopper)
  car.state='out';car.path=[new THREE.Vector3(car.mesh.position.x,0,PARKING.aisleZ),new THREE.Vector3(PARKING.entryX,0,PARKING.aisleZ),new THREE.Vector3(PARKING.entryX,0,28.8)];car.pathIndex=0;car.speed=5.5;this.paintParking()
 }
 expandParking():void{
  if(this.parkingLevel>=3){
   if(this.claimParkingEvent()){this.persistGameState();this.toast(`Parking grand opening reward: +₹${PARKING_EVENT.amount.toLocaleString('en-IN')} added permanently to your cash.`);this.publish()}
   else this.toast('The parking lot is already at full size.')
   return
  }
  const cost=PARKING_UPGRADE_COST[this.parkingLevel]??0
  if(this.cash<cost){this.toast(`Parking expansion costs ₹${cost.toLocaleString('en-IN')}. You have ₹${this.cash.toLocaleString('en-IN')}.`);return}
  this.cash-=cost;this.dayCosts+=cost;this.parkingLevel++;this.paintParking();this.audio.play('win')
  const grandOpening=this.parkingLevel>=3&&this.claimParkingEvent()
  this.toast(`Parking lot expanded to ${this.parkingSpaces()} spaces. More customers can drive in now.${grandOpening?` Grand opening reward: +₹${PARKING_EVENT.amount.toLocaleString('en-IN')} added permanently to your cash.`:''}`);this.persistGameState();this.publish()
 }
 private grantUserCash():void{
  if(!this.storage)return
  let granted=false;try{granted=!!this.storage.getItem(USER_GRANT.key)}catch{}
  if(granted)return
  this.cash+=USER_GRANT.amount
  try{this.storage.setItem(USER_GRANT.key,'permanent')}catch{}
  this.persistGameState();this.toast(`Cash gift: +₹${USER_GRANT.amount.toLocaleString('en-IN')} added to your account. This cash is permanent.`)
 }
 private claimParkingEvent():boolean{
  if(!this.storage)return false
  let claimed=false;try{claimed=!!this.storage.getItem(PARKING_EVENT.key)}catch{}
  if(claimed){this.parkingEvent={endsAt:0,amount:PARKING_EVENT.amount,active:false};return false}
  this.cash+=PARKING_EVENT.amount
  try{this.storage.setItem(PARKING_EVENT.key,'permanent')}catch{}
  this.parkingEvent={endsAt:0,amount:PARKING_EVENT.amount,active:false}
  return true
 }
 private ensureGuard():void{if(this.guardMesh)return;this.guardMesh=this.makeGuardMesh();this.scene.add(this.guardMesh)}
 hireGuard():void{
  if(this.guardSeconds>0){this.toast(`Your security guard is on shift for ${this.formatShift(this.guardSeconds)} more.`);return}
  if(this.cash<SECURITY.guardCost){this.toast(`Renting a security guard for one hour costs ₹${SECURITY.guardCost}.`);return}
  this.cash-=SECURITY.guardCost;this.dayCosts+=SECURITY.guardCost;this.guardSeconds=3600;this.ensureGuard();this.audio.play('pickup');this.toast('Security guard rented for one hour. The guard patrols the aisles and catches suspicious shoppers.');this.publish()
 }
 toggleCctv():void{this.cctvOn=!this.cctvOn;this.toast(this.cctvOn?'CCTV monitoring is ON. Cameras watch the aisles and spot suspicious shoppers.':'CCTV monitoring is OFF.');this.persistGameState();this.publish()}
 private makeGuardMesh():THREE.Group{
  const root=new THREE.Group(),shirt=mat('#243a5a',.62),badge=mat('#f2c94c',.4),skin=mat('#b57a55',.7),cap=mat('#1a2c46',.6),pants=mat('#1f2a36',.7),shoe=mat('#15191c',.6)
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.28,.44,4,12),shirt);torso.position.y=1.04;torso.castShadow=true;root.add(torso)
  const pin=new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.04),badge);pin.position.set(.14,1.24,.25);root.add(pin)
  const head=new THREE.Mesh(new THREE.SphereGeometry(.22,16,12),skin);head.position.y=1.62;head.castShadow=true;root.add(head)
  const hat=new THREE.Mesh(new THREE.CylinderGeometry(.2,.24,.15,14),cap);hat.position.y=1.84;root.add(hat)
  const brim=new THREE.Mesh(new THREE.BoxGeometry(.5,.045,.24),cap);brim.position.set(0,1.76,.17);root.add(brim)
  for(const side of [-1,1]){const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.078,.3,3,9),shirt);arm.position.set(side*.32,1.02,0);root.add(arm);const hand=new THREE.Mesh(new THREE.SphereGeometry(.07,10,8),skin);hand.position.set(side*.32,.79,0);root.add(hand);const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.09,.36,3,10),pants);leg.position.set(side*.13,.36,0);root.add(leg);const foot=new THREE.Mesh(new THREE.BoxGeometry(.16,.09,.26),shoe);foot.position.set(side*.13,.06,.05);root.add(foot)}
  root.position.set(0,0,11.5);root.userData.role='security-guard';return root
 }
 private updateVentures(dt:number):void{
  if(this.guardSeconds>0){
   this.guardSeconds=Math.max(0,this.guardSeconds-dt)
   if(this.guardSeconds===0){if(this.guardMesh){this.scene.remove(this.guardMesh);this.guardMesh=undefined}this.toast('Security guard shift finished. Rent another guard in the store office.')}
   else if(this.guardMesh){this.guardElapsed+=dt;const x=Math.sin(this.guardElapsed*.55)*5.2;this.guardMesh.position.set(x,0,11.5);this.guardMesh.rotation.y=Math.cos(this.guardElapsed*.55)>=0?Math.PI/2:-Math.PI/2
    if(this.thief){this.guardCatch+=dt;if(this.guardCatch>=1.6){this.guardCatch=0;this.stopThief('Your security guard caught the suspicious shopper. Recovered products are back on the shelves.')}}else this.guardCatch=0}
  }
  for(const order of [...this.vanOrders]){
   order.eta-=dt
   if(order.eta<=0){this.vanOrders=this.vanOrders.filter(item=>item!==order);const mesh=buildVanMesh();mesh.position.set(10.4,0,28.4);mesh.rotation.y=Math.PI;this.scene.add(mesh);this.deliveryVans.push({mesh,order,phase:'in',t:0});this.toast(`A delivery van from ${supplierById(order.supplier).name} reached the loading bay with ${order.cartons} carton${order.cartons===1?'':'s'}.`)}
  }
  for(const van of [...this.deliveryVans]){
   van.t+=dt
   if(van.phase==='in'){const progress=Math.min(1,van.t/2.6);van.mesh.position.z=28.4-8.6*progress;van.mesh.rotation.y=Math.PI
    if(progress>=1){this.unloadVan(van.order);van.phase='out';van.t=0}}
   else if(van.t>=2.4){this.scene.remove(van.mesh);this.deliveryVans=this.deliveryVans.filter(item=>item!==van)}
   else{van.mesh.rotation.y=0;van.mesh.position.z=19.8+8.6*Math.min(1,van.t/2.4)}
  }
  for(const car of [...this.parkedCars]){
   if(car.state==='parked')continue
   const target=car.path[car.pathIndex];if(!target)continue
   const dx=target.x-car.mesh.position.x,dz=target.z-car.mesh.position.z,dist=Math.hypot(dx,dz),step=car.speed*dt
   if(dist<=step||dist<.04){car.mesh.position.set(target.x,0,target.z);car.pathIndex++}
   else{car.mesh.position.x+=dx/dist*step;car.mesh.position.z+=dz/dist*step;const heading=Math.atan2(dx,dz);const turn=Math.atan2(Math.sin(heading-car.mesh.rotation.y),Math.cos(heading-car.mesh.rotation.y));car.mesh.rotation.y+=turn*Math.min(1,dt*8);spinCarWheels(car.mesh,step)}
   if(car.pathIndex>=car.path.length){
    if(car.state==='in'){car.state='parked';car.mesh.rotation.y=car.spot<6?Math.PI:0;this.paintParking();this.releaseShopperFromCar(car)}
    else{this.scene.remove(car.mesh);this.parkedCars=this.parkedCars.filter(item=>item!==car);this.paintParking()}
   }
  }
 }
 private unloadVan(order:VanOrder):void{
  const product=products.find(item=>item.id===order.id);if(!product)return
  for(let index=0;index<order.cartons;index++){const parcel=this.makeParcel(product);this.deliveries.push({id:order.id,qty:ITEMS_PER_CARTON,mesh:parcel});this.scene.add(parcel)}
  this.positionDeliveryParcels();this.audio.play('pickup');this.toast(`${product.name} ×${order.cartons} carton${order.cartons===1?'':'s'} unloaded at the loading bay. Carry them to the shelves.`);this.publish()
 }
 private useStairs():void{if(!this.firstFloorUnlocked){this.unlockFirstFloor();return}this.enterFirstFloor()}
 private enterFirstFloor():void{this.ensureFirstFloor();this.upstairs=true;this.inHouse=false;this.houseGroup.visible=false;if(this.firstFloor)this.firstFloor.visible=true;this.player.set(FIRST_FLOOR.topStair.x+.5,0,FIRST_FLOOR.topStair.z+.4);this.yaw=Math.PI/2;this.avatarYaw=-Math.PI/2;this.pitch=-.04;this.moveVelocity.set(0,0,0);this.cameraReady=false;this.audio.play('pickup');this.toast('Welcome to the second floor showroom. Place shelves and stock them here; customers will come up and buy.');this.publish()}
 private exitFirstFloor():void{this.upstairs=false;if(this.firstFloor)this.firstFloor.visible=true;this.player.set(FIRST_FLOOR.groundStair.x-1.2,0,FIRST_FLOOR.groundStair.z);this.yaw=-Math.PI/2;this.avatarYaw=Math.PI/2;this.pitch=-.04;this.moveVelocity.set(0,0,0);this.cameraReady=false;this.toast('Back on the market floor.');this.publish()}
 private interactUpstairs():void{if(Math.hypot(this.player.x-FIRST_FLOOR.topStair.x,this.player.z-FIRST_FLOOR.topStair.z)<2.4){this.exitFirstFloor();return}this.toast('Second floor showroom · place shelves and stock them here. Customers will come up and buy.')}
 private interactUpperFloor():void{
  if(Math.hypot(this.player.x-FIRST_FLOOR.topStair.x,this.player.z-FIRST_FLOOR.topStair.z)<2.4){this.exitFirstFloor();return}
  if(this.carryingFixture){this.placeFixture();return}
  if(this.carryingDecoration){this.toast('Decorations only fit on the market floor. Take it down the stairs to place it.');return}
  if(this.carrying){this.placeCarriedProduct();return}
  const fixture=this.fixtures.filter(f=>f.upper).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z))[0]
  if(fixture&&Math.hypot(this.player.x-fixture.x,this.player.z-fixture.z)<2.5){this.pickupFixture(fixture);return}
  this.interactUpstairs()
 }
 private updateUpstairsShopper(c:Shopper,dt:number):void{
  c.upstairsTimer=(c.upstairsTimer??0)+dt
  if(c.upstairsTimer>34){this.finishUpperShopping(c);return}
  const stop=c.upperStops?.[c.upperIndex??0]
  if(!stop){this.finishUpperShopping(c);return}
  const arrived=Math.hypot(c.root.position.x-c.target.x,c.root.position.z-c.target.z)<=.62&&this.upperSegmentClear(c.root.position,c.target)
  if(arrived){
   c.velocity.set(0,0,0);c.path=[]
   const dx=stop.fixture.x-c.root.position.x,dz=stop.fixture.z-c.root.position.z
   if(Math.hypot(dx,dz)>.05){const heading=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(heading-c.root.rotation.y),Math.cos(heading-c.root.rotation.y));c.root.rotation.y+=turn*(1-Math.exp(-8*dt))}
   c.timer-=dt;this.poseShopperIdle(c,dt);const reach=.5+.5*Math.sin(this.t*3.8);c.arms[0].rotation.x=-.85*reach;c.arms[0].rotation.z=.12
   if(c.timer<=0)this.completeUpperShoppingStop(c)
   return
  }
  if(!c.path.length||c.pathIndex>=c.path.length){
   const approach=this.fixtures.includes(stop.fixture)&&stop.fixture.upper?this.getUpperFixtureApproachPoint(stop.fixture,c.root.position,c):undefined
   if(approach){const route=this.findUpperPath(c.root.position,approach);if(this.upperRouteReaches(route,c.root.position,approach)){c.path=route;c.pathIndex=0;c.target.copy(approach);c.lastGoalDistance=Infinity}}
   if(!c.path.length){this.releaseReservation(stop.id);c.upperIndex=(c.upperIndex??0)+1;if(!this.advanceUpperStop(c))this.finishUpperShopping(c);return}
  }
  if(c.pathIndex>=c.path.length)c.pathIndex=c.path.length-1
  let waypoint=c.path[c.pathIndex]
  if(Math.hypot(waypoint.x-c.root.position.x,waypoint.z-c.root.position.z)<.22&&c.pathIndex<c.path.length-1){c.pathIndex++;c.lastGoalDistance=Infinity;waypoint=c.path[c.pathIndex]}
  let dx=waypoint.x-c.root.position.x,dz=waypoint.z-c.root.position.z,dist=Math.hypot(dx,dz)
  for(const other of this.shoppers){if(other===c||other.phase!=='upstairs')continue;const ox=c.root.position.x-other.root.position.x,oz=c.root.position.z-other.root.position.z,od=Math.hypot(ox,oz);if(od>.001&&od<.72){dx+=ox/od*(.72-od)*1.7;dz+=oz/od*(.72-od)*1.7;dist=Math.hypot(dx,dz)}}
  if(dist>.0001){const speed=c.profile.walkSpeed*.9,step=Math.min(dist,speed*dt),ux=dx/dist,uz=dz/dist,next=new THREE.Vector3(c.root.position.x+ux*step,0,c.root.position.z+uz*step);if(this.upperSegmentClear(c.root.position,next)){c.root.position.copy(next);c.velocity.set(ux*speed,0,uz*speed);const heading=Math.atan2(ux,uz),turn=Math.atan2(Math.sin(heading-c.root.rotation.y),Math.cos(heading-c.root.rotation.y));c.root.rotation.y+=turn*(1-Math.exp(-8*dt));c.animationTime+=dt*5.2;this.poseShopperWalk(c,dt)}else{c.path=[];c.velocity.set(0,0,0)}}else{c.velocity.set(0,0,0)}
 }
 private makeCashierMesh():THREE.Group{const root=new THREE.Group(),shirt=mat('#176b5d',.58),apron=mat('#e9b84e',.42),skin=mat('#bd825c'),hair=mat('#292421'),pants=mat('#34434a'),dark=mat('#243b38');const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.28,.42,4,12),shirt);torso.position.y=1.03;torso.castShadow=true;root.add(torso);const apronFront=new THREE.Mesh(new THREE.BoxGeometry(.38,.52,.055),apron);apronFront.position.set(0,.91,.235);root.add(apronFront);const neck=new THREE.Mesh(new THREE.CylinderGeometry(.08,.09,.14,10),skin);neck.position.y=1.36;root.add(neck);const head=new THREE.Mesh(new THREE.SphereGeometry(.225,16,12),skin);head.position.y=1.59;head.castShadow=true;root.add(head);const cap=new THREE.Mesh(new THREE.SphereGeometry(.23,14,10),hair);cap.scale.y=.44;cap.position.set(0,1.73,-.02);root.add(cap);for(const x of [-.075,.075]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.022,8,6),dark);eye.position.set(x,1.61,.20);root.add(eye)}const badge=new THREE.Mesh(new THREE.BoxGeometry(.14,.12,.025),mat('#fff5d4'));badge.position.set(.11,1.16,.27);root.add(badge);for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(side*.32,1.19,0);const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.08,.28,3,9),shirt);sleeve.position.y=-.2;sleeve.rotation.z=side*.12;arm.add(sleeve);const hand=new THREE.Mesh(new THREE.SphereGeometry(.075,10,8),skin);hand.position.set(0,-.42,.035);arm.add(hand);root.add(arm);const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.095,.34,3,10),pants);leg.position.set(side*.14,.34,0);root.add(leg);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.15,.09,.25),dark);shoe.position.set(side*.14,.07,.06);root.add(shoe)}root.position.set(-3.4,0,6.08);root.userData.role='cashier';return root}
 private sign(title:string,sub:string,x:number,y:number,z:number,w:number,color:string,rotation=0):void{const c=document.createElement('canvas');c.width=768;c.height=256;const ctx=c.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,768,256);ctx.fillStyle='#fff8e9';ctx.font='bold 56px system-ui';ctx.textAlign='center';ctx.fillText(title,384,105,730);ctx.font='30px system-ui';ctx.fillText(sub,384,184,730);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;const m=new THREE.MeshBasicMaterial({map:tex,toneMapped:false,side:THREE.DoubleSide});const sign=new THREE.Mesh(new THREE.PlaneGeometry(w,Math.max(.9,w/3)),m);sign.position.set(x,y,z);sign.rotation.y=rotation;this.scene.add(sign)}
 private makeAvatar():void{const shirt=mat('#155f53'),skin=mat('#bb815e'),hair=mat('#292421'),pants=mat('#39433f');const body=new THREE.Mesh(new THREE.CapsuleGeometry(.27,.42,4,10),shirt);body.position.y=1.02;body.castShadow=true;this.playerMesh.add(body);const neck=new THREE.Mesh(new THREE.CylinderGeometry(.08,.09,.15,10),skin);neck.position.y=1.38;this.playerMesh.add(neck);const head=new THREE.Mesh(new THREE.SphereGeometry(.22,14,12),skin);head.position.y=1.57;head.castShadow=true;this.playerMesh.add(head);const hairCap=new THREE.Mesh(new THREE.SphereGeometry(.225,12,8),hair);hairCap.scale.y=.45;hairCap.position.set(0,1.72,-.015);this.playerMesh.add(hairCap);for(const x of [-.075,.075]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.022,8,6),mat('#252525'));eye.position.set(x,1.59,.198);this.playerMesh.add(eye)}const badge=box(.12,.16,.025,'#f0bd4d');badge.position.set(0,1.14,.27);this.playerMesh.add(badge);for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(side*.31,1.2,0);const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.075,.28,3,8),shirt);sleeve.position.y=-.21;arm.add(sleeve);const hand=new THREE.Mesh(new THREE.SphereGeometry(.07,8,6),skin);hand.position.y=-.43;arm.add(hand);this.playerMesh.add(arm);this.fallbackArms.push(arm);const leg=new THREE.Group();leg.position.set(side*.13,.64,0);const trouser=new THREE.Mesh(new THREE.CapsuleGeometry(.09,.28,3,8),pants);trouser.position.y=-.2;leg.add(trouser);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.16,.09,.26),mat('#342d2a'));shoe.position.set(0,-.4,.06);leg.add(shoe);this.playerMesh.add(leg);this.fallbackLegs.push(leg)}this.scene.add(this.playerMesh)}
}
