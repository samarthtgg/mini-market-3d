import * as THREE from 'three'
import { createShopperProfile, scoreProductForShopper, shopperItemCount, type ShopperProfile } from './customer-ai'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { productCatalog } from './catalog'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import { browserStorage, loadGameSave, writeGameSave } from './persistence'
import type { GameSave, PricingTier, StorageLike } from './persistence'
import { CheckoutQueue } from './queue'
import { CheckoutTransaction, type CheckoutSnapshot, type PaymentMethod } from './checkout'
import { ShopperNavigation } from './shopper-navigation'
import { ShopperSteering } from './shopper-steering'

export type Mode = 'attract' | 'playing' | 'paused'
export type Hint = 'move' | 'look' | 'jump' | 'dash' | 'cores'
export type Compass = { angle: number; distance: number; rise: number }
export type StockItem = { id: string; name: string; category: string; price: number; cost: number; qty: number; max: number; color: string; tier?: PricingTier; form?: 'bag'|'sachet'|'bottle'|'can'|'carton'|'jar'|'tub'|'box'|'loaf'|'produce'|'hat'|'cap'; unit?: string }
export type Snapshot = { day:number; electricityDebt:number; waste:number; shopOpen: boolean; fridgeNearby: boolean; fridgeOpen: boolean; cash: number; revenue: number; served: number; customers: number; staff: number; cashierSeconds: number; reputation: number; entranceDoorOpen: boolean; level: number; camera: string; stock: StockItem[]; order: string; prompt: string; checkout: CheckoutSnapshot | null; cashRevenue: number; cardRevenue: number; mobileRevenue: number; transactionCount: number; transactionHistory: { id: string; method: PaymentMethod; total: number; day: number }[]; computerOpen: boolean; deliveries: { id: string; qty: number }[]; dropped: { id: string; qty: number }[]; carrying: { id: string; qty: number } | null; carryingFixture: string | null; fixtures: { id: string; name: string; cost: number; placed: number }[]; shortage: { id: string; name: string } | null }
type DeliveryPackage = { id: string; qty: number; mesh: THREE.Group }
type FixtureId = 'shelf' | 'fridge' | 'produce' | 'hatstand'
type FixtureDefinition = { id: FixtureId; name: string; cost: number; width: number; depth: number }
type DisplayedProduct = { id: string; mesh: THREE.Group }
type PlacedFixture = { id: FixtureId; name: string; mesh: THREE.Group; x: number; z: number; yaw: number; displayCount: number; displayedProducts: DisplayedProduct[] }
type FixturePreview = { id:FixtureId; mesh:THREE.Group; x:number; z:number; yaw:number; rotation:number; valid:boolean; displayCount:number; displayedProducts:DisplayedProduct[]; origin?:{kind:'placed'|'dropped';x:number;z:number;yaw:number} }
type ShoppingStop = { id: string; fixture: PlacedFixture }
type Shopper = { aiOrder: number; root: THREE.Group; target: THREE.Vector3; path: THREE.Vector3[]; pathIndex: number; phase: 'shop'|'queue'|'leave'; timer: number; basket: THREE.Group; basketProducts: THREE.Group[]; scannedProducts: THREE.Group[]; items: string[]; shoppingPlan: ShoppingStop[]; shoppingIndex: number; scanned: number; checkoutStage?: 'scanning'|'payment'|'change'; paymentMethod?: PaymentMethod; paymentPreference: 'cash'|'card'; paymentTotal?: number; amountPaid?: number; checkoutSettled?: boolean; checkout?: CheckoutTransaction; queueSlot: number; lane: number; arms: THREE.Group[]; legs: THREE.Group[]; animationTime: number; profile: ShopperProfile; head: THREE.Group; child?: THREE.Group; lookTimer: number; lookTarget: number; blockedTimer: number; queueTimer: number; progressTimer: number; recoveryFailures: number; repathCooldown: number; lastGoalDistance: number; avoidanceSide: number; velocity: THREE.Vector3 }
export const products: StockItem[] = productCatalog
const fixtureCatalog: FixtureDefinition[] = [
 {id:'shelf',name:'Grocery shelf',cost:550,width:1.7,depth:1.25},
 {id:'fridge',name:'Display fridge',cost:750,width:2.1,depth:1.2},
 {id:'produce',name:'Produce stand',cost:450,width:1.7,depth:1.15},
 {id:'hatstand',name:'Premium Hat & Cap Stand',cost:680,width:1.55,depth:1.55}
]
const mat=(color:string,roughness=.78)=>new THREE.MeshStandardMaterial({color,roughness})
const box=(w:number,h:number,d:number,color:string)=>new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color))
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
const productLabelCache=new Map<string,THREE.MeshStandardMaterial>()
// Compact aisles are valid; reject only actual fixture overlap plus the original placement margin.
const SHOPPER_FIXTURE_CLEARANCE=.18
const SHOPPER_NAV_RADIUS=.14
export const inPlaceAvatarClips=(clips:THREE.AnimationClip[]):THREE.AnimationClip[]=>clips.map(clip=>{const copy=clip.clone();copy.tracks=copy.tracks.filter(track=>!/^Root\.(position|quaternion|scale)$/.test(track.name));return copy})
export const AVATAR_MODEL_FORWARD_YAW = -Math.PI / 2
export const headingFromVelocity = (x:number,z:number,fallback:number):number=>Math.hypot(x,z)<.001?fallback:Math.atan2(x,z)
export const shouldSuppressVeryHighDemand = (roll:number,isShortageProduct:boolean):boolean=>!isShortageProduct&&roll<.98

export class Game {
 mode:Mode='attract'; reducedMotion=false; cameraMode:'first'|'third'='third'
 readonly scene=new THREE.Scene(); readonly camera=new THREE.PerspectiveCamera(68,1,.1,120)
 private player=new THREE.Vector3(0,0,9); private yaw=0; private avatarYaw=Math.PI; private moveVelocity=new THREE.Vector3(); private fallbackArms:THREE.Group[]=[]; private fallbackLegs:THREE.Group[]=[]; private pitch=-.06; private cameraAim=new THREE.Vector3(); private cameraReady=false; private gaitPhase=0; private t=0; private spawn=5; private shoppers:Shopper[]=[]
 private cash=250; private shopOpen=false; private revenue=0; private cashRevenue=0; private cardRevenue=0; private mobileRevenue=0; private transactionCount=0; private transactionHistory:{id:string;method:PaymentMethod;total:number;day:number}[]=[]; private served=0; private reputation=100; private staff=0; private cashierSeconds=0; private cashierMesh?:THREE.Group; private stockReservations=new Map<string,number>(); private level=1; private activeCustomer:Shopper|null=null; private readonly checkoutQueue=new CheckoutQueue(); private readonly shopperNavigation=new ShopperNavigation(); private readonly shopperSteering:ShopperSteering; private navigationReady=false; private navigationFailure?:string
 private readonly storage:StorageLike|undefined=browserStorage(); private hasLoadedSave=false; private autosaveElapsed=0; private shortageElapsed=0; private shortageProductId?:string
 private readonly basePrices=new Map(products.map(p=>[p.id,p.price])); private readonly priceTiers=new Map<string,PricingTier>(products.map(p=>[p.id,'maintain']))
 private model?:THREE.Group; private avatarMixer?:THREE.AnimationMixer; private idleAction?:THREE.AnimationAction; private walkAction?:THREE.AnimationAction; private activeAction?:THREE.AnimationAction; private modelBaseY=0; private shopBoardTexture?:THREE.CanvasTexture; private shopBoardContext?:CanvasRenderingContext2D; private entranceDoors:THREE.Group[]=[]; private entranceDoorOpen=0; private checkoutScannerLights:THREE.Mesh[]=[]; private checkoutGreenFlashes:THREE.Mesh[]=[]; private checkoutFlash=0; private obstacles:{x:number;z:number;w:number;d:number}[]=[]
 private readonly playerMesh=new THREE.Group(); private nextShopperOrder=1; private snapshotCache=''; private day=1; private dayElapsed=0; private electricityDebt=0; private readonly dayLength=240; private wasteMeshes:THREE.Group[]=[]; private wasteGeneration=0; private thiefCooldown=300; private thief?:{root:THREE.Group;target:THREE.Vector3;path:THREE.Vector3[];pathIndex:number;elapsed:number;repath:number;targetFixture:PlacedFixture;stolen:{id:string;fixture:PlacedFixture;mesh:THREE.Group}[];exiting:boolean}; private computerOpen=false; private deliveries:DeliveryPackage[]=[]; private droppedPackages:DeliveryPackage[]=[]; private thrownPackages:{mesh:THREE.Group;velocity:THREE.Vector3;age:number}[]=[]; private thrownFixtures:{id:FixtureId;mesh:THREE.Group;velocity:THREE.Vector3;age:number;displayCount:number;displayedProducts:DisplayedProduct[]}[]=[]; private droppedFixtures:{id:FixtureId;mesh:THREE.Group;x:number;z:number;yaw:number;displayCount:number;displayedProducts:DisplayedProduct[]}[]=[]; private carrying?:DeliveryPackage; private carryMesh?:THREE.Group; private carryHands?:THREE.Group; private carryingFixture?:FixtureId; private previewFixture?:FixturePreview; private fixturePreviewMarker?:THREE.Group; private fixtures:PlacedFixture[]=[]
 constructor(private renderer:Renderer,private input:Input,private audio:Audio,private onUpdate:(s:Snapshot)=>void,private toast:(s:string)=>void){
  this.shopperSteering=new ShopperSteering(this.shopperNavigation,event=>console.warn(`[customer-ai] recovery ${event.reason}`,event))
  this.scene.background=new THREE.Color('#d6e6e7'); this.scene.fog=new THREE.Fog('#d6e6e7',34,76)
  this.scene.add(new THREE.HemisphereLight('#f4fbff','#87715a',1.35))
  const sun=new THREE.DirectionalLight('#fff1d2',1.65); sun.position.set(-10,18,7); sun.castShadow=true; sun.shadow.mapSize.set(this.renderer.shadowMapSize,this.renderer.shadowMapSize); sun.shadow.camera.left=-22; sun.shadow.camera.right=22; sun.shadow.camera.top=22; sun.shadow.camera.bottom=-22; this.scene.add(sun)
  this.makeStore(); this.restoreGame(loadGameSave(this.storage)); this.makeShopStatusBoard(); this.makeSupplierComputer(); this.makeDeliveryPoint(); this.makeAvatar(); if(this.carrying&&this.carryMesh)this.mountCarriedParcel(this.carryMesh); if(this.carryingFixture){const id=this.carryingFixture as FixtureId;this.previewFixture={id,mesh:this.makeFixtureMesh(id,true),x:this.player.x,z:this.player.z,yaw:this.yaw,rotation:0,valid:false,displayCount:0,displayedProducts:[]};this.updateFixturePreview()} this.camera.position.set(0,5,18); this.shopperNavigation.setObstacles(this.obstacles.map(o=>({x:o.x,z:o.z,width:o.w,depth:o.d}))); this.shopperNavigation.initialize().then(()=>{this.navigationReady=true;this.shopperNavigation.rebuildForFixtures(this.obstacles.map(o=>({x:o.x,z:o.z,width:o.w,depth:o.d})));this.toast('Customer navigation ready.')}).catch(error=>{this.navigationFailure=error instanceof Error?error.message:String(error);this.toast(this.navigationFailure)}); this.publish()
  if(typeof window!=='undefined')window.addEventListener('pagehide',()=>this.persistGameState())
  // The saved and synchronized model is staged through WebDev Storage; primitive avatar remains a resilient fallback.
  const managerModelUrl=import.meta.env.VITE_MANAGER_MODEL_URL||'/manus-storage/public/game/sha256/4ae9f19fce3fd6628aa39f43ff569e685b2c3356debbd9049471d536b2282aca.glb'
  new GLTFLoader().load(managerModelUrl,g=>{const bounds=new THREE.Box3().setFromObject(g.scene),height=Math.max(.1,bounds.getSize(new THREE.Vector3()).y),visual=new THREE.Group();visual.name='avatarTravelFacingRoot';g.scene.rotation.y=AVATAR_MODEL_FORWARD_YAW;g.scene.scale.setScalar(1.72/height);visual.add(g.scene);this.model=visual;this.modelBaseY=-bounds.min.y*g.scene.scale.y;visual.visible=false;visual.traverse(o=>{if((o as THREE.Mesh).isMesh){o.castShadow=true;o.frustumCulled=false}});this.scene.add(visual);if(this.carrying&&this.carryMesh)this.mountCarriedParcel(this.carryMesh);if(g.animations.length){const inPlaceClips=inPlaceAvatarClips(g.animations);this.avatarMixer=new THREE.AnimationMixer(visual);const idle=inPlaceClips.find(a=>/idle/i.test(a.name))??inPlaceClips[0],walk=inPlaceClips.find(a=>/walk/i.test(a.name));this.idleAction=this.avatarMixer.clipAction(idle);this.walkAction=walk?this.avatarMixer.clipAction(walk):undefined;this.idleAction.play();this.activeAction=this.idleAction}},undefined,()=>{})
 }
 getStats():Snapshot{return this.snapshot()}
 start():void{if(!this.hasLoadedSave)this.releaseHeldItems();this.mode='playing';this.computerOpen=false;this.shopOpen=true;if(!this.hasLoadedSave){this.player.set(0,0,9);this.yaw=0;this.pitch=-.06;this.avatarYaw=Math.PI}this.moveVelocity.set(0,0,0);this.cameraReady=false;this.updateShopStatusBoard();this.toast(this.hasLoadedSave?'Welcome back — your store was restored and auto-saves on this device.':'Small shop, big plans: scan shoppers, earn cash, then buy and place new fixtures from the computer.');this.publish()}
 toggleShop():void{this.shopOpen=!this.shopOpen;if(this.shopOpen)this.spawn=Math.min(this.spawn,2);this.updateShopStatusBoard();this.toast(this.shopOpen?'Market open — shoppers can enter.':'Market closed — no new shoppers will enter.');this.publish()}
 toggleFridge():void{const fixture=this.nearestFridge();if(!fixture){this.toast('Move close to a placed fridge to use its doors.');return}const open=!this.fridgeDoorOpen(fixture);fixture.mesh.userData.fridgeOpen=open;fixture.mesh.userData.fridgeOverrideUntil=this.t+4;this.toast(open?'Fridge doors opening.':'Fridge doors closing.');this.publish()}
 pause():void{if(this.mode==='playing'){this.mode='paused';this.computerOpen=false;this.publish()}} resume():void{if(this.mode==='paused')this.mode='playing'} toTitle():void{this.releaseHeldItems();this.persistGameState();this.computerOpen=false;this.shopOpen=false;this.mode='attract';this.updateShopStatusBoard();this.publish()} closeComputer():void{if(this.computerOpen){this.computerOpen=false;this.publish()}} setQuality(q:Quality):void{this.renderer.applyQuality(q)}
 setCamera():void{this.cameraMode=this.cameraMode==='first'?'third':'first';this.toast(`${this.cameraMode==='first'?'First':'Third'}-person view`);this.publish()}
 orderDelivery(id:string):void{if(!this.computerOpen)return;const p=products.find(x=>x.id===id);if(!p)return;const needsFridge=p.category==='Chilled'||p.category==='Drinks',needsHatstand=p.category==='Accessories';if((needsFridge&&!this.fixtures.some(f=>f.id==='fridge'))||(p.category==='Produce'&&!this.fixtures.some(f=>f.id==='produce'))||(needsHatstand&&!this.fixtures.some(f=>f.id==='hatstand'))){this.toast(needsFridge?'Buy and place a fridge before ordering chilled drinks.':needsHatstand?'Buy and place a hatstand before ordering hats and caps.':'Buy and place a produce stand before ordering produce.');return}const reserved=this.deliveries.filter(d=>d.id===id).reduce((sum,d)=>sum+d.qty,0)+this.droppedPackages.filter(d=>d.id===id).reduce((sum,d)=>sum+d.qty,0)+(this.carrying?.id===id?this.carrying.qty:0),shelfRoom=Math.max(0,p.max-p.qty-reserved),amount=Math.min(6,shelfRoom,Math.floor(this.cash/p.cost)),cost=amount*p.cost;if(!amount){this.toast(shelfRoom===0?`${p.name} shelves and incoming deliveries are full`:'Not enough cash to order even one item.');return}this.cash-=cost;const parcel=this.makeParcel(p);this.deliveries.push({id,qty:amount,mesh:parcel});this.scene.add(parcel);this.positionDeliveryParcels();this.audio.play('pickup');this.toast(`Order placed: ${p.name} ×${amount} for ₹${cost}. Collect it at the delivery point.`);this.publish()}
 setPriceTier(id:string,tier:PricingTier):void{if(!this.computerOpen)return;const product=products.find(item=>item.id===id);if(!product)return;this.priceTiers.set(id,tier);const base=this.basePrices.get(id)??product.price;product.price=tier==='loss'?Math.max(1,Math.round(product.cost*.85)):tier==='maintain'?base:tier==='profit'?Math.round(base*1.3):Math.max(Math.round(base*2),Math.round(product.cost*2));this.refreshProductPriceLabel(product);this.toast(`${product.name}: ${tier==='very-high'?'Very High':tier} price set to ₹${product.price}.`);this.publish()}
 buyFixture(id:string):void{if(!this.computerOpen)return;const item=fixtureCatalog.find(f=>f.id===id);if(!item)return;if(this.carrying||this.carryingFixture){this.toast('Free your hands before buying a fixture. Use THROW or PLACE first.');return}if(this.cash<item.cost){this.toast(`${item.name} costs ₹${item.cost}. Serve customers to earn more.`);return}this.cash-=item.cost;this.computerOpen=false;this.carryingFixture=item.id;const mesh=this.makeFixtureMesh(item.id,true);mesh.visible=false;this.previewFixture={id:item.id,mesh,x:this.player.x,z:this.player.z,yaw:this.yaw,rotation:0,valid:false,displayCount:0,displayedProducts:[]};this.updateFixturePreview();this.audio.play('pickup');this.toast(`Bought ${item.name}. Walk and look to position it, tap PLACE to set it down, or ROTATE to turn it.`);this.publish()}
 placeOrThrow():void{if(this.carryingFixture){this.throwFixture();return}if(this.carrying){const dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));this.carrying.mesh.visible=true;this.scene.add(this.carrying.mesh);this.carrying.mesh.position.set(this.player.x+dir.x*.55,.7,this.player.z+dir.z*.55);this.thrownPackages.push({mesh:this.carrying.mesh,velocity:new THREE.Vector3(dir.x*3.2,1.7,dir.z*3.2),age:0});this.droppedPackages.push(this.carrying);this.carrying=undefined;this.carryMesh=undefined;this.carryHands?.parent?.remove(this.carryHands);this.carryHands=undefined;this.toast('Product dropped. Walk up and press USE to pick it up again.');this.publish()}}
 rotateFixture():void{if(!this.previewFixture)return;this.previewFixture.rotation+=Math.PI/2;this.updateFixturePreview();this.publish()}
 hire():void{if(this.cashierSeconds>0){this.toast(`Your cashier is already on shift for ${this.formatShift(this.cashierSeconds)} more.`);return}if(this.cash<600){this.toast('Renting a cashier for one hour costs ₹600.');return}this.cash-=600;this.staff=1;this.cashierSeconds=3600;for(const shopper of this.shoppers)if(shopper.phase==='queue')shopper.timer=Math.max(2,8-this.staff*1.6);if(this.cashierMesh)this.scene.remove(this.cashierMesh);this.cashierMesh=this.makeCashierMesh();this.scene.add(this.cashierMesh);this.toast('Cashier rented for one hour. They are at checkout and will serve customers automatically.');this.publish()}
 private formatShift(seconds:number):string{const value=Math.max(0,Math.ceil(seconds)),minutes=Math.floor(value/60),hours=Math.floor(minutes/60);return `${hours}h ${String(minutes%60).padStart(2,'0')}m ${String(value%60).padStart(2,'0')}s`}
 private updateCashier(dt:number):void{if(this.cashierSeconds<=0)return;this.cashierSeconds=Math.max(0,this.cashierSeconds-dt);if(this.cashierSeconds===0){this.staff=0;if(this.cashierMesh){this.scene.remove(this.cashierMesh);this.cashierMesh=undefined}this.toast('Cashier shift finished. Rent another one from the store office.');this.publish()}}
 expand():void{if(this.level>=3){this.toast('The store is fully expanded');return}const cost=this.level===1?1200:2400;if(this.cash<cost){this.toast(`Expansion needs ₹${cost}`);return}this.cash-=cost;this.level++;this.toast(`Store expanded to level ${this.level}! More shoppers will visit. Buy and place the aisles you want.`);this.publish()}
 step(dt:number):void{const move=this.input.move,look=this.input.takeLook();this.yaw-=look.x;this.pitch=clamp(this.pitch+look.y,-.85,1.05);this.updateCashier(dt);if(this.mode==='playing'){this.dayElapsed+=dt;if(this.dayElapsed>=this.dayLength){this.dayElapsed-=this.dayLength;this.advanceDay()}this.autosaveElapsed+=dt;if(this.autosaveElapsed>=2){this.autosaveElapsed%=2;this.persistGameState()}this.shortageElapsed+=dt*60;if(this.shortageElapsed>=5*60*60)this.announceShortage()}if(this.mode!=='playing'||this.computerOpen){this.input.consume('interact');this.input.consume('camera');this.input.consume('throw');this.input.consume('rotate');this.input.consume('fridge');return}
  if(this.input.consume('camera'))this.setCamera()
  if(this.input.consume('shop'))this.toggleShop()
  const forward=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw)),right=new THREE.Vector3(Math.cos(this.yaw),0,-Math.sin(this.yaw));const desiredVelocity=forward.multiplyScalar(move.y).add(right.multiplyScalar(move.x));if(desiredVelocity.lengthSq()>1)desiredVelocity.normalize();desiredVelocity.multiplyScalar(this.input.held('sprint')?6.2:4.2);const accel=desiredVelocity.lengthSq()>.001?12:18;this.moveVelocity.lerp(desiredVelocity,1-Math.exp(-accel*dt));const delta=this.moveVelocity.clone().multiplyScalar(dt);this.movePlayer(delta);const travelX=this.moveVelocity.x,travelZ=this.moveVelocity.z;if(Math.hypot(travelX,travelZ)>.16){const heading=headingFromVelocity(travelX,travelZ,this.avatarYaw),difference=Math.atan2(Math.sin(heading-this.avatarYaw),Math.cos(heading-this.avatarYaw));this.avatarYaw+=difference*(1-Math.exp(-12*dt))}
  if(this.input.consume('interact'))this.interact()
  if(this.input.consume('throw'))this.placeOrThrow()
  if(this.input.consume('rotate'))this.rotateFixture()
  if(this.input.consume('fridge'))this.toggleFridge()
  const cleanlinessPenalty=Math.floor(this.wasteMeshes.length/5),customerLimit=Math.max(1,Math.min(3+this.level,7)-cleanlinessPenalty);this.spawn-=dt;if(this.navigationReady&&this.shopOpen&&this.spawn<=0&&this.shoppers.length<customerLimit){this.spawn=6+Math.random()*11+Math.max(0,this.shoppers.length-3)*1.4+this.wasteMeshes.length*.28;this.spawnShopper()}
  if(this.navigationReady)this.shopperSteering.update(dt);this.updateShoppers(dt);this.updateThief(dt);this.updateEntranceDoors(dt);this.publish()
 }
 render(_alpha:number,dt:number):void{
  this.t+=dt
  const checkoutActive=this.activeCustomer?.checkout?.stage==='scanning'||this.activeCustomer?.checkout?.stage==='processing'
  for(const light of this.checkoutScannerLights){light.visible=!!checkoutActive;light.scale.x=.72+.28*(.5+.5*Math.sin(this.t*18));(light.material as THREE.MeshBasicMaterial).opacity=checkoutActive?.18+.18*(.5+.5*Math.sin(this.t*18)):.0}
  this.checkoutFlash=Math.max(0,this.checkoutFlash-dt*3.8)
  for(const flash of this.checkoutGreenFlashes){flash.visible=this.checkoutFlash>0;(flash.material as THREE.MeshBasicMaterial).opacity=this.checkoutFlash*.9}
  for(const shopper of this.shoppers) for(const item of shopper.scannedProducts){
   if(!item.userData.scanSlide)continue
   const from=item.userData.scanSlideFrom as THREE.Vector3
   const to=item.userData.scanSlideTo as THREE.Vector3
   const progress=clamp((this.t-(item.userData.scanSlideStarted as number))/.48,0,1)
   item.position.lerpVectors(from,to,progress)
   item.position.y+=Math.sin(progress*Math.PI)*.08
   if(progress>=1)item.userData.scanSlide=false
  }
  this.updateFridgeDoors(dt)
  const forward=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw))
  if(this.carryMesh)this.carryMesh.visible=!!this.carrying&&this.cameraMode==='third'
  if(this.carryHands)this.carryHands.visible=!!this.carrying&&this.cameraMode==='third'
  this.updateFixturePreview()
  this.updateThrownPackages(dt)
  if(this.cameraMode==='first'){
   const eye=new THREE.Vector3(this.player.x,this.player.y+1.62,this.player.z)
   const lookDirection=new THREE.Vector3(forward.x*Math.cos(this.pitch),Math.sin(this.pitch),forward.z*Math.cos(this.pitch))
   this.applyCameraPose(eye,eye.clone().addScaledVector(lookDirection,5),dt)
   this.playerMesh.visible=false
   if(this.model)this.model.visible=false
  }else{
   const target=new THREE.Vector3(this.player.x+forward.x*1.2,1.35+this.pitch*3.6,this.player.z+forward.z*1.2)
   const desired=new THREE.Vector3(this.player.x-forward.x*4.4,3.3,this.player.z-forward.z*4.4)
   this.applyCameraPose(desired,target,dt)
   this.playerMesh.visible=!this.model
   this.playerMesh.position.set(this.player.x,.02,this.player.z)
   this.playerMesh.rotation.y=this.avatarYaw
   if(this.model){this.model.visible=true;this.model.position.set(this.player.x,this.modelBaseY,this.player.z);this.model.rotation.y=this.avatarYaw}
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
   this.playerMesh.position.y=.02+Math.abs(Math.sin(this.gaitPhase*2))*.035*walkBlend+Math.sin(this.t*1.4)*.008*(1-walkBlend)
   this.playerMesh.rotation.x=.035*walkBlend
   this.playerMesh.rotation.z=Math.sin(this.gaitPhase)*.025*walkBlend
  }
  if(this.walkAction)this.walkAction.setEffectiveTimeScale(clamp(speed/4.2,.65,1.35))
  const next=walkBlend>.08?(this.walkAction??this.idleAction):this.idleAction
  if(next&&next!==this.activeAction){next.reset().play();this.activeAction?.crossFadeTo(next,.24,true);this.activeAction=next}
  this.avatarMixer?.update(dt)
  this.renderer.render(this.scene,this.camera)
 }
 private applyCameraPose(position:THREE.Vector3,target:THREE.Vector3,dt:number):void{
  if(!this.cameraReady){this.camera.position.copy(position);this.cameraAim.copy(target);this.cameraReady=true}
  else{const k=1-Math.exp(-9*dt);this.camera.position.lerp(position,k);this.cameraAim.lerp(target,k)}
  this.camera.lookAt(this.cameraAim)
 }

 private movePlayer(d:THREE.Vector3):void{for(const axis of ['x','z'] as const){const v=this.player[axis]+d[axis];if((axis==='x'?Math.abs(v)<14.1:v>-13.6&&v<13.1)&&!this.obstacles.some(o=>Math.abs((axis==='x'?v:this.player.x)-o.x)<o.w/2+.35&&Math.abs((axis==='z'?v:this.player.z)-o.z)<o.d/2+.35))this.player[axis]=v;else this.moveVelocity[axis]=0}}
 private interact():void{if(this.thief&&this.player.distanceTo(this.thief.root.position)<2.6){this.stopThief();return}if(this.cleanNearbyWaste())return;if(Math.hypot(this.player.x-13.1,this.player.z-12.3)<1.05){this.toggleShop();return}const nearCheckout=Math.abs(this.player.z-7.1)<2&&Math.abs(this.player.x)<6.7,customer=this.checkoutCustomer();if(nearCheckout&&customer&&!this.carrying&&!this.carryingFixture){this.scan(customer);return}if(this.carryingFixture){this.placeFixture();return}if(this.carrying){this.placeCarriedProduct();return}const dropped=this.droppedPackages.findIndex(d=>Math.hypot(this.player.x-d.mesh.position.x,this.player.z-d.mesh.position.z)<2.2);if(dropped>=0){this.carrying=this.droppedPackages.splice(dropped,1)[0];this.scene.remove(this.carrying.mesh);this.thrownPackages=this.thrownPackages.filter(item=>item.mesh!==this.carrying!.mesh);this.carryMesh=this.carrying.mesh;this.mountCarriedParcel(this.carryMesh);this.toast(`Picked up ${products.find(p=>p.id===this.carrying!.id)!.name} ×${this.carrying.qty}.`);this.publish();return}const droppedFixture=this.droppedFixtures.findIndex(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.2);if(droppedFixture>=0){this.pickupDroppedFixture(droppedFixture);return}if(Math.hypot(this.player.x+11,this.player.z+10.2)<2.35){this.computerOpen=true;this.publish();return}if(Math.hypot(this.player.x-10.6,this.player.z-11.6)<2.6){this.pickupDelivery();return}const nearbyFixture=this.nearestFixture();if(nearbyFixture){this.pickupFixture(nearbyFixture);return}this.toast('Serve shoppers at checkout to earn money, then use the supplier computer to buy products and fixtures.')}
 private pickupDelivery():void{if(!this.deliveries.length){this.toast('No deliveries waiting. Place a product order at the supplier computer first.');return}this.carrying=this.deliveries.shift()!;this.scene.remove(this.carrying.mesh);this.carryMesh=this.carrying.mesh;this.mountCarriedParcel(this.carryMesh);this.positionDeliveryParcels();this.toast(`Carrying ${products.find(p=>p.id===this.carrying!.id)!.name} ×${this.carrying.qty}. Take it to a matching fixture or tap THROW to drop it.`);this.publish()}
 private placeCarriedProduct():void{const shipment=this.carrying!,p=products.find(x=>x.id===shipment.id)!,matching=this.fixtures.filter(f=>this.fixtureAccepts(f,p)).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z)),nearby=this.nearestFixture(),needed=p.category==='Chilled'?'a fridge':p.category==='Produce'?'a produce stand':'a grocery shelf';if(!matching.length||Math.hypot(this.player.x-matching[0].x,this.player.z-matching[0].z)>2.5){this.toast(matching.length?`Move closer to ${needed} to stock ${p.name}.`:(nearby?`${p.name} cannot go in that fixture. It needs ${needed}.`:`Carry ${p.name} to ${needed}. Buy one from the supplier computer if needed.`));return}let remaining=Math.min(shipment.qty,Math.max(0,p.max-p.qty));const placements=matching.filter(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<=4.5).map(f=>({fixture:f,room:Math.max(0,this.fixtureDisplayCapacity(f.id)-f.displayedProducts.length)}));const totalRoom=placements.reduce((sum,item)=>sum+item.room,0);const amount=Math.min(remaining,totalRoom);if(amount<=0){this.toast(`${needed} displays are full or ${p.name} has reached its stock limit. Make space before stocking more.`);return}let left=amount;for(const item of placements){if(!left)break;const put=Math.min(left,item.room);if(put>0){this.addShelfProducts(p,put,item.fixture);left-=put}}const placed=amount-left;p.qty+=placed;shipment.qty-=placed;if(shipment.qty>0){this.audio.play('pickup');this.toast(`Restocked ${p.name} ×${placed}. ${shipment.qty} still in your box; make more matching display space.`);this.publish();return}if(this.carryMesh)this.carryMesh.parent?.remove(this.carryMesh);this.carryMesh=undefined;this.carrying=undefined;this.carryHands?.parent?.remove(this.carryHands);this.carryHands=undefined;this.audio.play('pickup');this.toast(`Restocked all ${placed} ${p.name} items across matching displays. Stock: ${p.qty}/${p.max}.`);this.publish()}
 private interactionPrompt():string{if(this.thief&&this.player.distanceTo(this.thief.root.position)<2.6)return'Press SCAN / USE to alert security and recover stolen products';if(this.wasteMeshes.some(w=>Math.hypot(this.player.x-w.position.x,this.player.z-w.position.z)<2.1))return'Press SCAN / USE to sweep up nearby litter and spills';if(Math.hypot(this.player.x-13.1,this.player.z-12.3)<1.05)return`Press SCAN / USE to ${this.shopOpen?'CLOSE':'OPEN'} the shop`;const nearCheckout=Math.abs(this.player.z-7.1)<2&&Math.abs(this.player.x)<6.7;if(this.computerOpen)return'Supplier computer: order products or shop fixtures';if(this.carryingFixture)return`Carrying ${fixtureCatalog.find(f=>f.id===this.carryingFixture)?.name}. Press SCAN / USE to place; tap THROW to toss it; ROTATE to turn it.`;if(this.carrying){const p=products.find(x=>x.id===this.carrying!.id)!;return this.nearestFixture(p)?`Press SCAN / USE to stock ${p.name}. Tap THROW to drop it.`:`Carrying ${p.name} ×${this.carrying.qty}. Find a matching fixture or tap THROW.`}if(Math.hypot(this.player.x+11,this.player.z+10.2)<2.35)return'Press SCAN / USE at the supplier computer to order products or fixtures';if(Math.hypot(this.player.x-10.6,this.player.z-11.6)<2.6)return this.deliveries.length?`Delivery point: collect ${products.find(p=>p.id===this.deliveries[0].id)!.name} ×${this.deliveries[0].qty}`:'Delivery point: no parcels. Order stock at the supplier computer.';const dropped=this.droppedPackages.find(d=>Math.hypot(this.player.x-d.mesh.position.x,this.player.z-d.mesh.position.z)<2.2);if(dropped)return'Press SCAN / USE to pick up the dropped product';const droppedFixture=this.droppedFixtures.find(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.2);if(droppedFixture)return`Press SCAN / USE to recover the dropped ${fixtureCatalog.find(item=>item.id===droppedFixture.id)!.name}`;if(nearCheckout&&this.shoppers.some(c=>c.phase==='queue')){const waiting=this.shoppers.find(c=>c.phase==='queue');const transaction=waiting?.checkout;if(transaction&&(transaction.stage==='payment-selection'||transaction.stage==='processing'||transaction.stage==='declined'||transaction.stage==='cancelled'))return transaction.method?`${transaction.method.toUpperCase()} · ${transaction.message}`:'Choose a payment method in the billing panel';if(transaction?.stage==='change')return`Give change ₹${transaction.changeDue.toFixed(2)} · use RETURN CHANGE`;return'Scan the waiting basket at either checkout'}if(this.nearestFridge())return'Press V or FRIDGE to open / close the doors. Press E to move the fridge.';if(this.nearestFixture())return'Press SCAN / USE to pick up or move this fixture';return''}
 private positionDeliveryParcels():void{this.deliveries.forEach((d,i)=>d.mesh.position.set(9.3+(i%4)*.65,0,11.1+Math.floor(i/4)*.65))}
 private makeParcel(p:StockItem):THREE.Group{const parcel=new THREE.Group(),crate=box(.58,.46,.48,'#b88a5a'),band=box(.60,.08,.50,p.color),label=box(.22,.14,.025,'#fff4d8');crate.position.y=.23;crate.castShadow=true;band.position.y=.33;label.position.set(0,.25,.253);parcel.add(crate,band,label);return parcel}
 private productLabel(p:StockItem):THREE.MeshStandardMaterial{let material=productLabelCache.get(p.id);if(material)return material;const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#fff7df';ctx.fillRect(0,0,256,256);ctx.fillStyle=p.color;ctx.fillRect(0,0,512,88);ctx.fillStyle='#fff';ctx.font='bold 27px system-ui';ctx.textAlign='center';ctx.fillText('NAMASTE',128,34);ctx.fillStyle='#143f36';ctx.font='bold 22px system-ui';const words=p.name.toUpperCase().split(' ');let line='';const rows:string[]=[];for(const word of words){const next=line?`${line} ${word}`:word;if(next.length>14&&line){rows.push(line);line=word}else line=next}if(line)rows.push(line);rows.slice(0,2).forEach((text,i)=>ctx.fillText(text,256,210+i*52,476));ctx.fillStyle='#e3ba54';ctx.fillRect(80,350,352,16);ctx.fillStyle='#285b43';ctx.font='bold 32px system-ui';ctx.fillText(`${p.category.toUpperCase()}  •  ${p.id==='rice'?'1 KG':'FRESH'}`,256,430,476);ctx.fillStyle='#40544c';ctx.font='26px system-ui';ctx.fillText(`MRP ₹${p.price}`,256,482);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;material=new THREE.MeshStandardMaterial({map:texture,roughness:.86,side:THREE.DoubleSide});productLabelCache.set(p.id,material);return material}
 private refreshProductPriceLabel(p:StockItem):void{const material=productLabelCache.get(p.id),canvas=material?.map?.image as HTMLCanvasElement|undefined,ctx=canvas?.getContext?.('2d');if(!material||!ctx)return;ctx.fillStyle='#fff7df';ctx.fillRect(0,450,512,62);ctx.fillStyle='#40544c';ctx.font='26px system-ui';ctx.textAlign='center';ctx.fillText(`MRP ₹${p.price}`,256,482);material.map!.needsUpdate=true}
 private makeProductMesh(p:StockItem):THREE.Group{
  const group=new THREE.Group(),surface=mat(p.color,.48),dark=mat('#62462c'),label=this.productLabel(p)
  const add=(geometry:THREE.BufferGeometry,material:THREE.Material,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh}
  const sticker=(w:number,h:number,x=0,y=.18,z=.11)=>add(new THREE.PlaneGeometry(w,h),label,x,y,z)
  const form=p.form??'box'
  if(form==='bag'||form==='sachet'){
   const h=form==='bag'?.38:.31,w=form==='bag'?.26:.24
   add(new THREE.BoxGeometry(w,h,.16,2,3,2),surface,0,h/2,0)
   add(new THREE.BoxGeometry(w+.025,.035,.17),dark,0,h-.01,0)
   add(new THREE.BoxGeometry(w+.018,.025,.17),surface,0,.015,0)
   sticker(w*.76,h*.48,0,h*.52,.086)
   for(const x of [-w*.34,w*.34])add(new THREE.BoxGeometry(.018,.028,.018),mat('#e4c36c'),x,h-.045,.09)
  }else if(form==='bottle'){
   const bottle=add(new THREE.CylinderGeometry(.095,.125,.32,12),new THREE.MeshPhysicalMaterial({color:p.color,roughness:.28,metalness:.04,clearcoat:.35}),0,.20,0)
   bottle.scale.set(1,1,1)
   add(new THREE.CylinderGeometry(.06,.075,.09,12),surface,0,.405,0)
   add(new THREE.CylinderGeometry(.065,.065,.045,12),mat('#476b68',.35),0,.47,0)
   add(new THREE.CylinderGeometry(.101,.12,.12,12),mat('#f6ead1',.58),0,.20,0)
   sticker(.16,.105,0,.20,.112)
  }else if(form==='can'){
   add(new THREE.CylinderGeometry(.105,.105,.30,16),new THREE.MeshStandardMaterial({color:p.color,roughness:.35,metalness:.45}),0,.16,0)
   add(new THREE.CylinderGeometry(.106,.106,.018,16),mat('#c7c9c5',.3),0,.315,0)
   add(new THREE.CylinderGeometry(.106,.106,.018,16),mat('#b7bcb8',.32),0,.005,0)
   sticker(.18,.16,0,.17,.106)
  }else if(form==='jar'||form==='tub'){
   const isJar=form==='jar'
   add(new THREE.CylinderGeometry(isJar?.13:.145,isJar?.13:.12,isJar?.28:.24,14),new THREE.MeshPhysicalMaterial({color:p.color,roughness:isJar?.25:.48,metalness:.02,clearcoat:.25}),0,isJar?.16:.13,0)
   add(new THREE.CylinderGeometry(isJar?.135:.15,isJar?.135:.15,.045,14),mat(isJar?'#e6c05d':'#f2e7cf',.42),0,isJar?.325:.265,0)
   sticker(.18,.13,0,isJar?.17:.14,.13)
  }else if(form==='carton'){
   add(new THREE.BoxGeometry(.26,.31,.18),surface,0,.16,0)
   add(new THREE.CylinderGeometry(.005,.19,.13,4),surface,0,.38,0)
   add(new THREE.BoxGeometry(.11,.025,.11),mat('#f4eee0',.45),0,.45,0)
   sticker(.19,.17,0,.18,.096)
  }else if(form==='loaf'){
   const loaf=add(new THREE.SphereGeometry(.145,16,12),mat('#c8894e',.8),0,.15,0);loaf.scale.set(.95,.86,1.35)
   const wrap=add(new THREE.BoxGeometry(.34,.255,.31),new THREE.MeshPhysicalMaterial({color:'#fff4d8',transparent:true,opacity:.22,roughness:.17,depthWrite:false}),0,.15,0);wrap.renderOrder=1
   sticker(.22,.12,0,.15,.158)
  }else if(form==='hat'||form==='cap'){
   const isCap=form==='cap',crownColor=new THREE.MeshStandardMaterial({color:p.color,roughness:.68}),inner=mat('#292b2d',.92),stitch=mat('#f2e5ca',.72)
   if(isCap){
    const crown=add(new THREE.SphereGeometry(.145,20,14,0,Math.PI*2,0,Math.PI/2),crownColor,0,.18,0);crown.scale.set(1,.92,1)
    add(new THREE.CylinderGeometry(.142,.15,.035,24),inner,0,.12,0)
    const brim=add(new THREE.CylinderGeometry(.19,.19,.025,32,1,false),crownColor,0,.105,.055);brim.scale.set(1,.7,1)
    add(new THREE.SphereGeometry(.018,8,8),stitch,0,.325,0)
    const seam=add(new THREE.TorusGeometry(.115,.006,5,24),stitch,0,.20,0);seam.rotation.x=Math.PI/2
   }else{
    const brim=add(new THREE.CylinderGeometry(.22,.22,.035,32),crownColor,0,.045,0);brim.scale.set(1,.78,1)
    add(new THREE.CylinderGeometry(.135,.15,.19,24),crownColor,0,.15,0)
    const top=add(new THREE.SphereGeometry(.14,24,12,0,Math.PI*2,0,Math.PI/2),crownColor,0,.245,0);top.scale.y=.48
    const band=add(new THREE.TorusGeometry(.145,.012,6,24),stitch,0,.105,0);band.rotation.x=Math.PI/2
   }
   add(new THREE.SphereGeometry(.018,8,8),stitch,0,.32,0)
  }else if(form==='produce'){
   const fruit=mat(p.color,.62)
   for(let i=0;i<4;i++){const x=(i%2-.5)*.12,z=(Math.floor(i/2)-.5)*.10;const item=add(new THREE.SphereGeometry(.082,12,10),fruit,x,.085+(i%2)*.012,z);item.scale.set(1,.92,1)}
   add(new THREE.CylinderGeometry(.012,.02,.055,6),mat('#456d39'),0,.19,0)
  }else{
   add(new THREE.BoxGeometry(.28,.32,.2,2,3,2),surface,0,.16,0)
   add(new THREE.BoxGeometry(.29,.025,.21),dark,0,.325,0)
   sticker(.2,.19,0,.17,.105)
  }
  return group
 }

 private fixtureDisplayCapacity(id:FixtureId):number{return id==='hatstand'?15:18}
 private positionShelfProduct(item:THREE.Group,fixture:PlacedFixture,slot:number):void{if(fixture.id==='hatstand'){const tier=Math.floor(slot/5),index=slot%5,angle=index*Math.PI*2/5;item.position.set(Math.cos(angle)*.48,[.48,1.03,1.58][tier],Math.sin(angle)*.48);item.rotation.y=-angle;item.scale.setScalar(.82);return}const columns=6,row=Math.floor(slot/columns),column=slot%columns;if(fixture.id==='produce'){item.position.set((column-(columns-1)/2)*.24,.73,(row-1)*.27)}else{const heights=fixture.id==='fridge'?[.44,.93,1.42]:[.29,.87,1.45],spacing=fixture.id==='fridge'?.3:.25;item.position.set((column-(columns-1)/2)*spacing,heights[Math.min(row,2)],fixture.id==='fridge'?.20:.14)}item.rotation.set(0,0,0)}
 private addShelfProducts(p:StockItem,amount:number,fixture:PlacedFixture):void{if(!this.fixtureAccepts(fixture,p))return;for(let i=0;i<Math.min(amount,this.fixtureDisplayCapacity(fixture.id)-fixture.displayedProducts.length);i++){const item=this.makeProductMesh(p),slot=fixture.displayedProducts.length;this.positionShelfProduct(item,fixture,slot);fixture.mesh.add(item);fixture.displayedProducts.push({id:p.id,mesh:item});fixture.displayCount=fixture.displayedProducts.length}}
 private checkoutCustomer():Shopper|undefined{
  const customer=this.activeCustomer?.phase==='queue'?this.activeCustomer:this.shoppers.find(shopper=>shopper.phase==='queue')
  if(customer&&!this.activeCustomer)this.activeCustomer=customer
  return customer
 }
 private ensureCheckout(c:Shopper):CheckoutTransaction{
  if(c.checkout)return c.checkout
  const transaction=new CheckoutTransaction(c.items.map(id=>{const product=products.find(item=>item.id===id)!;return{id:product.id,name:product.name,color:product.color,price:product.price}}))
  c.checkout=transaction
  c.paymentTotal=transaction.total
  return transaction
 }
 private syncCheckoutFields(c:Shopper):void{
  const transaction=c.checkout
  if(!transaction)return
  c.scanned=transaction.scanned
  c.paymentTotal=transaction.total
  c.paymentMethod=transaction.method
  c.amountPaid=transaction.cashReceived
  c.checkoutStage=transaction.stage==='change'?'change':transaction.stage==='payment-selection'||transaction.stage==='processing'||transaction.stage==='declined'||transaction.stage==='cancelled'?'payment':'scanning'
 }
 private scan(c:Shopper):void{
  if(c.checkoutSettled||c.phase!=='queue')return
  const active=this.checkoutCustomer()
  if(active&&active!==c){this.toast('Finish the active checkout before serving the next customer.');return}
  const transaction=this.ensureCheckout(c)
  if(transaction.stage==='payment-selection'){this.toast('Choose a payment method on the billing panel.');return}
  if(transaction.stage==='processing'&&transaction.method==='cash'){this.acceptCash(Math.ceil(transaction.total/100)*100);return}
  if(transaction.stage==='change'){this.returnChange();return}
  if(transaction.stage!=='customer-arrives'&&transaction.stage!=='scanning')return
  if(c.scanned>=c.items.length||!this.moveNextItemToConveyor(c)){this.toast('This basket has no remaining product to scan.');return}
  if(!transaction.scanNext())return
  this.syncCheckoutFields(c)
  this.audio.play('barcode')
  this.checkoutFlash=1
  const product=products.find(item=>item.id===c.items[c.scanned-1])
  this.toast(`Barcode scanned · ${product?.name??'item'} · ₹${product?.price??0}`)
  if(c.scanned>=c.items.length){
   this.audio.play('checkout')
   transaction.selectPayment(c.paymentPreference)
   this.syncCheckoutFields(c)
   this.toast(`Basket complete · total ₹${transaction.total.toFixed(2)} · customer chose ${c.paymentPreference.toUpperCase()}.`)
  }
  this.publish()
 }
 public scanActiveCustomer():void{const customer=this.checkoutCustomer();if(customer)this.scan(customer);else this.toast('No customer is waiting at the checkout.')}
 public choosePayment(method:PaymentMethod):void{
  const customer=this.checkoutCustomer()
  if(!customer)return
  const transaction=this.ensureCheckout(customer)
  if(method!==customer.paymentPreference){this.toast(`This customer chose ${customer.paymentPreference.toUpperCase()}.`);return}
  if(!transaction.selectPayment(method)){this.toast('Payment method is not available at this stage.');return}
  this.syncCheckoutFields(customer)
  this.audio.play(method==='cash'?'cash':'card')
  this.toast(transaction.message)
  this.publish()
 }
 public acceptCash(amount:number):void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||transaction.method!=='cash'){this.toast('Select cash payment first.');return}
  const accepted=transaction.acceptCash(amount)
  this.syncCheckoutFields(customer)
  if(!accepted){this.audio.play('declined');this.toast(transaction.message);this.publish();return}
  this.audio.play(transaction.stage==='change'?'cash':'receipt')
  this.toast(transaction.message)
  if(transaction.stage==='completed')this.settleCheckout(customer)
  else this.publish()
 }
 public addCashTender(denomination:number):void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||transaction.method!=='cash'||transaction.stage!=='processing'){this.toast('Select cash payment first.');return}
  const accepted=transaction.acceptCash(transaction.cashReceived+Math.max(0,denomination))
  this.syncCheckoutFields(customer)
  this.audio.play('cash')
  this.toast(accepted?transaction.message:`Cash received · ₹${transaction.cashReceived.toFixed(2)}`)
  if(accepted)this.settleCheckout(customer)
  this.publish()
 }
 public addChangeTender(denomination:number):void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||!transaction.addChange(denomination)){this.toast('Change is not due yet.');return}
  this.audio.play('cash');this.syncCheckoutFields(customer);this.publish()
 }
 public returnChange():void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||!transaction.confirmChange()){this.toast('No correct change is waiting to be returned.');return}
  this.syncCheckoutFields(customer);this.audio.play('change');this.settleCheckout(customer)
 }
 public confirmReturnedChange():void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||!transaction.confirmReturnedChange()){this.reputation=Math.max(0,this.reputation-3);this.audio.play('declined');this.toast(transaction?.message??'Return the exact change first.');this.publish();return}
  this.syncCheckoutFields(customer);this.audio.play('change');this.settleCheckout(customer)
 }
 public approvePayment(amount?:number):void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||!transaction.approveElectronic(amount)){this.syncCheckoutFields(customer!);this.toast(transaction?.message??'No electronic payment is processing.');this.publish();return}
  this.syncCheckoutFields(customer);this.audio.play('receipt');this.settleCheckout(customer)
 }
 public declinePayment():void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||!transaction.declineElectronic()){this.toast('No electronic payment is processing.');return}
  this.syncCheckoutFields(customer);this.audio.play('declined');this.toast(transaction.message);this.publish()
 }
 public cancelPayment():void{
  const customer=this.checkoutCustomer(),transaction=customer&&this.ensureCheckout(customer)
  if(!customer||!transaction||!transaction.cancel()){this.toast('This payment cannot be cancelled now.');return}
  this.syncCheckoutFields(customer);this.toast('Payment cancelled. Choose another method to continue.');this.publish()
 }
 private settleCheckout(c:Shopper):void{
  const transaction=c.checkout
  if(c.checkoutSettled||!transaction||transaction.stage!=='completed')return
  c.checkoutSettled=true
  const total=transaction.total,method=transaction.method??'cash'
  this.revenue+=total
  if(method==='cash'){this.cash+=total;this.cashRevenue+=total}else if(method==='card'||method==='contactless')this.cardRevenue+=total
  else this.mobileRevenue+=total
  this.transactionCount+=1
  this.transactionHistory.unshift({id:transaction.id,method,total,day:this.day});this.transactionHistory=this.transactionHistory.slice(0,50)
  this.addShopperBag(c);this.checkoutQueue.leave(String(c.aiOrder));c.phase='leave';c.checkoutStage=undefined;this.sendShopperToExit(c);this.served++
  if(this.activeCustomer===c)this.activeCustomer=this.shoppers.find(other=>other!==c&&other.phase==='queue')??null
  this.refreshQueuePositions();this.audio.play('win');this.persistGameState();this.toast(`Payment complete · ₹${total.toFixed(2)} added to ${method} revenue.`);this.publish()
 }
 private addShopperBag(shopper:Shopper):void{if(shopper.root.userData.hasShoppingBag)return;shopper.root.userData.hasShoppingBag=true;const bag=new THREE.Group(),paper=mat('#cf9b57',.92),ink=mat('#245f50',.88),body=new THREE.Mesh(new THREE.BoxGeometry(.25,.29,.12),paper);body.position.y=.2;bag.add(body);for(const x of [-.07,.07]){const handle=new THREE.Mesh(new THREE.TorusGeometry(.042,.008,5,10,Math.PI),ink);handle.rotation.z=Math.PI;handle.position.set(x,.37,.003);bag.add(handle)}const mark=new THREE.Mesh(new THREE.BoxGeometry(.11,.055,.009),ink);mark.position.set(0,.21,.066);bag.add(mark);bag.position.set(-.48,.61,.10);shopper.root.add(bag)}
 private moveNextItemToConveyor(c:Shopper):boolean{const item=c.basketProducts.shift();if(!item)return false;const from=new THREE.Vector3();item.getWorldPosition(from);c.basket.remove(item);const slot=c.scannedProducts.length,column=slot%4,row=Math.floor(slot/4),to=new THREE.Vector3(c.lane+(column-1.5)*.42,1.22,7.27-row*.31);item.rotation.set(0,0,0);this.scene.add(item);item.position.copy(from);item.userData.scanSlide=true;item.userData.scanSlideStarted=this.t;item.userData.scanSlideFrom=from;item.userData.scanSlideTo=to;c.scannedProducts.push(item);return true}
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
 private shopperRouteReaches(route:THREE.Vector3[],start:THREE.Vector3,target:THREE.Vector3,tolerance=.58):boolean{
  if(start.distanceTo(target)<=tolerance)return true
  const endpoint=route[route.length-1]
  return !!endpoint&&endpoint.distanceTo(target)<=tolerance
 }
 private setShopperTarget(c:Shopper,x:number,z:number):void{
  let tx=clamp(x,-14.1,14.1),tz=clamp(z,-14.2,15)
  if(tz>13.1)tx=0
  const requested=new THREE.Vector3(tx,0,tz),start=c.root.position.clone();start.y=0
  let route=this.findShopperPath(start,requested),endpoint=route[route.length-1]
  const trapped=!!endpoint&&route.length===1&&start.distanceTo(requested)>.7
  if(!endpoint||trapped||endpoint.distanceTo(requested)>.58){
   const candidates:THREE.Vector3[]=[]
   for(const radius of [.38,.76,1.14,1.52,1.9,2.28])for(let i=0;i<16;i++){
    const angle=i*Math.PI/8
    candidates.push(new THREE.Vector3(clamp(tx+Math.cos(angle)*radius,-13.8,13.8),0,clamp(tz+Math.sin(angle)*radius,-13.8,13.1)))
   }
   let bestScore=Infinity,bestRoute:THREE.Vector3[]|undefined,bestPoint:THREE.Vector3|undefined
   for(const candidate of candidates){
    if(this.shopperSpotBlocked(candidate.x,candidate.z))continue
    const candidateRoute=this.findShopperPath(start,candidate),last=candidateRoute[candidateRoute.length-1]
    if(!last||(candidateRoute.length===1&&start.distanceTo(candidate)>.65)||last.distanceTo(candidate)>.58)continue
    const length=candidateRoute.reduce((sum,point,index)=>sum+point.distanceTo(index?candidateRoute[index-1]:start),0)
    const score=length+candidate.distanceTo(requested)*1.8
    if(score<bestScore){bestScore=score;bestRoute=candidateRoute;bestPoint=last}
   }
   if(bestRoute&&bestPoint){route=bestRoute;endpoint=bestPoint}
  }
  c.path=route
  // A route is usable only when it reaches the real task. Never steer directly
  // through an obstacle after accepting a partial grid route.
  c.target.copy(requested)
  if(this.navigationReady)this.shopperSteering.setTarget(String(c.aiOrder),{x:tx,y:0,z:tz})
  if(!this.shopperRouteReaches(route,start,requested))c.path=[]
  c.pathIndex=0;c.progressTimer=0;c.lastGoalDistance=Infinity;c.repathCooldown=0
}
 private sendShopperToExit(c:Shopper):void{const first=new THREE.Vector3(0,0,10.2),second=new THREE.Vector3(0,0,12.2),outside=new THREE.Vector3(0,0,14.8);const routeA=this.findShopperPath(c.root.position,first),routeB=this.findShopperPath(first,second),routeC=this.findShopperPath(second,outside);c.target.set(0,0,15);c.path=[...routeA,...routeB,...routeC,outside.clone()];c.pathIndex=0;c.blockedTimer=0;c.progressTimer=0;c.lastGoalDistance=Infinity;if(this.navigationReady)this.shopperSteering.setTarget(String(c.aiOrder),{x:outside.x,y:0,z:outside.z})}
 private repathAroundFixture(c:Shopper):boolean{
  const start=c.root.position.clone(),goal=c.target.clone()
  const near=this.obstacles.map(o=>({o,dx:Math.max(Math.abs(start.x-o.x)-o.w/2,0),dz:Math.max(Math.abs(start.z-o.z)-o.d/2,0)})).filter(item=>Math.hypot(item.dx,item.dz)<3.6).sort((a,b)=>Math.hypot(a.dx,a.dz)-Math.hypot(b.dx,b.dz))
  for(const {o} of near){
   const pad=.78
   const candidates=[new THREE.Vector3(o.x-o.w/2-pad,0,o.z-o.d/2-pad),new THREE.Vector3(o.x+o.w/2+pad,0,o.z-o.d/2-pad),new THREE.Vector3(o.x-o.w/2-pad,0,o.z+o.d/2+pad),new THREE.Vector3(o.x+o.w/2+pad,0,o.z+o.d/2+pad),new THREE.Vector3(o.x-o.w/2-pad,0,o.z),new THREE.Vector3(o.x+o.w/2+pad,0,o.z),new THREE.Vector3(o.x,0,o.z-o.d/2-pad),new THREE.Vector3(o.x,0,o.z+o.d/2+pad)]
   const choices=candidates.filter(p=>Math.abs(p.x)<13.8&&p.z>-13.8&&p.z<13.1&&!this.shopperSpotBlocked(p.x,p.z)&&!this.shoppers.some(other=>other!==c&&other.root.position.distanceTo(p)<.85)).map(p=>{const first=this.findShopperPath(start,p);const second=this.findShopperPath(p,goal);return{p,first,second}}).filter(item=>this.shopperRouteReaches(item.first,start,item.p)&&this.shopperRouteReaches(item.second,item.p,goal)).sort((a,b)=>a.first.length+a.second.length-(b.first.length+b.second.length))
   if(choices.length){const choice=choices[0];c.path=[...choice.first,...choice.second];c.pathIndex=0;return true}
  }
  return false
 }
 private repathAroundCrowd(c:Shopper):boolean{
  const toward=new THREE.Vector3(c.target.x-c.root.position.x,0,c.target.z-c.root.position.z)
  if(toward.lengthSq()<.01)return false
  toward.normalize()
  const side=new THREE.Vector3(-toward.z,0,toward.x)
  const blockers=this.shoppers.filter(other=>other!==c&&other.phase!=='leave').map(other=>({other,d:other.root.position.distanceTo(c.root.position),ahead:(other.root.position.x-c.root.position.x)*toward.x+(other.root.position.z-c.root.position.z)*toward.z})).filter(item=>item.d<1.8&&item.ahead>-.45)
  if(!blockers.length)return false
  const choices:[number,THREE.Vector3,THREE.Vector3[]][]=[]
  for(const sign of [c.avoidanceSide,-c.avoidanceSide]){
   const detour=c.root.position.clone().addScaledVector(side,sign*1.35)
   if(Math.abs(detour.x)>13.5||detour.z< -14||detour.z>13.1||this.shopperSpotBlocked(detour.x,detour.z)||!this.segmentClear(c.root.position,detour))continue
   const nearby=this.shoppers.filter(other=>other!==c).reduce((cost,other)=>{const distance=other.root.position.distanceTo(detour);return cost+(distance<1.05?(1.05-distance)*3:0)},0)
   if(nearby>1.5)continue
   const route=this.findShopperPath(detour,c.target)
   if(!this.shopperRouteReaches(route,detour,c.target))continue
   const routeLength=route.reduce((sum,p,index)=>sum+p.distanceTo(index?route[index-1]:detour),0)
   choices.push([routeLength+nearby,detour,route])
  }
  choices.sort((a,b)=>a[0]-b[0])
  const choice=choices[0]
  if(!choice)return false
  c.avoidanceSide=Math.sign(choice[1].clone().sub(c.root.position).dot(side))||c.avoidanceSide
  c.path=[choice[1],...choice[2]]
  c.pathIndex=0
  c.repathCooldown=.9
  c.lastGoalDistance=Infinity
  return true
}
 private repathShoppers():void{for(const shopper of this.shoppers)this.setShopperTarget(shopper,shopper.target.x,shopper.target.z)}
 private refreshQueuePositions():void{
  for(const c of this.shoppers.filter(shopper=>shopper.phase==='queue')){
   const reservation=this.checkoutQueue.get(String(c.aiOrder))??this.checkoutQueue.join(String(c.aiOrder),c.lane<0?-1:1)
   c.queueSlot=reservation.slot;c.lane=reservation.lane<0?-3.4:3.4
   const {x,z}=reservation.target
   if(Math.hypot(c.target.x-x,c.target.z-z)>.35)this.setShopperTarget(c,x,z)
  }
 }
 private getFixtureApproachPoint(fixture:PlacedFixture,from:THREE.Vector3):THREE.Vector3|undefined{const def=fixtureCatalog.find(item=>item.id===fixture.id)!;const rotated=Math.abs(Math.sin(fixture.yaw))>.5,width=rotated?def.depth:def.width,depth=rotated?def.width:def.depth,gap=.38;const frontLocal=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),fixture.yaw);const sideLocal=new THREE.Vector3(1,0,0).applyAxisAngle(new THREE.Vector3(0,1,0),fixture.yaw);const candidates=[new THREE.Vector3(fixture.x,0,fixture.z).addScaledVector(frontLocal,depth/2+gap),new THREE.Vector3(fixture.x,0,fixture.z).addScaledVector(frontLocal,-depth/2-gap),new THREE.Vector3(fixture.x,0,fixture.z).addScaledVector(sideLocal,width/2+gap),new THREE.Vector3(fixture.x,0,fixture.z).addScaledVector(sideLocal,-width/2-gap)];return candidates.filter(point=>Math.abs(point.x)<14&&point.z>-14&&point.z<14&&!this.shopperSpotBlocked(point.x,point.z)).map(point=>({point,path:this.findShopperPath(from,point)})).filter(candidate=>candidate.path.length>0&&candidate.path[candidate.path.length-1].distanceTo(candidate.point)<.58).sort((a,b)=>a.path.reduce((sum,p,i)=>sum+p.distanceTo(i?a.path[i-1]:from),0)-b.path.reduce((sum,p,i)=>sum+p.distanceTo(i?b.path[i-1]:from),0))[0]?.point}
 private buildShoppingPlan(from:THREE.Vector3,profile:ShopperProfile=createShopperProfile()):ShoppingStop[]{const candidates:{stop:ShoppingStop;score:number}[]=[];for(const product of products){if(this.priceTiers.get(product.id)==='very-high'&&shouldSuppressVeryHighDemand(Math.random(),product.id===this.shortageProductId))continue;const reserved=this.stockReservations.get(product.id)??0;if(product.qty<=reserved)continue;const fixture=this.fixtures.filter(item=>this.fixtureAccepts(item,product)&&item.displayedProducts.some(display=>display.id===product.id)).map(item=>({fixture:item,approach:this.getFixtureApproachPoint(item,from)})).filter(item=>item.approach).sort((a,b)=>a.approach!.distanceTo(from)-b.approach!.distanceTo(from))[0]?.fixture;if(!fixture)continue;const basePrice=this.basePrices.get(product.id)??product.price,tier=this.priceTiers.get(product.id)??'maintain',preferred=product.category===profile.preferredCategory,score=scoreProductForShopper(profile,product.price,basePrice,tier,preferred,Math.random());candidates.push({stop:{id:product.id,fixture},score})}if(profile.personality==='random'){for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]]}}else candidates.sort((a,b)=>b.score-a.score);const selected=candidates.slice(0,shopperItemCount(profile,candidates.length)).map(candidate=>candidate.stop);for(const stop of selected)this.stockReservations.set(stop.id,(this.stockReservations.get(stop.id)??0)+1);return selected}
 private releaseReservation(id:string):void{const remaining=(this.stockReservations.get(id)??0)-1;if(remaining>0)this.stockReservations.set(id,remaining);else this.stockReservations.delete(id)}
 private releaseShoppingPlan(shopper:Shopper,fromIndex=shopper.shoppingIndex):void{for(let index=fromIndex;index<shopper.shoppingPlan.length;index++)this.releaseReservation(shopper.shoppingPlan[index].id)}
 private returnShopperBasket(shopper:Shopper):void{for(let i=0;i<shopper.basketProducts.length;i++){const id=shopper.items[i],item=shopper.basketProducts[i],product=products.find(candidate=>candidate.id===id),stop=shopper.shoppingPlan.find(candidate=>candidate.id===id);shopper.basket.remove(item);if(product){product.qty=Math.min(product.max,product.qty+1);if(stop&&this.fixtures.includes(stop.fixture)&&stop.fixture.displayCount<this.fixtureDisplayCapacity(stop.fixture.id)){item.scale.setScalar(1);this.positionShelfProduct(item,stop.fixture,stop.fixture.displayedProducts.length);stop.fixture.mesh.add(item);stop.fixture.displayedProducts.push({id,mesh:item});stop.fixture.displayCount=stop.fixture.displayedProducts.length}else this.disposeProductMesh(item)}else this.disposeProductMesh(item)}shopper.basketProducts=[];shopper.items=[]}
 private finishShoppingTrip(shopper:Shopper):void{this.releaseShoppingPlan(shopper);shopper.shoppingIndex=shopper.shoppingPlan.length;const queueAhead=this.shoppers.filter(other=>other.phase==='queue').length;if(shopper.profile.personality==='impatient'&&queueAhead>=shopper.profile.queueLimit){this.returnShopperBasket(shopper);shopper.phase='leave';this.sendShopperToExit(shopper);return}if(shopper.items.length){shopper.phase='queue';shopper.queueTimer=0;shopper.timer=this.cashierSeconds>0?Math.max(2,8-this.staff*1.6):999;this.checkoutQueue.join(String(shopper.aiOrder),shopper.lane<0?-1:1);this.refreshQueuePositions();if(!this.activeCustomer)this.activeCustomer=shopper}else{shopper.phase='leave';this.sendShopperToExit(shopper)}}
 private abandonImpatientQueue(shopper:Shopper):void{this.returnShopperBasket(shopper);this.checkoutQueue.leave(String(shopper.aiOrder));shopper.phase='leave';this.sendShopperToExit(shopper);if(this.activeCustomer===shopper)this.activeCustomer=this.shoppers.find(other=>other!==shopper&&other.phase==='queue')??null;this.refreshQueuePositions();this.toast('The checkout queue was too long. This shopper put their items back and left.') }
 private findShopperAlternative(shopper:Shopper,missing:ShoppingStop):ShoppingStop|undefined{
  const planned=new Set(shopper.shoppingPlan.filter((_,index)=>index!==shopper.shoppingIndex).map(stop=>stop.id)),candidates:{stop:ShoppingStop;score:number}[]=[]
  const missingCategory=products.find(product=>product.id===missing.id)?.category
  for(const product of products){
   if(product.id===missing.id||planned.has(product.id))continue
   if(this.priceTiers.get(product.id)==='very-high'&&shouldSuppressVeryHighDemand(Math.random(),product.id===this.shortageProductId))continue
   const reserved=this.stockReservations.get(product.id)??0
   if(product.qty<=reserved)continue
   for(const fixture of this.fixtures){
    if(!this.fixtureAccepts(fixture,product)||!fixture.displayedProducts.some(display=>display.id===product.id))continue
    const approach=this.getFixtureApproachPoint(fixture,shopper.root.position)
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
  const product=products.find(item=>item.id===stop.id),displayIndex=stop.fixture.displayedProducts.findIndex(item=>item.id===stop.id),priceTooHigh=!!product&&(shopper.profile.personality==='budget'||shopper.profile.personality==='careful')&&product.price>(this.basePrices.get(product.id)??product.price)*1.28
  if(!product||product.qty<=0||!this.fixtures.includes(stop.fixture)||displayIndex<0||priceTooHigh){
   const alternative=this.findShopperAlternative(shopper,stop)
   if(alternative){shopper.shoppingPlan[shopper.shoppingIndex]=alternative;this.stockReservations.set(alternative.id,(this.stockReservations.get(alternative.id)??0)+1);const approach=this.getFixtureApproachPoint(alternative.fixture,shopper.root.position);if(approach){shopper.timer=shopper.profile.browseSeconds*(.75+Math.random()*.65);this.setShopperTarget(shopper,approach.x,approach.z);this.toast(priceTooHigh?'That price is too high. Comparing a cheaper alternative.':'That shelf was empty. Checking a stocked alternative nearby.');this.publish();return}this.releaseReservation(alternative.id)}
  }else{
   const [display]=stop.fixture.displayedProducts.splice(displayIndex,1)
   stop.fixture.mesh.remove(display.mesh)
   stop.fixture.displayCount=stop.fixture.displayedProducts.length
   const inspected=display.mesh
   shopper.arms[0].rotation.x=-.72
   if(Math.random()<shopper.profile.returnChance){this.positionShelfProduct(inspected,stop.fixture,stop.fixture.displayedProducts.length);stop.fixture.mesh.add(inspected);stop.fixture.displayedProducts.push({id:product.id,mesh:inspected});stop.fixture.displayCount=stop.fixture.displayedProducts.length}
   else{product.qty--;inspected.scale.setScalar(.62);const slot=shopper.basketProducts.length;inspected.position.set((slot%2-.5)*.17,.16+Math.floor(slot/2)*.015,(Math.floor(slot/2)-.5)*.12);shopper.basket.add(inspected);shopper.basketProducts.push(inspected);shopper.items.push(stop.id)}
  }
  shopper.shoppingIndex++
  if(shopper.shoppingIndex>=shopper.shoppingPlan.length){this.finishShoppingTrip(shopper);return}
  const next=shopper.shoppingPlan[shopper.shoppingIndex],approach=this.getFixtureApproachPoint(next.fixture,shopper.root.position)
  if(!approach){this.finishShoppingTrip(shopper);return}
  shopper.timer=shopper.profile.browseSeconds*(.75+Math.random()*.65)
  this.setShopperTarget(shopper,approach.x,approach.z)
  this.publish()
 }
 private makeShopper(profile:ShopperProfile):{root:THREE.Group;basket:THREE.Group;arms:THREE.Group[];legs:THREE.Group[];head:THREE.Group;child?:THREE.Group}{
  const root=new THREE.Group(),shirt=mat(['#226d63','#713b83','#d17b30','#345886','#ac3f49','#557e42','#916632','#39808b','#c05728','#614c82','#47735f','#ad7858'][Math.floor(Math.random()*12)]),skin=mat(['#70452f','#8f5c40','#ad7654','#c48d6b','#d49d7c','#bd825c'][Math.floor(Math.random()*6)]),hair=mat(profile.ageGroup==='elderly'?'#b8b6ad':['#292421','#50382d','#18191d','#794d34','#332e4b','#9a6942'][Math.floor(Math.random()*6)]),pants=mat(['#364357','#4d4a3e','#303e46','#695546','#41425a','#323c37'][Math.floor(Math.random()*6)]);
  const height=profile.ageGroup==='elderly'?.94:profile.ageGroup==='teen'?.92:profile.ageGroup==='parent'?.99:1+Math.random()*.09,torso=new THREE.Mesh(new THREE.CapsuleGeometry(.27,.4,4,10),shirt);torso.position.y=1.04*height;torso.scale.set(1,height,1);torso.castShadow=true;root.add(torso);
  const head=new THREE.Group();head.position.y=1.45*height;const face=new THREE.Mesh(new THREE.SphereGeometry(.225,14,12),skin);face.position.y=.12;face.castShadow=true;head.add(face);const hairCap=new THREE.Mesh(new THREE.SphereGeometry(.229,12,8),hair);hairCap.scale.y=.45;hairCap.position.set(0,.27,-.015);head.add(hairCap);const eyeMat=mat('#272323');for(const x of [-.075,.075]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.022,8,6),eyeMat);eye.position.set(x,.14,.202);head.add(eye)}if(profile.ageGroup==='elderly'){const glasses=mat('#4b514f');for(const x of [-.075,.075]){const lens=new THREE.Mesh(new THREE.TorusGeometry(.055,.008,5,12),glasses);lens.position.set(x,.145,.204);head.add(lens)}const bridge=new THREE.Mesh(new THREE.BoxGeometry(.06,.012,.012),glasses);bridge.position.set(0,.145,.205);head.add(bridge)}root.add(head);
  const arms:THREE.Group[]=[],legs:THREE.Group[]=[],sleeve=new THREE.CapsuleGeometry(.075,.27,3,7),limb=new THREE.CapsuleGeometry(.09,.29,3,7);for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(side*.32,1.19*height,0);const upper=new THREE.Mesh(sleeve,shirt);upper.position.y=-.20;upper.rotation.z=side*.12;arm.add(upper);const hand=new THREE.Mesh(new THREE.SphereGeometry(.075,8,6),skin);hand.position.y=-.42;arm.add(hand);root.add(arm);arms.push(arm);const leg=new THREE.Group();leg.position.set(side*.14,.44,0);const lower=new THREE.Mesh(limb,pants);lower.position.y=-.20;leg.add(lower);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.15,.09,.25),mat('#41352e'));shoe.position.set(0,-.4,.055);leg.add(shoe);root.add(leg);legs.push(leg)}
  if(profile.personality==='premium'){const scarf=new THREE.Mesh(new THREE.TorusGeometry(.23,.035,6,14),mat('#c39a55'));scarf.rotation.x=Math.PI/2;scarf.position.y=1.31;root.add(scarf)}
  const basket=new THREE.Group();basket.position.set(.42,.56,.15);const orange=mat('#c56d37'),basketParts=[box(.43,.055,.34,'#a95b31'),box(.43,.045,.04,'#d58042'),box(.43,.045,.04,'#d58042'),box(.04,.32,.34,'#bf6535'),box(.04,.32,.34,'#bf6535')];basketParts[0].position.y=.08;basketParts[1].position.set(0,.30,.15);basketParts[2].position.set(0,.30,-.15);basketParts[3].position.set(-.195,.16,0);basketParts[4].position.set(.195,.16,0);for(const part of basketParts){part.material=orange;basket.add(part)}for(const x of [-.13,0,.13])for(const z of [-.10,.10]){const rail=box(.025,.22,.025,'#d6864a');rail.position.set(x,.18,z);basket.add(rail)}root.add(basket);
  let child:THREE.Group|undefined;if(profile.hasChild){child=new THREE.Group();child.position.set(-.48,0,-.18);const kidShirt=mat(['#e9a54b','#6aa8cc','#d76b75','#87a858'][Math.floor(Math.random()*4)]),kidSkin=mat(['#8f5c40','#ad7654','#c48d6b'][Math.floor(Math.random()*3)]),body=new THREE.Mesh(new THREE.CapsuleGeometry(.15,.24,3,8),kidShirt);body.position.y=.51;child.add(body);const kidHead=new THREE.Mesh(new THREE.SphereGeometry(.145,10,8),kidSkin);kidHead.position.y=.82;child.add(kidHead);const cap=new THREE.Mesh(new THREE.SphereGeometry(.15,10,8),mat('#433a38'));cap.scale.y=.4;cap.position.set(0,.94,-.01);child.add(cap);root.add(child)}
  return{root,basket,arms,legs,head,child}
 }
 private spawnShopper():void{if(!this.shopOpen)return;const profile=createShopperProfile(),{root,basket,arms,legs,head,child}=this.makeShopper(profile),x=(Math.random()-.5)*1.5,z=this.navigationReady?14.8:15.2;root.position.set(x,0,z);const shoppingPlan=this.buildShoppingPlan(root.position,profile);if(!shoppingPlan.length)return;const approach=this.getFixtureApproachPoint(shoppingPlan[0].fixture,root.position);if(!approach){for(const stop of shoppingPlan)this.releaseReservation(stop.id);return}this.scene.add(root);const shopper:Shopper={aiOrder:this.nextShopperOrder++,root,target:new THREE.Vector3(x,0,0),path:[],pathIndex:0,phase:'shop',timer:.5+Math.random()*profile.browseSeconds,basket,basketProducts:[],scannedProducts:[],items:[],shoppingPlan,shoppingIndex:0,scanned:0,paymentPreference:Math.random()<.55?'cash':'card',queueSlot:-1,lane:Math.random()<.5?-3.4:3.4,arms,legs,animationTime:Math.random()*5,profile,head,child,lookTimer:2+Math.random()*6,lookTarget:0,blockedTimer:0,queueTimer:0,progressTimer:0,recoveryFailures:0,repathCooldown:0,lastGoalDistance:Infinity,avoidanceSide:Math.random()<.5?-1:1,velocity:new THREE.Vector3()};this.shoppers.push(shopper);if(this.navigationReady)this.shopperSteering.register({id:String(shopper.aiOrder),position:{x,y:0,z},speed:profile.walkSpeed,radius:.28,patience:profile.queueLimit});this.setShopperTarget(shopper,approach.x,approach.z)}
 private chooseShopperVelocity(c:Shopper,toward:THREE.Vector3,speed:number,dt:number):THREE.Vector3{
  if(toward.lengthSq()<.001)return new THREE.Vector3()
  const desired=toward.clone().normalize(),horizon=1.05,probeTime=Math.max(.28,Math.min(.5,dt*4)),side=c.avoidanceSide
  const angles=[0,.34*side,-.34*side,.78*side,-.78*side],fractions=[1,.72],previousDirection=c.velocity.lengthSq()>.09?c.velocity.clone().normalize():desired
  const selfOrder=c.aiOrder
  // A deterministic right-of-way rule prevents two neighbours from yielding to
  // each other forever. The lower permanent AI order advances; the follower waits.
  for(const other of this.shoppers){
   if(other===c||other.phase==='leave'&&c.phase==='leave')continue
   const relative=other.root.position.clone().sub(c.root.position),distance=relative.length()
   if(distance<.7&&relative.dot(desired)>.18&&other.aiOrder<selfOrder)return new THREE.Vector3()
  }
  let best=new THREE.Vector3(),bestScore=-Infinity
  for(const angle of angles)for(const fraction of fractions){
   const direction=desired.clone().applyAxisAngle(new THREE.Vector3(0,1,0),angle),candidateVelocity=direction.multiplyScalar(speed*fraction),probe=c.root.position.clone().addScaledVector(candidateVelocity,probeTime)
   if(!this.segmentClear(c.root.position,probe))continue
   const forwardAlignment=candidateVelocity.clone().normalize().dot(desired)
   if(forwardAlignment<.35)continue
   let collisionCost=0
   for(const other of this.shoppers){
    if(other===c||other.phase==='leave'&&c.phase==='leave'&&other.root.position.distanceTo(c.root.position)>2.2)continue
    const relativePosition=other.root.position.clone().sub(c.root.position),relativeVelocity=other.velocity.clone().sub(candidateVelocity),denominator=relativeVelocity.lengthSq(),closestTime=denominator>.0001?clamp(-relativePosition.dot(relativeVelocity)/denominator,0,horizon):0,closest=relativePosition.addScaledVector(relativeVelocity,closestTime).length(),minimumGap=.76
    if(closest<minimumGap){const overlap=minimumGap-closest;collisionCost+=overlap*overlap*13+(closestTime<horizon*.3?1.4:0)}
   }
   const alignment=candidateVelocity.dot(desired),continuity=previousDirection.dot(candidateVelocity.clone().normalize()),sideBias=Math.abs(angle)>.2&&Math.sign(angle)===side?.08:0,slowCost=(1-fraction)*.3,score=alignment*3.1+continuity*.8-collisionCost-slowCost+sideBias
   if(score>bestScore){bestScore=score;best.copy(candidateVelocity)}
  }
  // Never return a reverse or sideways correction. A blocked shopper must wait
  // for the deterministic yielding rule or trigger recovery, not walk backwards.
  if(best.lengthSq()>.001&&best.clone().normalize().dot(desired)<.5)best.set(0,0,0)
  if(best.lengthSq()<.001){
   const fallback=desired.clone().multiplyScalar(speed*.3)
   if(this.segmentClear(c.root.position,c.root.position.clone().addScaledVector(fallback,probeTime)))return fallback
   return new THREE.Vector3()
  }
  return best
 }
 private recoverShopperPath(c:Shopper):boolean{
  const start=c.root.position.clone(),goal=c.target.clone(),candidates:THREE.Vector3[]=[]
  for(const radius of [1,1.55,2.15,2.8])for(let i=0;i<16;i++){const angle=i*Math.PI/8;candidates.push(start.clone().add(new THREE.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius)))}
  const choices=candidates.filter(point=>Math.abs(point.x)<13.8&&point.z> -13.8&&point.z<13.1&&!this.shopperSpotBlocked(point.x,point.z)&&!this.shoppers.some(other=>other!==c&&other.root.position.distanceTo(point)<.82)).map(point=>{const first=this.findShopperPath(start,point),second=this.findShopperPath(point,goal),validFirst=this.shopperRouteReaches(first,start,point),validSecond=this.shopperRouteReaches(second,point,goal);return{point,first,second,validFirst,validSecond,score:start.distanceTo(point)+point.distanceTo(goal)}}).filter(item=>item.validFirst&&item.validSecond).sort((a,b)=>a.score-b.score)
  if(choices.length){const choice=choices[0];c.path=[...choice.first,...choice.second];c.pathIndex=0;c.lastGoalDistance=Infinity;return true}
  const direct=this.findShopperPath(start,goal)
  if(this.shopperRouteReaches(direct,start,goal)){c.path=direct;c.pathIndex=0;c.lastGoalDistance=Infinity;return true}
  return false
 }
 private updateShoppers(dt:number):void{for(const c of [...this.shoppers]){c.repathCooldown=Math.max(0,c.repathCooldown-dt);if(c.phase==='queue')c.queueTimer+=dt;if(c.phase==='queue'&&c.profile.personality==='impatient'){const queueAhead=this.shoppers.filter(other=>other.phase==='queue').indexOf(c);if(queueAhead>=c.profile.queueLimit||c.queueTimer>=14){this.abandonImpatientQueue(c);continue}}if(c.phase==='queue'&&this.cashierSeconds>0&&c.root.position.distanceTo(c.target)<.5){c.timer-=dt;if(c.timer<=0){const transaction=this.ensureCheckout(c);while(transaction.stage==='customer-arrives'||transaction.stage==='scanning'){this.moveNextItemToConveyor(c);transaction.scanNext()}if(transaction.stage==='payment-selection')transaction.selectPayment('cash');if(transaction.stage==='processing')transaction.acceptCash(transaction.total);this.syncCheckoutFields(c);this.settleCheckout(c);this.toast('Your cashier completed the customer payment.')}}if(c.phase==='queue'&&c.checkoutSettled){this.addShopperBag(c);c.phase='leave';this.sendShopperToExit(c);this.refreshQueuePositions()}if(c.phase==='queue'&&c.root.position.distanceTo(c.target)<.48){c.path=[c.target.clone()];c.pathIndex=0;c.velocity.set(0,0,0)}if(c.path.length===0&&c.repathCooldown<=0){const repaired=this.recoverShopperPath(c)||this.repathAroundFixture(c);c.repathCooldown=repaired?1.15:.55;if(repaired){c.blockedTimer=0;c.progressTimer=0;c.lastGoalDistance=Infinity}}let waypoint=c.path[c.pathIndex];const v=waypoint?new THREE.Vector3(waypoint.x-c.root.position.x,0,waypoint.z-c.root.position.z):new THREE.Vector3();while(v.length()<.24&&c.pathIndex<c.path.length-1){c.pathIndex++;waypoint=c.path[c.pathIndex];v.set(waypoint.x-c.root.position.x,0,waypoint.z-c.root.position.z)}if(waypoint&&c.pathIndex>=c.path.length-1&&v.length()<.24&&c.root.position.distanceTo(c.target)>.58){c.path=[]}let moving=v.length()>.14;const crowdSnapshot=this.navigationReady?this.shopperSteering.snapshot(String(c.aiOrder)):undefined;if(crowdSnapshot){c.root.position.set(crowdSnapshot.position.x,0,crowdSnapshot.position.z);c.velocity.set(crowdSnapshot.velocity.x,0,crowdSnapshot.velocity.z);moving=false;if(crowdSnapshot.stuck&&c.repathCooldown<=0){console.warn(`[customer-ai] recovery no-progress shopper=${c.aiOrder}`);c.repathCooldown=1.2;this.shopperSteering.setTarget(String(c.aiOrder),{x:c.target.x,y:0,z:c.target.z})}}if(moving){
  const speed=c.phase==='leave'?Math.max(1.9,c.profile.walkSpeed*1.3):c.profile.walkSpeed*(.95+.05*Math.sin(c.animationTime*.3)),desiredVelocity=this.chooseShopperVelocity(c,v,speed,dt)
  if(desiredVelocity.lengthSq()>.001){
   const displacement=desiredVelocity.clone().multiplyScalar(dt)
   const alignment=desiredVelocity.clone().normalize().dot(v.clone().normalize())
   const arrivalRadius=c.pathIndex<c.path.length-1?.24:.14
   if(v.length()>arrivalRadius){
    const maxForwardStep=Math.max(0,v.length()-arrivalRadius),forwardStep=displacement.dot(v.clone().normalize())
    if(forwardStep>maxForwardStep)displacement.addScaledVector(v.clone().normalize(),maxForwardStep-forwardStep)
   }
   const nextPosition=c.root.position.clone().add(displacement)
   if(this.segmentClear(c.root.position,nextPosition)){
    const actualVelocity=dt>0?displacement.clone().divideScalar(dt):new THREE.Vector3()
    c.velocity.copy(actualVelocity);c.root.position.copy(nextPosition);const heading=Math.atan2(actualVelocity.x,actualVelocity.z),turn=Math.atan2(Math.sin(heading-c.root.rotation.y),Math.cos(heading-c.root.rotation.y));c.root.rotation.y+=turn*(1-Math.exp(-8*dt));c.animationTime+=dt*(4.4+actualVelocity.length()*1.5);for(let i=0;i<2;i++){c.arms[i].rotation.x=Math.sin(c.animationTime+i*Math.PI)*.36;c.legs[i].rotation.x=Math.sin(c.animationTime+i*Math.PI)*.48}
    if(alignment>.72)c.blockedTimer=Math.max(0,c.blockedTimer-dt*1.5);else c.blockedTimer+=dt*.35
   }else{c.velocity.set(0,0,0);moving=false;c.blockedTimer+=dt}
  }else{c.velocity.set(0,0,0);moving=false;c.blockedTimer+=dt}
  const remaining=waypoint.distanceTo(c.root.position)
  if(remaining<c.lastGoalDistance-.025){c.lastGoalDistance=remaining;c.progressTimer=0}else c.progressTimer+=dt
  if((c.blockedTimer>.7||c.progressTimer>1.25)&&c.repathCooldown<=0){
   const repaired=this.repathAroundCrowd(c)||this.repathAroundFixture(c)||(c.phase!=='queue'&&this.recoverShopperPath(c))
   if(!repaired){c.recoveryFailures++;const approach=c.phase==='shop'?this.getFixtureApproachPoint(c.shoppingPlan[c.shoppingIndex]?.fixture,c.root.position):undefined;if(approach)this.setShopperTarget(c,approach.x,approach.z);else if(c.phase==='leave')this.sendShopperToExit(c);if(c.recoveryFailures>=3){if(c.phase==='shop'||c.phase==='queue'){if(c.phase==='shop')this.releaseShoppingPlan(c);this.returnShopperBasket(c);c.phase='leave';this.sendShopperToExit(c);this.refreshQueuePositions()}else{c.root.position.set(0,0,13.35);c.velocity.set(0,0,0);c.target.set(0,0,15);c.path=[new THREE.Vector3(0,0,14.4),new THREE.Vector3(0,0,15)];c.pathIndex=0}c.recoveryFailures=0}}else c.recoveryFailures=0
   c.repathCooldown=repaired?1.15:.55
   c.blockedTimer=0;c.progressTimer=0;c.lastGoalDistance=Infinity
  }
 }if(!moving){c.velocity.set(0,0,0);for(const limb of c.legs)limb.rotation.x*=.72;for(const arm of c.arms)arm.rotation.x*=.72;if(c.phase==='shop'&&c.root.position.distanceTo(c.target)<.9){const reach=.5+.5*Math.sin(this.t*3.8);c.arms[0].rotation.x=-.85*reach;c.arms[0].rotation.z=.12}c.lookTimer-=dt;if(c.lookTimer<=0){c.lookTarget=(Math.random()-.5)*1.15;c.lookTimer=1.5+Math.random()*4.5}}c.head.rotation.y+=(c.lookTarget-c.head.rotation.y)*(1-Math.exp(-3.2*dt));if(c.child){c.child.position.x=-.48+Math.sin(c.animationTime*.35)*.035;c.child.position.y=Math.abs(Math.sin(c.animationTime*.62))*.035}if(c.phase==='shop'&&c.root.position.distanceTo(c.target)<.48){c.timer-=dt;if(c.timer<=0)this.completeShoppingStop(c)}if(c.phase==='leave'&&c.root.position.z>14){this.releaseShoppingPlan(c);this.shopperSteering.unregister(String(c.aiOrder));this.scene.remove(c.root);this.generateCustomerWaste(c.root.position.x);for(const mesh of c.scannedProducts){this.scene.remove(mesh);this.disposeProductMesh(mesh)}for(const mesh of c.basketProducts)this.disposeProductMesh(mesh);this.shoppers=this.shoppers.filter(shopper=>shopper!==c);this.refreshQueuePositions()}}}
 private disposeProductMesh(group:THREE.Group):void{const shared=new Set<THREE.Material>(productLabelCache.values());group.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh;mesh.geometry.dispose();for(const material of(Array.isArray(mesh.material)?mesh.material:[mesh.material]))if(!shared.has(material))material.dispose()}})}
 private mountCarriedParcel(parcel:THREE.Group):void{const parent=this.model??this.playerMesh;parcel.parent?.remove(parcel);parcel.position.set(0,1.08,.62);parcel.rotation.set(0,0,0);parcel.visible=true;parent.add(parcel);this.carryMesh=parcel;if(this.carryHands)this.carryHands.parent?.remove(this.carryHands);const hands=new THREE.Group(),skin=mat('#bb815e'),shirt=mat('#155f53');for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(side*.37,1.2,.50);arm.rotation.x=-.85;const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.065,.22,3,8),shirt);sleeve.position.y=-.08;arm.add(sleeve);const hand=new THREE.Mesh(new THREE.SphereGeometry(.075,10,8),skin);hand.position.set(-side*.04,-.22,.04);arm.add(hand);hands.add(arm)}parent.add(hands);this.carryHands=hands}
 private persistGameState():void{if(!this.storage)return;const save:GameSave={version:1,day:this.day,electricityDebt:this.electricityDebt,cash:this.cash,revenue:this.revenue,served:this.served,level:this.level,shopOpen:this.shopOpen,cashRevenue:this.cashRevenue,cardRevenue:this.cardRevenue,mobileRevenue:this.mobileRevenue,transactionCount:this.transactionCount,reputation:this.reputation,transactionHistory:this.transactionHistory,player:{x:this.player.x,z:this.player.z,yaw:this.yaw,avatarYaw:this.avatarYaw,pitch:this.pitch,camera:this.cameraMode},stock:products.map(p=>({id:p.id,qty:p.qty,price:p.price,tier:this.priceTiers.get(p.id)??'maintain'})),fixtures:this.fixtures.map(f=>({id:f.id,x:f.x,z:f.z,yaw:f.yaw,products:f.displayedProducts.map(d=>d.id)})),droppedFixtures:this.droppedFixtures.map(f=>({id:f.id,x:f.x,z:f.z,yaw:f.yaw,products:f.displayedProducts.map(d=>d.id)})),deliveries:this.deliveries.map(d=>({id:d.id,qty:d.qty})),carrying:this.carrying?{id:this.carrying.id,qty:this.carrying.qty}:null,dropped:this.droppedPackages.map(d=>({id:d.id,qty:d.qty,x:d.mesh.position.x,z:d.mesh.position.z})),carryingFixture:this.carryingFixture??null};writeGameSave(save,this.storage)}
 private restoreGame(save:GameSave|null):void{if(!save)return;this.hasLoadedSave=true;this.day=save.day??1;this.electricityDebt=save.electricityDebt??0;this.cash=save.cash;this.revenue=save.revenue;this.cashRevenue=save.cashRevenue??0;this.cardRevenue=save.cardRevenue??0;this.mobileRevenue=save.mobileRevenue??0;this.transactionCount=save.transactionCount??0;this.reputation=save.reputation??100;this.transactionHistory=save.transactionHistory??[];this.served=save.served;this.level=save.level;this.shopOpen=save.shopOpen;this.carryingFixture=save.carryingFixture as FixtureId|null??undefined;this.player.set(save.player.x,0,save.player.z);this.yaw=save.player.yaw;this.avatarYaw=save.player.avatarYaw;this.pitch=save.player.pitch;this.cameraMode=save.player.camera;for(const item of save.stock){const product=products.find(p=>p.id===item.id);if(product){product.qty=Math.min(product.max,item.qty);product.price=item.price;this.priceTiers.set(item.id,item.tier)}}for(const old of this.fixtures)this.scene.remove(old.mesh);this.obstacles=this.obstacles.filter(o=>!this.fixtures.some(f=>o.x===f.x&&o.z===f.z));this.fixtures=[];const restoreDisplays=(fixture:PlacedFixture,ids:string[])=>{for(const id of ids){const product=products.find(p=>p.id===id);if(product&&this.fixtureAccepts(fixture,product))this.addShelfProducts(product,1,fixture)}};for(const item of save.fixtures){if(!fixtureCatalog.some(f=>f.id===item.id))continue;const desiredX=clamp(item.x,-12,12),desiredZ=clamp(item.z,-11,10),safe=this.findSafeRestoredFixturePosition(item.id as FixtureId,desiredX,desiredZ,item.yaw),fixture=this.addPlacedFixture(item.id as FixtureId,safe.x,safe.z,item.yaw);restoreDisplays(fixture,item.products)}for(const item of save.droppedFixtures){if(!fixtureCatalog.some(f=>f.id===item.id))continue;const mesh=this.makeFixtureMesh(item.id as FixtureId);mesh.position.set(item.x,0,item.z);mesh.rotation.y=item.yaw;this.scene.add(mesh);const fixture:PlacedFixture={id:item.id as FixtureId,name:fixtureCatalog.find(f=>f.id===item.id)!.name,mesh,x:item.x,z:item.z,yaw:item.yaw,displayCount:0,displayedProducts:[]};restoreDisplays(fixture,item.products);this.droppedFixtures.push({...fixture})}for(const item of save.deliveries){const product=products.find(p=>p.id===item.id);if(product){const parcel=this.makeParcel(product);this.deliveries.push({id:item.id,qty:item.qty,mesh:parcel});this.scene.add(parcel)}}for(const item of save.dropped){const product=products.find(p=>p.id===item.id);if(product){const parcel=this.makeParcel(product);parcel.position.set(item.x,0,item.z);this.scene.add(parcel);this.droppedPackages.push({id:item.id,qty:item.qty,mesh:parcel})}}if(save.carrying){const product=products.find(p=>p.id===save.carrying!.id);if(product){this.carrying={id:product.id,qty:save.carrying.qty,mesh:this.makeParcel(product)};this.carryMesh=this.carrying.mesh}}this.positionDeliveryParcels();this.updateShopStatusBoard()}
 private announceShortage():void{this.shortageElapsed=0;const candidates=products.filter(p=>p.qty<=Math.max(2,Math.ceil(p.max*.25)));const product=candidates.length?candidates[Math.floor(Math.random()*candidates.length)]:products[Math.floor(Math.random()*products.length)];this.shortageProductId=product.id;this.toast(`there is shortage of ${product.name} product`);this.publish()}
 private snapshot():Snapshot{const customer=this.checkoutCustomer(),fridge=this.nearestFridge();return{day:this.day,electricityDebt:this.electricityDebt,waste:this.wasteMeshes.length,shopOpen:this.shopOpen,fridgeNearby:!!fridge,fridgeOpen:!!fridge&&this.fridgeDoorOpen(fridge),cash:this.cash,revenue:this.revenue,served:this.served,customers:this.shoppers.length,staff:this.staff,cashierSeconds:Math.ceil(this.cashierSeconds),reputation:this.reputation,entranceDoorOpen:this.entranceDoorOpen>.8,level:this.level,camera:this.cameraMode,stock:products.map(p=>({...p,tier:this.priceTiers.get(p.id)??'maintain'})),shortage:this.shortageProductId?{id:this.shortageProductId,name:products.find(p=>p.id===this.shortageProductId)?.name??this.shortageProductId}:null,order:customer?customer.items.slice(customer.scanned).map(id=>products.find(x=>x.id===id)?.name??id).join(', '):'',checkout:customer?.checkout?.snapshot()??null,cashRevenue:this.cashRevenue,cardRevenue:this.cardRevenue,mobileRevenue:this.mobileRevenue,transactionCount:this.transactionCount,transactionHistory:this.transactionHistory.map(item=>({...item})),prompt:this.interactionPrompt(),computerOpen:this.computerOpen,deliveries:this.deliveries.map(d=>({id:d.id,qty:d.qty})),dropped:this.droppedPackages.map(d=>({id:d.id,qty:d.qty})),carrying:this.carrying?{id:this.carrying.id,qty:this.carrying.qty}:null,carryingFixture:this.carryingFixture??null,fixtures:fixtureCatalog.map(f=>({id:f.id,name:f.name,cost:f.cost,placed:this.fixtures.filter(x=>x.id===f.id).length}))}}
 private spawnThief():void{
  const fixture=this.fixtures.slice().sort((a,b)=>b.displayedProducts.length-a.displayedProducts.length)[0];
  if(!fixture){this.thiefCooldown=300;return}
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
  this.toast('SECURITY ALARM! A shoplifter has entered. Find them and press USE nearby to alert security.');
}
private updateThief(dt:number):void{
  if(!this.thief){this.thiefCooldown-=dt;if(this.thiefCooldown<=0)this.spawnThief();return}
  const thief=this.thief;thief.elapsed+=dt;
  if(thief.elapsed>=1&&!thief.exiting){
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
    this.thief=undefined;this.thiefCooldown=300;this.toast('The shoplifter escaped. Stolen stock was lost. Improve store security and stay alert.');this.persistGameState();
  }
}
private stopThief():void{
  const thief=this.thief;if(!thief)return;
  for(const item of thief.stolen){
    const product=products.find(candidate=>candidate.id===item.id);if(product)product.qty=Math.min(product.max,product.qty+1);
    if(this.fixtures.includes(item.fixture)&&item.fixture.displayCount<this.fixtureDisplayCapacity(item.fixture.id)){
      item.mesh.parent?.remove(item.mesh);item.mesh.scale.setScalar(1);this.positionShelfProduct(item.mesh,item.fixture,item.fixture.displayedProducts.length);
      item.fixture.mesh.add(item.mesh);item.fixture.displayedProducts.push({id:item.id,mesh:item.mesh});item.fixture.displayCount=item.fixture.displayedProducts.length;
    }else item.mesh.parent?.remove(item.mesh);
  }
  this.scene.remove(thief.root);this.thief=undefined;this.thiefCooldown=300;
  this.toast('Security stopped the shoplifter. Recovered products were returned to the shelves.');this.persistGameState();this.publish();
}
private advanceDay():void{this.day++;const bill=10+this.electricityDebt;if(this.cash>=bill){this.cash-=bill;this.electricityDebt=0;this.toast(`Day ${this.day}: electricity bill ₹${bill} paid.`)}else{this.electricityDebt=bill+10;this.toast(`Day ${this.day}: electricity bill unpaid. ₹${this.electricityDebt} carried forward, including ₹10 late fee.`)}this.persistGameState();this.publish()}
 private generateCustomerWaste(originX:number):void{const count=Math.min(2,1+Math.floor(this.wasteGeneration/8));this.wasteGeneration++;for(let n=0;n<count&&this.wasteMeshes.length<45;n++){const x=clamp(originX+(Math.random()-.5)*8,-11,11),z=-7+Math.random()*15;if(this.shopperSpotBlocked(x,z))continue;const litter=new THREE.Group();if(Math.random()<.24){const puddle=new THREE.Mesh(new THREE.CircleGeometry(.18+Math.random()*.16,20),new THREE.MeshStandardMaterial({color:'#8ca6a2',roughness:.12,metalness:.12,transparent:true,opacity:.72}));puddle.rotation.x=-Math.PI/2;puddle.position.y=.012;litter.add(puddle);for(let i=0;i<2;i++){const glint=new THREE.Mesh(new THREE.CircleGeometry(.035,10),new THREE.MeshBasicMaterial({color:'#d9eeee',transparent:true,opacity:.45}));glint.rotation.x=-Math.PI/2;glint.position.set((Math.random()-.5)*.24,.018,(Math.random()-.5)*.18);litter.add(glint)}}else{const wrapper=new THREE.Mesh(new THREE.BoxGeometry(.16,.025,.11),new THREE.MeshStandardMaterial({color:['#e4b74e','#d95a45','#e8e2d0','#4c8c75'][Math.floor(Math.random()*4)],roughness:.86}));wrapper.position.y=.035;wrapper.rotation.set((Math.random()-.5)*.35,Math.random()*Math.PI,(Math.random()-.5)*.3);wrapper.castShadow=true;litter.add(wrapper);const fold=new THREE.Mesh(new THREE.BoxGeometry(.055,.032,.12),mat('#f3e7c9',.9));fold.position.set(.025,.025,0);fold.rotation.y=.4;litter.add(fold)}litter.position.set(x,0,z);litter.userData.waste=true;this.scene.add(litter);this.wasteMeshes.push(litter)}this.publish()}
 private cleanNearbyWaste():boolean{let nearest=-1,distance=2.1;for(let i=0;i<this.wasteMeshes.length;i++){const p=this.wasteMeshes[i].position,d=Math.hypot(this.player.x-p.x,this.player.z-p.z);if(d<distance){distance=d;nearest=i}}if(nearest<0)return false;const [waste]=this.wasteMeshes.splice(nearest,1);this.scene.remove(waste);waste.traverse(o=>{if((o as THREE.Mesh).isMesh){const mesh=o as THREE.Mesh;mesh.geometry.dispose();for(const material of(Array.isArray(mesh.material)?mesh.material:[mesh.material]))material.dispose()}});this.toast(`Cleaned litter with the staff broom. ${this.wasteMeshes.length} mess(es) remain.`);this.publish();return true}
 private publish():void{const s=this.snapshot(),key=JSON.stringify(s);if(key!==this.snapshotCache){this.snapshotCache=key;this.onUpdate(s)}}
 private makeStore():void{const floor=new THREE.Mesh(new THREE.PlaneGeometry(34,32),mat('#d9d5cb',.33));floor.rotation.x=-Math.PI/2;floor.position.set(0,-.03,0);floor.receiveShadow=true;this.scene.add(floor);const tileGeometry=new THREE.BoxGeometry(1.96,.025,1.96),tileBatches=[new THREE.InstancedMesh(tileGeometry,mat('#d8d5ce',.3),136),new THREE.InstancedMesh(tileGeometry,mat('#e7e4dc',.3),136)],tileCounts=[0,0],tileTransform=new THREE.Object3D();for(let ix=0,x=-16;x<=16;x+=2,ix++)for(let iz=0,z=-15;z<=15;z+=2,iz++){const batch=(ix+iz)%2;tileTransform.position.set(x,-.015,z);tileTransform.updateMatrix();tileBatches[batch].setMatrixAt(tileCounts[batch]++,tileTransform.matrix)}for(const tiles of tileBatches){tiles.receiveShadow=true;tiles.instanceMatrix.needsUpdate=true;this.scene.add(tiles)}
  const back=box(32,7,.35,'#ece9df');back.position.set(0,3.5,-15.5);this.scene.add(back);for(const x of [-15.8,15.8]){const side=box(.35,7,31,'#e9e5d9');side.position.set(x,3.5,0);this.scene.add(side)}
  const roof=box(32,.35,31,'#f7f5ee');roof.position.set(0,7,-.1);this.scene.add(roof);for(let x=-12;x<=12;x+=6)for(let z=-11;z<=9;z+=6){const panel=box(3.8,.08,1.25,'#e8e6dc');panel.position.set(x,6.78,z);this.scene.add(panel)}
  this.sign('NAMASTE MARKET','Fresh • Local • Everyday',0,5,-14.95,7.8,'#0d6255');this.sign('FRESH PRODUCE','Farm fresh today',-10.5,3.2,-4.5,2.6,'#347744');this.sign('BAKERY','Baked this morning',-10,3.2,5.4,2.4,'#9a5b30');this.sign('CHILLED & DAIRY','Keep it cool',0,3.2,-13.9,2.6,'#277e9a');this.sign('DRINKS','Thanda refreshment',10,3.2,-5,2.4,'#ca6a25');
  this.addPlacedFixture('shelf',0,-2.3,0);for(const p of products)if(p.qty>0&&this.fixtureAccepts(this.fixtures[0],p))this.addShelfProducts(p,p.qty,this.fixtures[0])
  // Two complete checkout lanes: belt, barcode scanner, cash drawer, POS terminal and customer display.
  for(const x of [-3.4,3.4]){
   const counter=box(3.8,1.1,1.15,'#d5b48b');counter.position.set(x,.57,7.3);counter.castShadow=true;this.scene.add(counter)
   const belt=box(2.9,.08,.75,'#343a3c');belt.position.set(x,1.17,7.15);this.scene.add(belt)
   const scanner=box(.38,.16,.42,'#172126');scanner.position.set(x-.48,1.28,7.15);this.scene.add(scanner)
   const scanLight=new THREE.Mesh(new THREE.BoxGeometry(.28,.025,.34),new THREE.MeshBasicMaterial({color:'#ff3030',transparent:true,opacity:.14}));scanLight.position.set(x-.48,1.375,7.15);scanLight.visible=false;this.checkoutScannerLights.push(scanLight);this.scene.add(scanLight)
   const drawer=box(.92,.28,.58,'#8a694c');drawer.position.set(x+.52,1.02,7.72);this.scene.add(drawer)
   const drawerFace=box(.78,.13,.04,'#c49a6a');drawerFace.position.set(x+.52,1.08,8.02);this.scene.add(drawerFace)
   for(const noteX of [-.23,0,.23]){const note=box(.18,.012,.30,noteX===0?'#d6bb62':'#6ba67f');note.position.set(x+.52+noteX,1.18,7.74);this.scene.add(note)}
   for(const coinX of [-.2,.02,.22]){const coin=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.018,16),new THREE.MeshStandardMaterial({color:'#d9a941',metalness:.78,roughness:.26}));coin.position.set(x+.52+coinX,1.20,7.98);this.scene.add(coin)}
   const terminal=box(.42,.18,.48,'#202c32');terminal.position.set(x+1.05,1.32,7.02);terminal.rotation.x=-.18;this.scene.add(terminal)
   const terminalScreen=box(.30,.015,.25,'#69c5c3');terminalScreen.position.set(x+1.05,1.43,6.99);terminalScreen.rotation.x=-.18;this.scene.add(terminalScreen)
   const tapRing=new THREE.Mesh(new THREE.TorusGeometry(.12,.018,8,20),new THREE.MeshStandardMaterial({color:'#e3b55a',metalness:.7,roughness:.24}));tapRing.rotation.x=Math.PI/2;tapRing.position.set(x+1.05,1.49,7.0);this.scene.add(tapRing)
   const customerDisplay=box(.58,.32,.07,'#243948');customerDisplay.position.set(x+.18,1.43,6.76);customerDisplay.rotation.x=.12;this.scene.add(customerDisplay)
   const displayGlow=new THREE.Mesh(new THREE.PlaneGeometry(.42,.18),new THREE.MeshBasicMaterial({color:'#8ee4d4',transparent:true,opacity:.72}));displayGlow.position.set(x+.18,1.45,6.715);displayGlow.rotation.x=.12;this.scene.add(displayGlow)
   const greenFlash=new THREE.Mesh(new THREE.PlaneGeometry(.34,.03),new THREE.MeshBasicMaterial({color:'#55ff8a',transparent:true,opacity:0}));greenFlash.position.set(x-.48,1.39,7.14);greenFlash.rotation.x=-Math.PI/2;greenFlash.visible=false;this.checkoutGreenFlashes.push(greenFlash);this.scene.add(greenFlash)
   this.obstacles.push({x,z:7.3,w:3.8,d:1.15})
  }
  // Framed glass entrance with two automatic sliding leaves.
  const glassMaterial=new THREE.MeshPhysicalMaterial({color:'#b9e0e2',transparent:true,opacity:.34,roughness:.12,metalness:.08,clearcoat:.8,depthWrite:false});for(const x of [-3.05,3.05]){const pane=new THREE.Mesh(new THREE.BoxGeometry(2.05,3.05,.08),glassMaterial.clone());pane.position.set(x,1.58,14.55);this.scene.add(pane)}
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
  const broom=new THREE.Group(),handle=new THREE.Mesh(new THREE.CylinderGeometry(.025,.032,1.42,10),new THREE.MeshStandardMaterial({color:'#a97842',roughness:.62}));handle.position.y=.72;handle.rotation.z=-.13;broom.add(handle);const ferrule=new THREE.Mesh(new THREE.CylinderGeometry(.055,.045,.12,10),mat('#6a7771'));ferrule.position.set(.09,.08,0);broom.add(ferrule);const bristles=new THREE.Mesh(new THREE.ConeGeometry(.16,.27,12),new THREE.MeshStandardMaterial({color:'#d5b66e',roughness:.95}));bristles.position.set(.09,-.08,0);bristles.rotation.z=-Math.PI/2;broom.add(bristles);broom.position.set(-9.45,0,-11.25);broom.rotation.z=-.16;broom.traverse(o=>{if((o as THREE.Mesh).isMesh)(o as THREE.Mesh).castShadow=true});this.scene.add(broom)
 }
 private fixtureLabel(title:string,subtitle:string,color:string):THREE.Mesh{const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=320;const ctx=canvas.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,512,160);ctx.fillStyle='#fff8e9';ctx.textAlign='center';ctx.font='900 88px system-ui';ctx.shadowColor='#102b26';ctx.shadowBlur=8;ctx.fillText(title,512,132,968);ctx.shadowBlur=0;ctx.font='700 46px system-ui';ctx.fillText(subtitle,512,244,968);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;return new THREE.Mesh(new THREE.PlaneGeometry(1.5,.48),new THREE.MeshStandardMaterial({map:texture,emissive:'#ffffff',emissiveMap:texture,emissiveIntensity:.72,roughness:.75,side:THREE.DoubleSide}))}
 private makeFixtureMesh(id:FixtureId,ghost=false):THREE.Group{const group=new THREE.Group(),add=(w:number,h:number,d:number,color:string,x:number,y:number,z:number)=>{const mesh=box(w,h,d,color);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh};if(id==='shelf'){const frame=new THREE.MeshStandardMaterial({color:'#31584e',metalness:.62,roughness:.32}),shelfMetal=new THREE.MeshStandardMaterial({color:'#d9ded8',metalness:.48,roughness:.38}),warmWood=new THREE.MeshStandardMaterial({color:'#c99a62',roughness:.54}),tray=new THREE.MeshStandardMaterial({color:'#f1e5ce',roughness:.48}),back=new THREE.MeshStandardMaterial({color:'#ece8dd',roughness:.8});const addMaterial=(w:number,h:number,d:number,material:THREE.Material,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh};for(const x of [-.79,.79]){addMaterial(.09,1.96,.09,frame,x,.98,-.02);addMaterial(.15,.08,1.18,warmWood,x,.07,0);addMaterial(.10,.08,.10,frame,x,.13,-.50);addMaterial(.12,.06,.12,shelfMetal,x,.035,.02);for(const y of [.28,.86,1.44])addMaterial(.055,.13,.055,frame,x,y,-.42)}addMaterial(1.48,1.70,.045,back,0,1.02,-.53);for(const y of [.27,.85,1.43]){addMaterial(1.5,.07,.98,tray,0,y,0);addMaterial(1.52,.09,.075,frame,0,y+.055,.49);addMaterial(1.42,.035,.018,warmWood,0,y+.108,.535);addMaterial(1.42,.045,.025,back,0,y-.055,.54);addMaterial(1.35,.035,.055,shelfMetal,0,y-.105,-.40);for(const x of [-.55,.55])addMaterial(.055,.12,.10,frame,x,y-.09,-.40);const priceRail=add(1.36,.075,.025,'#f8f5e9',0,y-.005,.548);priceRail.material=new THREE.MeshStandardMaterial({color:'#fffdf4',roughness:.72})}addMaterial(1.6,.14,.14,frame,0,1.84,.04);addMaterial(1.52,.10,.11,warmWood,0,1.96,.04);const top=this.fixtureLabel('MARKET PICKS','GROCERIES • DAILY ESSENTIALS','#176b58');top.scale.set(1.38,.32,1);top.position.set(0,1.96,.105);group.add(top);for(const x of [-.62,-.22,.22,.62]){add(.03,1.78,.06,'#d4a34d',x,1.03,.56);add(.035,.11,.10,'#b68a4e',x,.12,.04)}for(const z of [-.42,.42])addMaterial(1.45,.035,.035,frame,0,1.78,z)}else if(id==='fridge'){
   const body=new THREE.MeshPhysicalMaterial({color:'#dce3e9',metalness:.38,roughness:.27,clearcoat:.72,clearcoatRoughness:.19})
   const inner=new THREE.MeshStandardMaterial({color:'#edf3f3',roughness:.52})
   const steel=new THREE.MeshStandardMaterial({color:'#c2cbd2',metalness:.84,roughness:.24})
   const dark=new THREE.MeshStandardMaterial({color:'#202a30',metalness:.22,roughness:.68})
   const gasket=new THREE.MeshStandardMaterial({color:'#182126',roughness:.88})
   const shelfGlass=new THREE.MeshPhysicalMaterial({color:'#eef4f2',metalness:.02,roughness:.18,transparent:true,opacity:.18,depthWrite:false,clearcoat:.85})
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
   const doorFrame=new THREE.MeshPhysicalMaterial({color:'#b7c3cb',metalness:.82,roughness:.22,clearcoat:.65})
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
   const priceRail=add(1.72,.035,.018,'#dce8df',0,.31,.562);priceRail.userData.priceRail=true}else if(id==='produce'){const wood=new THREE.MeshStandardMaterial({color:'#80502f',roughness:.72}),lightWood=new THREE.MeshStandardMaterial({color:'#d5a66e',roughness:.64}),trim=new THREE.MeshStandardMaterial({color:'#68452f',roughness:.7});const addMaterial=(w:number,h:number,d:number,material:THREE.Material,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh};addMaterial(1.62,.50,1.08,wood,0,.30,0);addMaterial(1.72,.09,1.15,lightWood,0,.59,0);for(const x of [-.55,0,.55]){addMaterial(.48,.09,.82,lightWood,x,.70,.03);addMaterial(.45,.08,.04,trim,x,.78,.45);addMaterial(.04,.16,.85,trim,x-.23,.75,.03);addMaterial(.04,.16,.85,trim,x+.23,.75,.03);addMaterial(.42,.025,.72,wood,x,.755,.03)}addMaterial(1.72,.07,.05,trim,0,.68,.58);for(const x of [-.78,.78])for(const z of [-.48,.48])addMaterial(.08,.58,.08,trim,x,.31,z);addMaterial(1.65,.035,.06,lightWood,0,.12,.55);const label=this.fixtureLabel('FRESH PRODUCE','FARM TODAY','#3f7745');label.position.set(0,.91,.60);group.add(label);for(const x of [-.48,0,.48])addMaterial(.035,.24,.035,trim,x,.78,.56)
  }else{
   const brass=new THREE.MeshStandardMaterial({color:'#c79b4b',metalness:.78,roughness:.24}),darkBrass=new THREE.MeshStandardMaterial({color:'#73512c',metalness:.72,roughness:.3}),wood=new THREE.MeshStandardMaterial({color:'#392d29',roughness:.34}),velvet=new THREE.MeshStandardMaterial({color:'#174c43',roughness:.72}),cream=new THREE.MeshStandardMaterial({color:'#f0dfbd',roughness:.58})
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
  }if(ghost)group.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh,original=mesh.material as THREE.MeshStandardMaterial;const material=original.clone();material.transparent=true;material.opacity=.48;material.depthWrite=false;material.emissive.set('#6bd39a');material.emissiveIntensity=.22;mesh.material=material}});return group}
 private fridgeDoorOpen(fixture:PlacedFixture):boolean{const overrideUntil=Number(fixture.mesh.userData.fridgeOverrideUntil??0);if(this.t<overrideUntil)return!!fixture.mesh.userData.fridgeOpen;return this.shoppers.some(shopper=>shopper.phase==='shop'&&shopper.shoppingPlan[shopper.shoppingIndex]?.fixture===fixture&&shopper.root.position.distanceTo(shopper.target)<1.35)}
 private updateFridgeDoors(dt:number):void{for(const fixture of this.fixtures){if(fixture.id!=='fridge')continue;const open=this.fridgeDoorOpen(fixture);for(const door of fixture.mesh.children){if(!door.name.startsWith('fridge-')||!door.name.endsWith('-door'))continue;const target=(door.userData.openSign as number)*(open?.92:0);door.rotation.y+= (target-door.rotation.y)*(1-Math.exp(-8*dt))}}}
 private syncNavigationGeometry():void{if(!this.navigationReady)return;this.shopperNavigation.rebuildForFixtures(this.obstacles.map(obstacle=>{const fixture=this.fixtures.find(item=>Math.abs(item.x-obstacle.x)<.001&&Math.abs(item.z-obstacle.z)<.001);return{x:obstacle.x,z:obstacle.z,width:obstacle.w,depth:obstacle.d,yaw:fixture?.yaw??0}}))}
 private addPlacedFixture(id:FixtureId,x:number,z:number,yaw:number,mesh=this.makeFixtureMesh(id),displayCount=0,displayedProducts:DisplayedProduct[]=[]):PlacedFixture{const def=fixtureCatalog.find(f=>f.id===id)!;mesh.position.set(x,0,z);mesh.rotation.y=yaw;this.scene.add(mesh);const fixture:PlacedFixture={id,name:def.name,mesh,x,z,yaw,displayCount,displayedProducts};this.fixtures.push(fixture);const rotated=Math.abs(Math.sin(yaw))>.5;this.obstacles.push({x,z,w:(rotated?def.depth:def.width),d:(rotated?def.width:def.depth)});this.repathShoppers();this.syncNavigationGeometry();return fixture}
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
  if(this.carrying){this.deliveries.unshift(this.carrying);if(this.carryMesh)this.scene.remove(this.carryMesh);this.carrying=undefined;this.carryMesh=undefined;this.positionDeliveryParcels()}
  const preview=this.previewFixture
  if(preview){this.previewFixture=undefined;this.carryingFixture=undefined;if(this.fixturePreviewMarker)this.fixturePreviewMarker.visible=false;const origin=preview.origin
   if(origin?.kind==='placed'){preview.mesh.visible=true;preview.mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const m=(object as THREE.Mesh).material as THREE.MeshStandardMaterial;m.transparent=false;m.opacity=1;m.depthWrite=true;m.emissive.set('#000000');m.emissiveIntensity=0}});this.addPlacedFixture(preview.id,origin.x,origin.z,origin.yaw,preview.mesh,preview.displayCount,preview.displayedProducts)}
   else if(origin?.kind==='dropped'){preview.mesh.visible=true;preview.mesh.position.set(origin.x,0,origin.z);preview.mesh.rotation.y=origin.yaw;this.scene.add(preview.mesh);this.droppedFixtures.push({id:preview.id,mesh:preview.mesh,x:origin.x,z:origin.z,yaw:origin.yaw,displayCount:preview.displayCount,displayedProducts:preview.displayedProducts})}
   else{this.scene.remove(preview.mesh);this.cash+=fixtureCatalog.find(item=>item.id===preview.id)!.cost}
  }
 }
 private updateThrownPackages(dt:number):void{const step=Math.min(dt,.05);for(const item of [...this.thrownPackages]){item.age+=step;item.velocity.y-=8.5*step;item.mesh.position.addScaledVector(item.velocity,step);if(item.mesh.position.y<0){item.mesh.position.y=0;item.velocity.y=Math.abs(item.velocity.y)*.15;item.velocity.x*=.45;item.velocity.z*=.45}if(item.age>.65&&item.velocity.length()<.35){item.mesh.position.y=0;this.thrownPackages=this.thrownPackages.filter(candidate=>candidate!==item)}}this.updateThrownFixtures(step)}
 private fixturePositionClear(id:FixtureId,x:number,z:number,yaw:number):boolean{const def=fixtureCatalog.find(f=>f.id===id)!;const rotated=Math.abs(Math.sin(yaw))>.5,w=rotated?def.depth:def.width,d=rotated?def.width:def.depth;if(Math.abs(x)+w/2>14.2||z-d/2< -14.7||z+d/2>13.2)return false;return !this.obstacles.some(o=>Math.abs(x-o.x)<w/2+o.w/2+SHOPPER_FIXTURE_CLEARANCE&&Math.abs(z-o.z)<d/2+o.d/2+SHOPPER_FIXTURE_CLEARANCE)}
 private canPlaceFixture(id:FixtureId,x:number,z:number,yaw:number):boolean{const def=fixtureCatalog.find(f=>f.id===id)!;const rotated=Math.abs(Math.sin(yaw))>.5,w=rotated?def.depth:def.width,d=rotated?def.width:def.depth;if(Math.hypot(x-this.player.x,z-this.player.z)<Math.max(w,d)/2+1.25)return false;return this.fixturePositionClear(id,x,z,yaw)}
 private findSafeRestoredFixturePosition(id:FixtureId,x:number,z:number,yaw:number):{x:number;z:number}{if(this.fixturePositionClear(id,x,z,yaw))return{x,z};for(const radius of [1,2,3,4,5,6,7,8,9])for(let i=0;i<24;i++){const angle=i*Math.PI/12,candidateX=Math.round((x+Math.cos(angle)*radius)*2)/2,candidateZ=Math.round((z+Math.sin(angle)*radius)*2)/2;if(this.fixturePositionClear(id,candidateX,candidateZ,yaw))return{x:candidateX,z:candidateZ}}return{x,z}}
 private placeFixture():void{this.updateFixturePreview();const preview=this.previewFixture;if(!preview||!preview.valid){this.toast('That spot is blocked. Move or turn until the preview is clear, then place it.');return}const {id,mesh,x,z,yaw}=preview;this.previewFixture=undefined;this.carryingFixture=undefined;if(this.fixturePreviewMarker)this.fixturePreviewMarker.visible=false;mesh.visible=true;mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const m=(object as THREE.Mesh).material as THREE.MeshStandardMaterial;m.transparent=false;m.opacity=1;m.depthWrite=true;m.emissive.set('#000000');m.emissiveIntensity=0}});this.addPlacedFixture(id,x,z,yaw,mesh,preview.displayCount,preview.displayedProducts);this.audio.play('pickup');this.toast(`${fixtureCatalog.find(f=>f.id===id)!.name} placed. Carry products here to stock it.`);this.publish()}
 private pickupFixture(fixture:PlacedFixture):void{const index=this.fixtures.indexOf(fixture);if(index<0)return;this.fixtures.splice(index,1);const obstacle=this.obstacles.findIndex(o=>o.x===fixture.x&&o.z===fixture.z);if(obstacle>=0)this.obstacles.splice(obstacle,1);this.repathShoppers();this.syncNavigationGeometry();this.scene.remove(fixture.mesh);fixture.mesh.visible=false;fixture.mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh,material=(mesh.material as THREE.MeshStandardMaterial).clone();material.transparent=true;material.opacity=.48;material.depthWrite=false;material.emissive.set('#6bd39a');material.emissiveIntensity=.22;mesh.material=material}});this.carryingFixture=fixture.id;this.previewFixture={id:fixture.id,mesh:fixture.mesh,x:fixture.x,z:fixture.z,yaw:fixture.yaw,rotation:0,valid:false,displayCount:fixture.displayCount,displayedProducts:fixture.displayedProducts,origin:{kind:'placed',x:fixture.x,z:fixture.z,yaw:fixture.yaw}};this.updateFixturePreview();this.toast(`Picked up ${fixture.name}. Walk it to a clear spot and press PLACE; ROTATE to turn it.`);this.publish()}
 private throwFixture():void{const preview=this.previewFixture;if(!preview)return;const {id,mesh,yaw,displayCount,displayedProducts}=preview,dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));this.previewFixture=undefined;this.carryingFixture=undefined;if(this.fixturePreviewMarker)this.fixturePreviewMarker.visible=false;mesh.visible=true;mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const material=(object as THREE.Mesh).material as THREE.MeshStandardMaterial;material.transparent=false;material.opacity=1;material.depthWrite=true;material.emissive.set('#000000');material.emissiveIntensity=0}});mesh.visible=true;this.scene.add(mesh);mesh.position.set(this.player.x+dir.x*.55,.45,this.player.z+dir.z*.55);mesh.rotation.y=yaw;this.thrownFixtures.push({id,mesh,velocity:new THREE.Vector3(dir.x*3.2,1.7,dir.z*3.2),age:0,displayCount,displayedProducts});this.toast(`Tossed ${fixtureCatalog.find(f=>f.id===id)!.name}. Walk up and press SCAN / USE to recover it.`);this.publish()}
 private updateThrownFixtures(step:number):void{for(const item of [...this.thrownFixtures]){item.age+=step;item.velocity.y-=8.5*step;item.mesh.position.addScaledVector(item.velocity,step);if(item.mesh.position.y<0){item.mesh.position.y=0;item.velocity.y=Math.abs(item.velocity.y)*.12;item.velocity.x*=.42;item.velocity.z*=.42}if(item.age>.65&&item.velocity.length()<.35){item.mesh.position.y=0;this.droppedFixtures.push({id:item.id,mesh:item.mesh,x:item.mesh.position.x,z:item.mesh.position.z,yaw:item.mesh.rotation.y,displayCount:item.displayCount,displayedProducts:item.displayedProducts});this.thrownFixtures=this.thrownFixtures.filter(candidate=>candidate!==item)}}}
 private pickupDroppedFixture(index:number):void{const dropped=this.droppedFixtures.splice(index,1)[0];this.scene.remove(dropped.mesh);dropped.mesh.visible=false;dropped.mesh.traverse(object=>{if((object as THREE.Mesh).isMesh){const mesh=object as THREE.Mesh,material=(mesh.material as THREE.MeshStandardMaterial).clone();material.transparent=true;material.opacity=.48;material.depthWrite=false;material.emissive.set('#6bd39a');material.emissiveIntensity=.22;mesh.material=material}});this.carryingFixture=dropped.id;this.previewFixture={id:dropped.id,mesh:dropped.mesh,x:dropped.x,z:dropped.z,yaw:dropped.yaw,rotation:0,valid:false,displayCount:dropped.displayCount,displayedProducts:dropped.displayedProducts,origin:{kind:'dropped',x:dropped.x,z:dropped.z,yaw:dropped.yaw}};this.updateFixturePreview();this.toast(`Recovered ${fixtureCatalog.find(f=>f.id===dropped.id)!.name}. Place it anywhere or throw it again.`);this.publish()}
 private fixtureAccepts(fixture:PlacedFixture,p:StockItem):boolean{if(p.category==='Accessories')return fixture.id==='hatstand';if(p.category==='Drinks'||p.category==='Chilled')return fixture.id==='fridge';if(p.category==='Produce')return fixture.id==='produce';return fixture.id==='shelf'}
 private nearestFridge():PlacedFixture|undefined{return this.fixtures.filter(f=>f.id==='fridge'&&Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.7).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z))[0]}
 private nearestFixture(product?:StockItem):PlacedFixture|undefined{return this.fixtures.filter(f=>!product||(this.fixtureAccepts(f,product)&&f.displayCount<this.fixtureDisplayCapacity(f.id))).filter(f=>Math.hypot(this.player.x-f.x,this.player.z-f.z)<2.5).sort((a,b)=>Math.hypot(this.player.x-a.x,this.player.z-a.z)-Math.hypot(this.player.x-b.x,this.player.z-b.z))[0]}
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
 private makeDeliveryPoint():void{const pallet=box(2.3,.14,1.7,'#97714d');pallet.position.set(10.6,.07,11.6);this.scene.add(pallet);const stripe=new THREE.Mesh(new THREE.PlaneGeometry(3.4,2.8),new THREE.MeshBasicMaterial({color:'#e7bd55',transparent:true,opacity:.2,side:THREE.DoubleSide}));stripe.rotation.x=-Math.PI/2;stripe.position.set(10.6,.015,11.6);this.scene.add(stripe);this.obstacles.push({x:10.6,z:11.6,w:2.3,d:1.7});this.sign('DELIVERY POINT','Collect supplier parcels here',10.6,2.1,10.72,3.8,'#b66b25')}
 private updateEntranceDoors(dt:number):void{const active=this.shoppers.some(shopper=>shopper.root.position.z>12.1&&shopper.root.position.z<16);const target=active?1:0;this.entranceDoorOpen+= (target-this.entranceDoorOpen)*(1-Math.exp(-7*dt));if(this.entranceDoors[0])this.entranceDoors[0].position.x=-1.02-this.entranceDoorOpen*1.18;if(this.entranceDoors[1])this.entranceDoors[1].position.x=1.02+this.entranceDoorOpen*1.18}
 private makeCashierMesh():THREE.Group{const root=new THREE.Group(),shirt=mat('#176b5d',.58),apron=mat('#e9b84e',.42),skin=mat('#bd825c'),hair=mat('#292421'),pants=mat('#34434a'),dark=mat('#243b38');const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.28,.42,4,12),shirt);torso.position.y=1.03;torso.castShadow=true;root.add(torso);const apronFront=new THREE.Mesh(new THREE.BoxGeometry(.38,.52,.055),apron);apronFront.position.set(0,.91,.235);root.add(apronFront);const neck=new THREE.Mesh(new THREE.CylinderGeometry(.08,.09,.14,10),skin);neck.position.y=1.36;root.add(neck);const head=new THREE.Mesh(new THREE.SphereGeometry(.225,16,12),skin);head.position.y=1.59;head.castShadow=true;root.add(head);const cap=new THREE.Mesh(new THREE.SphereGeometry(.23,14,10),hair);cap.scale.y=.44;cap.position.set(0,1.73,-.02);root.add(cap);for(const x of [-.075,.075]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.022,8,6),dark);eye.position.set(x,1.61,.20);root.add(eye)}const badge=new THREE.Mesh(new THREE.BoxGeometry(.14,.12,.025),mat('#fff5d4'));badge.position.set(.11,1.16,.27);root.add(badge);for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(side*.32,1.19,0);const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.08,.28,3,9),shirt);sleeve.position.y=-.2;sleeve.rotation.z=side*.12;arm.add(sleeve);const hand=new THREE.Mesh(new THREE.SphereGeometry(.075,10,8),skin);hand.position.set(0,-.42,.035);arm.add(hand);root.add(arm);const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.095,.34,3,10),pants);leg.position.set(side*.14,.34,0);root.add(leg);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.15,.09,.25),dark);shoe.position.set(side*.14,.07,.06);root.add(shoe)}root.position.set(-3.4,0,6.08);root.userData.role='cashier';return root}
 private sign(title:string,sub:string,x:number,y:number,z:number,w:number,color:string):void{const c=document.createElement('canvas');c.width=768;c.height=256;const ctx=c.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,768,256);ctx.fillStyle='#fff8e9';ctx.font='bold 56px system-ui';ctx.textAlign='center';ctx.fillText(title,384,105,730);ctx.font='30px system-ui';ctx.fillText(sub,384,184,730);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;const m=new THREE.MeshBasicMaterial({map:tex,toneMapped:false,side:THREE.DoubleSide});const sign=new THREE.Mesh(new THREE.PlaneGeometry(w,Math.max(.9,w/3)),m);sign.position.set(x,y,z);this.scene.add(sign)}
 private makeAvatar():void{const shirt=mat('#155f53'),skin=mat('#bb815e'),hair=mat('#292421'),pants=mat('#39433f');const body=new THREE.Mesh(new THREE.CapsuleGeometry(.27,.42,4,10),shirt);body.position.y=1.02;body.castShadow=true;this.playerMesh.add(body);const neck=new THREE.Mesh(new THREE.CylinderGeometry(.08,.09,.15,10),skin);neck.position.y=1.38;this.playerMesh.add(neck);const head=new THREE.Mesh(new THREE.SphereGeometry(.22,14,12),skin);head.position.y=1.57;head.castShadow=true;this.playerMesh.add(head);const hairCap=new THREE.Mesh(new THREE.SphereGeometry(.225,12,8),hair);hairCap.scale.y=.45;hairCap.position.set(0,1.72,-.015);this.playerMesh.add(hairCap);for(const x of [-.075,.075]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.022,8,6),mat('#252525'));eye.position.set(x,1.59,.198);this.playerMesh.add(eye)}const badge=box(.12,.16,.025,'#f0bd4d');badge.position.set(0,1.14,.27);this.playerMesh.add(badge);for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(side*.31,1.2,0);const sleeve=new THREE.Mesh(new THREE.CapsuleGeometry(.075,.28,3,8),shirt);sleeve.position.y=-.21;arm.add(sleeve);const hand=new THREE.Mesh(new THREE.SphereGeometry(.07,8,6),skin);hand.position.y=-.43;arm.add(hand);this.playerMesh.add(arm);this.fallbackArms.push(arm);const leg=new THREE.Group();leg.position.set(side*.13,.64,0);const trouser=new THREE.Mesh(new THREE.CapsuleGeometry(.09,.28,3,8),pants);trouser.position.y=-.2;leg.add(trouser);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.16,.09,.26),mat('#342d2a'));shoe.position.set(0,-.4,.06);leg.add(shoe);this.playerMesh.add(leg);this.fallbackLegs.push(leg)}this.scene.add(this.playerMesh)}
}
