import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'

export type Mode = 'attract' | 'playing' | 'paused'
export type Hint = 'move' | 'look' | 'jump' | 'dash' | 'cores'
export type Compass = { angle: number; distance: number; rise: number }
export type StockItem = { id: string; name: string; category: string; price: number; cost: number; qty: number; max: number; color: string }
export type Snapshot = { cash: number; revenue: number; served: number; customers: number; staff: number; level: number; camera: string; stock: StockItem[]; order: string; prompt: string }
type Shopper = { root: THREE.Group; target: THREE.Vector3; phase: 'shop'|'queue'|'leave'; timer: number; basket: THREE.Group; items: string[]; scanned: number; lane: number }
const products: StockItem[] = [
 {id:'rice',name:'Basmati Rice',category:'Grocery',price:120,cost:72,qty:12,max:24,color:'#c7904b'},
 {id:'masala',name:'Masala Pack',category:'Grocery',price:45,cost:24,qty:14,max:24,color:'#e33b34'},
 {id:'milk',name:'Fresh Milk',category:'Chilled',price:32,cost:18,qty:12,max:24,color:'#e9f3f6'},
 {id:'juice',name:'Mango Juice',category:'Drinks',price:55,cost:29,qty:10,max:24,color:'#f2a51d'},
 {id:'bread',name:'Bakery Bread',category:'Bakery',price:40,cost:20,qty:10,max:24,color:'#c98747'},
 {id:'banana',name:'Banana Bunch',category:'Produce',price:35,cost:16,qty:12,max:24,color:'#edcb3b'}]
const mat=(color:string,roughness=.78)=>new THREE.MeshStandardMaterial({color,roughness})
const box=(w:number,h:number,d:number,color:string)=>new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color))
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))

export class Game {
 mode:Mode='attract'; reducedMotion=false; cameraMode:'first'|'third'='third'
 readonly scene=new THREE.Scene(); readonly camera=new THREE.PerspectiveCamera(68,1,.1,120)
 private player=new THREE.Vector3(0,0,9); private yaw=0; private pitch=-.06; private t=0; private spawn=5; private shoppers:Shopper[]=[]
 private cash=1800; private revenue=0; private served=0; private staff=0; private level=1; private activeCustomer:Shopper|null=null
 private model?:THREE.Group; private avatarMixer?:THREE.AnimationMixer; private idleAction?:THREE.AnimationAction; private walkAction?:THREE.AnimationAction; private activeAction?:THREE.AnimationAction; private modelBaseY=0; private obstacles:{x:number;z:number;w:number;d:number}[]=[]
 private readonly shelves:THREE.Group[]=[]; private readonly playerMesh=new THREE.Group(); private snapshotCache=''
 constructor(private renderer:Renderer,private input:Input,private audio:Audio,private onUpdate:(s:Snapshot)=>void,private toast:(s:string)=>void){
  this.scene.background=new THREE.Color('#d6e6e7'); this.scene.fog=new THREE.Fog('#d6e6e7',34,76)
  this.scene.add(new THREE.HemisphereLight('#f4fbff','#87715a',2.25))
  const sun=new THREE.DirectionalLight('#fff1d2',3.2); sun.position.set(-10,18,7); sun.castShadow=true; sun.shadow.mapSize.set(this.renderer.shadowMapSize,this.renderer.shadowMapSize); sun.shadow.camera.left=-22; sun.shadow.camera.right=22; sun.shadow.camera.top=22; sun.shadow.camera.bottom=-22; this.scene.add(sun)
  this.makeStore(); this.makeAvatar(); this.camera.position.set(0,5,18); this.publish()
  // The saved and synchronized model is staged through WebDev Storage; primitive avatar remains a resilient fallback.
  const managerModelUrl=import.meta.env.VITE_MANAGER_MODEL_URL||'/manus-storage/public/game/sha256/4ae9f19fce3fd6628aa39f43ff569e685b2c3356debbd9049471d536b2282aca.glb'
  new GLTFLoader().load(managerModelUrl,g=>{this.model=g.scene;const bounds=new THREE.Box3().setFromObject(this.model),height=Math.max(.1,bounds.getSize(new THREE.Vector3()).y);this.model.scale.setScalar(1.72/height);this.modelBaseY=-bounds.min.y*this.model.scale.y;this.model.visible=false;this.model.traverse(o=>{if((o as THREE.Mesh).isMesh){o.castShadow=true;o.frustumCulled=false}});this.scene.add(this.model);if(g.animations.length){this.avatarMixer=new THREE.AnimationMixer(this.model);const idle=g.animations.find(a=>/idle/i.test(a.name))??g.animations[0],walk=g.animations.find(a=>/walk/i.test(a.name));this.idleAction=this.avatarMixer.clipAction(idle);this.walkAction=walk?this.avatarMixer.clipAction(walk):undefined;this.idleAction.play();this.activeAction=this.idleAction}},undefined,()=>{})
 }
 getStats():Snapshot{return this.snapshot()}
 start():void{this.mode='playing';this.player.set(0,0,9);this.yaw=0;this.toast('Market is open. Help the first customer at checkout!')}
 pause():void{if(this.mode==='playing')this.mode='paused'} resume():void{if(this.mode==='paused')this.mode='playing'} toTitle():void{this.mode='attract'} setQuality(q:Quality):void{this.renderer.applyQuality(q)}
 setCamera():void{this.cameraMode=this.cameraMode==='first'?'third':'first';this.toast(`${this.cameraMode==='first'?'First':'Third'}-person view`);this.publish()}
 buyStock(id:string):void{const p=products.find(x=>x.id===id);if(!p)return;const amount=Math.min(6,p.max-p.qty),cost=amount*p.cost;if(!amount){this.toast(`${p.name} shelves are full`);return}if(this.cash<cost){this.toast('Not enough cash to order stock');return}p.qty+=amount;this.cash-=cost;this.audio.play('pickup');this.toast(`Restocked ${p.name} ×${amount} (−₹${cost})`);this.publish()}
 hire():void{if(this.staff>=3){this.toast('Your store already has three staff members');return}if(this.cash<600){this.toast('Hiring needs ₹600');return}this.cash-=600;this.staff++;this.toast('Cashier hired. They will help clear the queue.');this.publish()}
 expand():void{if(this.level>=3){this.toast('The store is fully expanded');return}const cost=this.level===1?1200:2400;if(this.cash<cost){this.toast(`Expansion needs ₹${cost}`);return}this.cash-=cost;this.level++;this.addShelfRow(8.3,-1.8);this.toast(`Store expanded to level ${this.level}! New aisle opened.`);this.publish()}
 step(dt:number):void{const move=this.input.move,look=this.input.takeLook();this.yaw-=look.x;this.pitch=clamp(this.pitch+look.y,-.55,.5);if(this.mode!=='playing'){this.input.consume('interact');this.input.consume('camera');return}
  if(this.input.consume('camera'))this.setCamera()
  const forward=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw)),right=new THREE.Vector3(Math.cos(this.yaw),0,-Math.sin(this.yaw));const delta=forward.multiplyScalar(move.y).add(right.multiplyScalar(move.x));if(delta.lengthSq()>1)delta.normalize();delta.multiplyScalar(dt*(this.input.held('sprint')?6.2:4.2));this.movePlayer(delta)
  if(this.input.consume('interact'))this.interact()
  this.spawn-=dt;if(this.spawn<=0&&this.shoppers.length<Math.min(3+this.level,7)){this.spawn=9+Math.random()*7;this.spawnShopper()}
  this.updateShoppers(dt);this.publish()
 }
 render(_alpha:number,dt:number):void{this.t+=dt;const dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));if(this.cameraMode==='first'){this.camera.position.set(this.player.x,1.62,this.player.z);this.camera.lookAt(this.player.x+dir.x*4,1.62+this.pitch*5,this.player.z+dir.z*4);this.playerMesh.visible=false}
  else{this.playerMesh.visible=!this.model;this.playerMesh.position.set(this.player.x,.02,this.player.z);this.playerMesh.rotation.y=this.yaw;if(this.model){this.model.visible=true;this.model.position.set(this.player.x,this.modelBaseY,this.player.z);this.model.rotation.y=this.yaw}const target=new THREE.Vector3(this.player.x+dir.x*1.2,1.35,this.player.z+dir.z*1.2);const desired=new THREE.Vector3(this.player.x-dir.x*4.4,3.3,this.player.z-dir.z*4.4);this.camera.position.lerp(desired,.2);this.camera.lookAt(target)}
  const moving=this.mode==='playing'&&this.input.move.x*this.input.move.x+this.input.move.y*this.input.move.y>.02;const next=moving?(this.walkAction??this.idleAction):this.idleAction;if(next&&next!==this.activeAction){next.reset().play();this.activeAction?.crossFadeTo(next,.2,true);this.activeAction=next}this.avatarMixer?.update(dt)
  this.renderer.render(this.scene,this.camera)
 }
 private movePlayer(d:THREE.Vector3):void{for(const axis of ['x','z'] as const){const v=this.player[axis]+d[axis];if((axis==='x'?Math.abs(v)<14.1:v>-13.6&&v<13.1)&&!this.obstacles.some(o=>Math.abs((axis==='x'?v:this.player.x)-o.x)<o.w/2+.35&&Math.abs((axis==='z'?v:this.player.z)-o.z)<o.d/2+.35))this.player[axis]=v}}
 private interact():void{const nearCheckout=Math.abs(this.player.z-7.1)<2.0&&Math.abs(this.player.x)<6.7;const customer=this.shoppers.find(c=>c.phase==='queue');if(nearCheckout&&customer){this.scan(customer);return}const aisle=products.find(p=>p.qty<p.max);if(aisle&&Math.abs(this.player.z+2)<2&&Math.abs(this.player.x)<6){this.buyStock(aisle.id);return}this.toast('Go to a checkout to scan a basket, or open Store to manage stock and staff.')}
 private scan(c:Shopper):void{if(c.scanned<c.items.length){const id=c.items[c.scanned++],p=products.find(x=>x.id===id)!;this.cash+=p.price;this.revenue+=p.price;this.audio.play('pickup');this.toast(`Scanned ${p.name} +₹${p.price}`)}if(c.scanned>=c.items.length){c.phase='leave';c.target.set(c.root.position.x,0,15);this.served++;this.activeCustomer=null;this.audio.play('win');this.toast('Customer served. Sale added to your till!')}this.publish()}
 private spawnShopper():void{const x=-8+Math.random()*16,z=14;const root=new THREE.Group();root.position.set(x,0,z);const body=new THREE.Mesh(new THREE.CapsuleGeometry(.3,.72,4,8),mat(['#226d63','#713b83','#d17b30','#345886'][Math.floor(Math.random()*4)]));body.position.y=.8;body.castShadow=true;root.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(.23,12,10),mat('#bd825c'));head.position.y=1.5;root.add(head);const basket=new THREE.Group();basket.position.set(.42,.55,.15);const b=box(.38,.24,.3,'#bd6b30');basket.add(b);root.add(basket);this.scene.add(root);const available=products.filter(p=>p.qty>0);const items=Array.from({length:2+Math.floor(Math.random()*3)},()=>available[Math.floor(Math.random()*Math.max(available.length,1))]?.id).filter(Boolean) as string[];const c:Shopper={root,target:new THREE.Vector3(x,0,-5+Math.random()*8),phase:'shop',timer:7+Math.random()*4,basket,items,scanned:0,lane:Math.random()<.5?-3.4:3.4};this.shoppers.push(c)}
 private updateShoppers(dt:number):void{
  for(const c of [...this.shoppers]){
   if(c.phase==='shop'){
    c.timer-=dt
    if(c.timer<=0){for(const id of c.items){const p=products.find(x=>x.id===id);if(p&&p.qty>0)p.qty--}c.phase='queue';c.timer=this.staff?Math.max(2,8-this.staff*1.6):999;c.target.set(c.lane,0,5.6);if(!this.activeCustomer)this.activeCustomer=c}
   }
   if(c.phase==='queue'&&this.staff>0){c.timer-=dt;if(c.timer<=0){for(const id of c.items.slice(c.scanned)){const p=products.find(x=>x.id===id);if(p){this.cash+=p.price;this.revenue+=p.price}}c.scanned=c.items.length;c.phase='leave';c.target.set(c.root.position.x,0,15);this.served++;if(this.activeCustomer===c)this.activeCustomer=null;this.audio.play('win');this.toast('Your cashier served a customer. Sale added to your till!')}}
   if(c.phase==='queue'&&c.scanned>=c.items.length){c.phase='leave';c.target.set(c.root.position.x,0,15)}
   const v=new THREE.Vector3(c.target.x-c.root.position.x,0,c.target.z-c.root.position.z)
   if(v.length()>.14){v.normalize().multiplyScalar(dt*(c.phase==='leave'?2.8:1.5));c.root.position.add(v);c.root.rotation.y=Math.atan2(v.x,v.z)}
   if(c.phase==='leave'&&c.root.position.z>14){this.scene.remove(c.root);this.shoppers=this.shoppers.filter(s=>s!==c)}
  }
 }
 private snapshot():Snapshot{const customer=this.shoppers.find(c=>c.phase==='queue');return{cash:this.cash,revenue:this.revenue,served:this.served,customers:this.shoppers.length,staff:this.staff,level:this.level,camera:this.cameraMode,stock:products.map(p=>({...p})),order:customer?customer.items.slice(customer.scanned).map(id=>products.find(p=>p.id===id)?.name??id).join(', '):'',prompt:customer?'Scan the waiting basket at either checkout':''}}
 private publish():void{const s=this.snapshot(),key=JSON.stringify(s);if(key!==this.snapshotCache){this.snapshotCache=key;this.onUpdate(s)}}
 private makeStore():void{const floor=new THREE.Mesh(new THREE.PlaneGeometry(34,32),mat('#d9d5cb',.33));floor.rotation.x=-Math.PI/2;floor.position.set(0,-.03,0);floor.receiveShadow=true;this.scene.add(floor);const tileGeometry=new THREE.BoxGeometry(1.96,.025,1.96),tileBatches=[new THREE.InstancedMesh(tileGeometry,mat('#d8d5ce',.3),136),new THREE.InstancedMesh(tileGeometry,mat('#e7e4dc',.3),136)],tileCounts=[0,0],tileTransform=new THREE.Object3D();for(let ix=0,x=-16;x<=16;x+=2,ix++)for(let iz=0,z=-15;z<=15;z+=2,iz++){const batch=(ix+iz)%2;tileTransform.position.set(x,-.015,z);tileTransform.updateMatrix();tileBatches[batch].setMatrixAt(tileCounts[batch]++,tileTransform.matrix)}for(const tiles of tileBatches){tiles.receiveShadow=true;tiles.instanceMatrix.needsUpdate=true;this.scene.add(tiles)}
  const back=box(32,7,.35,'#ece9df');back.position.set(0,3.5,-15.5);this.scene.add(back);for(const x of [-15.8,15.8]){const side=box(.35,7,31,'#e9e5d9');side.position.set(x,3.5,0);this.scene.add(side)}
  const roof=box(32,.35,31,'#f7f5ee');roof.position.set(0,7,-.1);this.scene.add(roof);for(let x=-12;x<=12;x+=6)for(let z=-11;z<=9;z+=6){const panel=box(3.8,.08,1.25,'#fff4cf');panel.position.set(x,6.78,z);(panel.material as THREE.MeshStandardMaterial).emissive.set('#fff0cb');(panel.material as THREE.MeshStandardMaterial).emissiveIntensity=.3;this.scene.add(panel)}
  this.sign('NAMASTE MARKET','Fresh • Local • Everyday',0,5,-14.95,7.8,'#0d6255');this.sign('FRESH PRODUCE','Farm fresh today',-10.5,3.2,-4.5,2.6,'#347744');this.sign('BAKERY','Baked this morning',-10,3.2,5.4,2.4,'#9a5b30');this.sign('CHILLED & DAIRY','Keep it cool',0,3.2,-13.9,2.6,'#277e9a');this.sign('DRINKS','Thanda refreshment',10,3.2,-5,2.4,'#ca6a25');
  for(const x of [-4.8,1.6])this.addShelfRow(x,-3.8);this.addShelfRow(-10,0);this.addShelfRow(9,1)
  // Back-wall coolers.
  for(let x=-8;x<=8;x+=4){const f=box(3.7,2.7,.8,'#8ab4b8');f.position.set(x,1.45,-13.7);this.scene.add(f);const glass=box(3.45,2.36,.06,'#d8f2f4');glass.position.set(x,1.45,-13.25);(glass.material as THREE.MeshStandardMaterial).transparent=true;(glass.material as THREE.MeshStandardMaterial).opacity=.38;this.scene.add(glass);for(let y=.6;y<2.5;y+=.65){const shelf=box(3.3,.06,.35,'#dce8e4');shelf.position.set(x,y,-13.1);this.scene.add(shelf);for(let i=0;i<6;i++){const bottle=new THREE.Mesh(new THREE.CylinderGeometry(.075,.08,.35,8),mat(['#75aa56','#eabb45','#f5f1e1'][i%3]));bottle.position.set(x-1.35+i*.53,y+.2,-13.08);this.scene.add(bottle)}}}
  // Two checkouts and small card terminals.
  for(const x of [-3.4,3.4]){const counter=box(3.8,1.1,1.15,'#d5b48b');counter.position.set(x,.57,7.3);this.scene.add(counter);const belt=box(2.9,.08,.75,'#343a3c');belt.position.set(x,.99,7.15);this.scene.add(belt);const screen=box(.34,.32,.08,'#243948');screen.position.set(x+1.3,1.28,7.3);this.scene.add(screen);this.obstacles.push({x,z:7.3,w:3.8,d:1.15})}
  // Produce island bins and bakery display.
  for(let i=0;i<4;i++){const x=-12+i*.85;const base=box(.75,.55,2.6,'#9b6037');base.position.set(x,.38,-2);this.scene.add(base);for(let k=0;k<12;k++){const fruit=new THREE.Mesh(new THREE.IcosahedronGeometry(.2,1),mat(['#e44b39','#edc63c','#57a856'][k%3]));fruit.position.set(x-.22+(k%3)*.22,.83+Math.floor(k/3)*.03,-3.05+Math.floor(k/3)*.46);fruit.castShadow=true;this.scene.add(fruit)}}
  const bakery=box(2.8,1.2,1,'#d3a36e');bakery.position.set(-10, .65,5.5);this.scene.add(bakery);const glass=box(2.7,.65,.9,'#e1f1ef');glass.position.set(-10,1.55,5.5);(glass.material as THREE.MeshStandardMaterial).transparent=true;(glass.material as THREE.MeshStandardMaterial).opacity=.32;this.scene.add(glass)
  // Entrance glazing and automatic sliding doors.
  const pane=box(8,3.2,.12,'#a6d4d3');pane.position.set(0,1.7,14.7);(pane.material as THREE.MeshStandardMaterial).transparent=true;(pane.material as THREE.MeshStandardMaterial).opacity=.26;this.scene.add(pane);this.sign('WELCOME • SWAGAT','Automatic entrance',0,3.8,14.5,4,'#14705d')
  const office=box(4.8,3.5,.25,'#b99c78');office.position.set(-12.5,1.75,-12.7);this.scene.add(office);this.sign('MANAGER','Store office',-12.5,3.3,-12.5,2.8,'#75583b');this.obstacles.push({x:-12.5,z:-12.7,w:4.8,d:2})
  // Ceiling beams, cameras, wall clock and promotional bunting.
  for(let x=-14;x<=14;x+=7){const beam=box(.12,.25,30,'#c7c5ba');beam.position.set(x,6.55,-.2);this.scene.add(beam)}
  for(const [x,z] of [[-14,-12],[14,-12],[-14,10],[14,10]] as number[][]){const cam=box(.32,.2,.26,'#29373a');cam.position.set(x,5.8,z);this.scene.add(cam)}
  const clock=new THREE.Mesh(new THREE.CircleGeometry(.42,24),mat('#faf6e9'));clock.position.set(13,4.5,-15.25);this.scene.add(clock);this.sign('SPECIAL OFFERS','Weekend value • Save more',5,4.5,-14.9,4.5,'#b63732')
  for(const p of products){const signColor=p.category==='Produce'?'#3f7f43':'#f0bd53';this.sign(p.category.toUpperCase(),`₹${p.price}  •  ${p.name}`,p.category==='Produce'?-10:p.category==='Bakery'?-10:p.category==='Drinks'?9:p.category==='Chilled'?0:p.id==='rice'?-4.8:1.6,2.65,p.category==='Produce'?-2:p.category==='Bakery'?5.4:p.category==='Drinks'?1:p.category==='Chilled'?-13:p.id==='rice'?-3.8:-3.8,2.6,signColor)}
 }
 private addShelfRow(x:number,z:number):void{const rack=new THREE.Group();rack.position.set(x,0,z);for(const zz of [-2.7,-.9,.9,2.7]){const shelf=box(1.25,2.35,.12,'#d5d0c3');shelf.position.set(0,1.18,zz);rack.add(shelf);for(const y of [.5,1.15,1.8]){const plank=box(1.35,.08,1.55,'#a87143');plank.position.set(0,y,zz);rack.add(plank);for(let i=0;i<4;i++){const product=box(.24,.38,.3,['#d34c3f','#e0b23d','#3d8c6d','#627cb5'][i%4]);product.position.set(-.45+i*.3,y+.23,zz);rack.add(product)}}}const cap=box(1.45,2.6,.14,'#176e5d');cap.position.set(0,1.3,-3.5);rack.add(cap);this.scene.add(rack);this.shelves.push(rack);this.obstacles.push({x,z,w:1.5,d:7.6})}
 private sign(title:string,sub:string,x:number,y:number,z:number,w:number,color:string):void{const c=document.createElement('canvas');c.width=768;c.height=256;const ctx=c.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,768,256);ctx.fillStyle='#fff8e9';ctx.font='bold 56px system-ui';ctx.textAlign='center';ctx.fillText(title,384,105,730);ctx.font='30px system-ui';ctx.fillText(sub,384,184,730);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;const m=new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide});const sign=new THREE.Mesh(new THREE.PlaneGeometry(w,Math.max(.9,w/3)),m);sign.position.set(x,y,z);this.scene.add(sign)}
 private makeAvatar():void{const body=new THREE.Mesh(new THREE.CapsuleGeometry(.28,.72,4,8),mat('#155f53'));body.position.y=.78;this.playerMesh.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(.22,12,10),mat('#bb815e'));head.position.y=1.48;this.playerMesh.add(head);const cap=box(.48,.12,.48,'#f1ba54');cap.position.y=1.68;this.playerMesh.add(cap);this.scene.add(this.playerMesh)}
}
