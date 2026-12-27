import './styles/main.css'
import { Audio } from './engine/audio'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { SaveStore, type SaveData, type Quality } from './engine/save'
import type { Game, Snapshot } from './game/game'
import { ITEMS_PER_CARTON, MAX_ORDER_CARTONS } from './game/catalog'
import { TouchControls } from './ui/touch'
import { normalizePaymentInput } from './ui/payment'
import { productPhoto } from './ui/product-photo'
import { cartonPrice, supplierById, type SupplierId } from './game/ventures'

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const root = document.querySelector<HTMLElement>('#ui')!
  const save = new SaveStore()
  const input = new Input(canvas)
  input.sensitivity = save.data.sensitivity
  const audio = new Audio()
  audio.setVolumes(save.data.musicVolume, save.data.sfxVolume, save.data.muted)
  document.documentElement.lang = 'en'
  document.title = 'Market Day: Supermarket 3D'

  root.innerHTML = `<section class="boot"><div class="brand-mark">M</div><strong>MARKET DAY</strong><i></i><small>Opening the store…</small></section>
  <section class="title hidden"><div class="brand-mark">M</div><p class="eyebrow">YOUR STORE. YOUR STORY.</p><h1>MARKET DAY</h1><p>Supermarket 3D</p><div class="title-card"><b>Namaste! Your neighbourhood market is ready.</b><span>Start with one shelf • earn from shoppers • buy and place your own aisles</span><button data-act="play">OPEN THE STORE</button><button data-act="install" id="installApp" class="install-app hidden">INSTALL AS AN APP</button><small>Android: install from Chrome’s menu or use the install button when it appears.</small><small>WASD move · Mouse look · E use/place · G throw · R rotate · C camera · O shop · V fridge</small><small>Cross the road to your house: stock its fridge and shelf, eat, drink, wash and sleep to skip the night.</small></div></section>
  <header class="topbar hidden"><div class="brand-small"><b>M</b> MARKET DAY</div><div class="stats" aria-label="Store stats"><span class="stat-card stat-cash"><small>CASH</small><b><i>₹</i><strong id="cash">250</strong></b></span><span class="stat-card"><small>SALES</small><b><i>₹</i><strong id="revenue">0</strong></b></span><span class="stat-card"><small>GUESTS</small><b><strong id="served">0</strong></b></span><span class="stat-card"><small>STORE LVL</small><b><strong id="level">1</strong></b></span></div><button data-act="inventory" class="inv-btn">STORE <small>☰</small></button><button data-act="shopToggle" class="shop-toggle" aria-label="Open shop" title="Open shop">OPEN</button><button data-act="camera">CAMERA</button><button data-act="pause">Ⅱ</button><div class="needs" id="needs" aria-label="Your needs"><div class="need" data-need="hunger" title="Hunger"><span class="need-icon" aria-hidden="true">🍚</span><div class="need-track"><i id="need-hunger"></i></div></div><div class="need" data-need="thirst" title="Thirst"><span class="need-icon" aria-hidden="true">💧</span><div class="need-track"><i id="need-thirst"></i></div></div><div class="need" data-need="energy" title="Energy"><span class="need-icon" aria-hidden="true">⚡</span><div class="need-track"><i id="need-energy"></i></div></div><div class="need" data-need="hygiene" title="Hygiene"><span class="need-icon" aria-hidden="true">🧼</span><div class="need-track"><i id="need-hygiene"></i></div></div></div></header>
  <div class="crosshair hidden">＋</div><div class="prompt hidden" id="prompt">Visit a checkout to serve your guests</div><div class="order hidden" id="order"></div><section class="checkout-panel hidden" id="checkoutPanel" aria-live="polite"></section><div class="toast" id="toast"></div><div class="event-banner hidden" id="cashEvent" role="status"></div><div class="event-banner launch hidden" id="launchEvent" role="status"></div><div class="event-banner parking hidden" id="parkingEvent" role="status"></div>
  <div class="controls hidden"><div class="stick"><i></i></div><div class="touch-actions"><button data-touch="interact">SCAN / USE</button><button data-touch="fridge" id="fridgeAction" class="hidden">OPEN FRIDGE</button><button data-touch="throw" id="carryAction" class="hidden">THROW</button><button data-touch="rotate" id="rotateAction" class="hidden">ROTATE</button><button data-act="camera" class="camera-touch" aria-label="Switch camera view">FIRST PERSON</button></div></div>
  <aside class="panel hidden" id="panel"><button class="close" data-act="close">×</button><p class="eyebrow">BACK OFFICE</p><h2>Store management</h2><div class="panel-grid"><div class="inventory"><h3>Inventory</h3><div id="inventoryRows"></div></div><div class="manage"><h3>Grow your market</h3><p>Start with one small shelf and a little stock. Scan baskets to earn cash, then buy fixtures and position your own layout.</p><div class="cashier-shift" id="cashierShift" aria-live="polite">No cashier rented · ₹600 for one hour</div><button data-act="hire" id="cashierRent"><span>Rent cashier · 1 hour</span><b>₹600</b></button><div class="cashier-shift" id="cleanerShift" aria-live="polite">No cleaner hired · ₹100 for one hour</div><button data-act="hireCleaner" id="cleanerRent"><span>Hire cleaner · 1 hour</span><b>₹100</b></button><button data-act="expand">Expand store <b id="expandCost">₹1,200</b></button><div class="first-floor-card"><h3>Second floor</h3><p id="firstFloorStatus">Door locked · needs ₹5,000 permit</p><button data-act="unlockFirstFloor" id="unlockFirstFloor">Get permit · ₹5,000</button></div><div class="venture-card"><h3>Parking lot</h3><p id="parkingStatus">Loading…</p><button data-act="expandParking" id="parkingExpand">Expand parking · ₹1,500</button></div><div class="venture-card"><h3>Security</h3><p id="securityStatus">Loading…</p><button data-act="toggleCctv" id="cctvToggle">CCTV monitoring OFF</button><button data-act="hireGuard" id="guardRent"><span>Rent security guard · 1 hour</span><b>₹500</b></button></div><div class="venture-card"><h3>Petrol pump</h3><p id="petrolStatus">Loading…</p><button data-act="unlockPetrol" id="petrolUnlock">Unlock petrol pump · ₹6,000</button><div id="petrolControls" class="hidden"><button data-act="orderFuel" data-litres="100" id="fuelOrder100">Order tanker · 100 L · ₹6,800</button><button data-act="orderFuel" data-litres="500" id="fuelOrder500">Order tanker · 500 L · ₹34,000</button><button data-act="hirePumpStaff" id="pumpStaffRent">Rent pump attendant · 1 hour · ₹1,200</button><div id="pumpOptions" class="pump-options"></div></div></div><h3>Today</h3><p>Team: <b id="staff">0</b> · Store level: <b id="storeLevel">1</b></p></div></div></aside>
  <aside class="computer-panel hidden" id="computerPanel"><button class="close" data-act="computerClose">×</button><p class="eyebrow">SUPPLIER TERMINAL</p><h2>Supplier market</h2><p>Browse neighbourhood staples, snacks, fresh produce and home essentials. Order stock here, then collect it at the delivery point.</p><div class="delivery-status" id="deliveryStatus"></div><div class="supplier-picker"><label><span>Supplier</span><select id="supplierSelect"><option value="local">Local supplier · base price · 30 s van</option><option value="wholesale">Wholesale depot · 15% cheaper · 75 s van</option><option value="premium">Premium distributor · 20% higher · 12 s van</option></select></label><label class="express-toggle"><input type="checkbox" id="expressOrder"><span>Express van · +10% price · arrives at once</span></label></div><div class="shortage-alert hidden" id="shortageAlert" role="status"></div><nav class="computer-tabs" aria-label="Supplier sections"><button data-computer-tab="products" class="is-active">Products</button><button data-computer-tab="fixtures">Fixtures</button><button data-computer-tab="decorations">Decorations</button><button data-computer-tab="pricing">Pricing</button><button data-computer-tab="pump">Pump supplies</button></nav><section data-tab-panel="products"><h3 class="catalog-title">Products <small id="catalogCount">56 SKUs</small></h3><label class="catalog-search"><span>Find a product</span><input id="catalogSearch" type="search" placeholder="Rice, apples, milk…" autocomplete="off"></label><div class="catalog-filters" id="catalogFilters" aria-label="Filter products"></div><div class="catalog-grid" id="supplierRows"></div></section><section data-tab-panel="fixtures" class="hidden"><h3>Fixtures &amp; delivery</h3><div class="supplier-list" id="fixtureRows"></div></section><section data-tab-panel="decorations" class="hidden"><div class="decoration-heading"><div><h3>Decorations collection</h3><p>Browse all 35 decorations. Choose any item to preview and place it in your market or in your house.</p></div><span class="decoration-count">35 ITEMS</span></div><div class="decoration-grid" id="decorationRows"></div></section><section data-tab-panel="pricing" class="hidden"><h3>Set product prices</h3><p>Loss · Maintain · Profit · Very High</p><div class="pricing-list" id="pricingRows"></div></section><section data-tab-panel="pump" class="hidden"><h3>Petrol pump supplies</h3><p>Every tyre service uses one tyre. Keep the tyre rack full, or the tyre service stops.</p><div class="supplier-list"><div class="supplier-row"><span><b>Tyre stock</b><small id="tyreStockStatus">0 / 40 tyres in stock</small></span><button data-act="buyTyres" id="tyreBuy">Buy 5 tyres · ₹300</button></div></div></section></aside>
  <aside class="pump-board-panel hidden" id="pumpBoardPanel" role="dialog" aria-label="Petrol pump service board"><button class="close" data-act="closePumpBoard" aria-label="Close service board">×</button><p class="eyebrow">SERVICE BOARD · CAR ENTRY</p><h2>Fuel &amp; car wash ON / OFF</h2><p class="pump-board-note">Cars come only for services that are ON. Tap a service to switch it. OFF rows stop that car type from coming to the pump.</p><div id="pumpBoardRows" class="pump-board-rows"></div><button class="pump-board-done" data-act="closePumpBoard">Done</button></aside>
  <section class="day-report hidden" id="dayReport" aria-live="polite"><p class="eyebrow">DAY-END REPORT</p><h2 id="dayReportTitle">Day 1</h2><div class="day-report-rows"><div><span>Sales</span><b id="dayReportSales">₹0</b></div><div><span>Costs</span><b id="dayReportCosts">₹0</b></div><div id="dayReportProfitRow"><span>Profit</span><b id="dayReportProfit">₹0</b></div><div><span>Lost shoppers</span><b id="dayReportLost">0</b></div></div><button data-act="closeDayReport">Continue trading</button></section>
  <section class="pause hidden"><h2>Store paused</h2><button data-act="resume">Continue trading</button><button data-act="settings">Settings &amp; graphics</button><button data-act="inventory">Manage store</button><button data-act="title">Close for today</button></section>
  <section class="settings hidden"><button data-act="settingsClose" aria-label="Close settings">×</button><h2>Settings</h2><div class="day-ledger"><div class="day-ledger-top"><b id="dayCounter">DAY 1</b><span id="dayClock">06:00</span></div><span id="electricityStatus">Electricity ₹10 / day</span><span id="cleanlinessStatus">Waste: 0 · Store clean</span></div><div class="settings-controls"><label class="setting-row"><span>Music</span><input name="musicVolume" type="range" min="0" max="1" step=".05"></label><label class="setting-row"><span>Sound effects</span><input name="sfxVolume" type="range" min="0" max="1" step=".05"></label><label class="setting-row"><span>Camera-look sensitivity</span><output id="sensitivityValue">1.0×</output><input name="sensitivity" type="range" min=".2" max="3" step=".1" aria-label="Camera-look sensitivity"></label><label class="setting-row"><span>Graphics quality</span><select name="quality"><option value="low">Battery saver</option><option value="medium">Balanced</option><option value="high">Ultra</option></select></label></div><div class="settings-staff"><h3>Staff</h3><p>Hire workers here. The pump attendant walks to each car and serves it. Without an attendant, stand next to the car to do the work yourself.</p><div class="staff-row"><div class="cashier-shift" id="setCashierShift">No cashier rented · ₹600 for one hour</div><button data-act="hire" id="setCashierRent"><span>Rent cashier · 1 hour</span><b>₹600</b></button></div><div class="staff-row"><div class="cashier-shift" id="setCleanerShift">No cleaner hired · ₹100 for one hour</div><button data-act="hireCleaner" id="setCleanerRent"><span>Hire cleaner · 1 hour</span><b>₹100</b></button></div><div class="staff-row"><div class="cashier-shift" id="setGuardShift">No guard hired · ₹500 for one hour</div><button data-act="hireGuard" id="setGuardRent"><span>Rent security guard · 1 hour</span><b>₹500</b></button></div><div class="staff-row"><div class="cashier-shift" id="setPumpShift">No pump attendant · ₹1,200 for one hour</div><button data-act="hirePumpStaff" id="setPumpStaffRent"><span>Rent pump attendant · 1 hour</span><b>₹1,200</b></button></div></div><button data-act="settingsClose">Done</button></section>`

  const show = (selector: string) => {
    for (const element of root.querySelectorAll<HTMLElement>('.title,.topbar,.crosshair,.prompt,.order,.controls,.panel,.computer-panel,.pause,.settings,.day-report')) element.classList.add('hidden')
    root.querySelector<HTMLElement>(selector)?.classList.remove('hidden')
  }
  const toast = (text: string) => {
    const element = root.querySelector<HTMLElement>('#toast')!
    element.textContent = text
    element.classList.add('show')
    window.setTimeout(() => element.classList.remove('show'), 2300)
  }
  type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
  let installPrompt: InstallPromptEvent | undefined
  const installButton = root.querySelector<HTMLButtonElement>('#installApp')!
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    installPrompt = event as InstallPromptEvent
    installButton.classList.remove('hidden')
  })
  window.addEventListener('appinstalled', () => {
    installPrompt = undefined
    installButton.classList.add('hidden')
    toast('Market Day is installed. Open it from your Android app list.')
  })
  const installApp = async () => {
    if (!installPrompt) { toast('In Android Chrome, open ⋮ and choose Install app. Load the game online once first if this option is missing.'); return }
    const prompt = installPrompt
    installPrompt = undefined
    await prompt.prompt()
    const choice = await prompt.userChoice
    if (choice.outcome === 'accepted') installButton.classList.add('hidden')
    else toast('Install was cancelled. You can install later from Chrome’s ⋮ menu.')
  }
  const formatLease = (seconds: number): string => {
    const value = Math.max(0, Math.ceil(seconds)), hours = Math.floor(value / 3600), minutes = Math.floor(value % 3600 / 60), rest = value % 60
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}` : `${minutes}:${String(rest).padStart(2, '0')}`
  }
  const escapeHTML = (value: string) => value.replace(/[&<>\"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' })[char]!)
  let game: Game | undefined
  let loop: GameLoop | undefined
  let snap: Snapshot | undefined
  let computerWasOpen = false
  let checkoutWasVisible = false
  let catalogCategory = 'All'
  let catalogQuery = ''
  let supplierId: SupplierId = 'local'
  let expressOrder = false
  const pricingTiers = ['loss', 'maintain', 'profit', 'very-high'] as const
  const pricingLabels = ['Loss', 'Maintain', 'Profit', 'Very High']

  const nodeCache = new Map<string, HTMLElement>()
  const q = <T extends HTMLElement>(selector: string): T => { let node = nodeCache.get(selector); if (!node) { node = root.querySelector<T>(selector)!; nodeCache.set(selector, node) } return node as T }
  const textCache = new Map<string, string>()
  const setText = (selector: string, value: string) => { if (textCache.get(selector) !== value) { textCache.set(selector, value); q(selector).textContent = value } }
  let lastCatalogKey = '', lastCheckoutKey = '', lastInventoryKey = '', lastPricingKey = '', lastDecorKey = '', lastFixtureKey = '', lastBoardKey = ''
  let boardWasOpen = false
  let shownDayReportKey = ''
  const closeDayReport = () => {
    root.querySelector('.day-report')!.classList.add('hidden')
    game?.resume()
    show('.topbar')
    root.querySelector('.prompt')!.classList.remove('hidden')
    root.querySelector('.controls')!.classList.remove('hidden')
    loop?.resetAccumulator()
    if (game?.mode === 'playing') input.lockPointer()
  }
  const catalogSignature = (state: Snapshot) => JSON.stringify([state.stock.map(p => [p.id, p.qty, p.price, p.tier]), state.deliveries, state.dropped, state.carrying, state.cash, state.fixtures.filter(f => f.placed).map(f => f.id)])
  const renderCatalog = (state: Snapshot) => {
    lastCatalogKey = catalogSignature(state)
    const categories = ['All', ...new Set(state.stock.map(product => product.category))]
    if (!categories.includes(catalogCategory)) catalogCategory = 'All'
    const filterRoot = root.querySelector<HTMLElement>('#catalogFilters')!
    filterRoot.innerHTML = categories.map(category => {
      const count = category === 'All' ? state.stock.length : state.stock.filter(product => product.category === category).length
      return `<button type="button" class="catalog-filter${category === catalogCategory ? ' is-active' : ''}" data-catalog-filter="${escapeHTML(category)}" aria-pressed="${category === catalogCategory}">${escapeHTML(category)}<span>${count}</span></button>`
    }).join('')
    const query = catalogQuery.trim().toLocaleLowerCase()
    const filtered = state.stock.filter(product => (catalogCategory === 'All' || product.category === catalogCategory) && (!query || `${product.name} ${product.category} ${product.unit ?? ''}`.toLocaleLowerCase().includes(query)))
    root.querySelector<HTMLElement>('#catalogCount')!.textContent = `${filtered.length} / ${state.stock.length} SKUs`
    const rows = root.querySelector<HTMLElement>('#supplierRows')!
    if (!filtered.length) { rows.innerHTML = '<div class="catalog-empty">No matching products. Try another name or category.</div>'; return }
    rows.innerHTML = filtered.map(product => {
      const pendingUnits = state.deliveries.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0) + state.dropped.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0)
      const carriedUnits = state.carrying?.id === product.id ? state.carrying.qty : 0
      const incomingUnits = pendingUnits + carriedUnits
      const incomingCartons = state.deliveries.filter(delivery => delivery.id === product.id && delivery.qty > 0).length + state.dropped.filter(delivery => delivery.id === product.id && delivery.qty > 0).length + (state.carrying?.id === product.id && state.carrying.qty > 0 ? 1 : 0)
      const cartonCost = cartonPrice(product.cost, supplierId, expressOrder)
      const initialCartons = 1
      const requiredFixture = product.category === 'Chilled' || product.category === 'Drinks' ? 'fridge' : product.category === 'Produce' ? 'produce' : product.category === 'Accessories' ? 'hatstand' : null
      const missingFixture = requiredFixture && !(state.fixtures.find(fixture => fixture.id === requiredFixture)?.placed)
      const disabled = !!missingFixture
      const action = missingFixture ? `Needs ${requiredFixture === 'fridge' ? 'a fridge' : requiredFixture === 'produce' ? 'a produce stand' : 'a hatstand'}` : `Order ${initialCartons} box · ₹${cartonCost}`
      const photo = productPhoto(product)
      return `<article class="product-card">
        <div class="product-card-top"><img class="product-photo" src="${escapeHTML(photo)}" alt="${escapeHTML(product.name)} product" loading="lazy" decoding="async"><div class="product-stock"><span class="stock-pill">${product.qty} in stock</span>${incomingCartons > 0 ? `<small class="product-incoming">${incomingCartons} box${incomingCartons === 1 ? '' : 'es'} · ${incomingUnits} items incoming</small>` : ''}</div></div>
        <h4>${escapeHTML(product.name)}</h4><p class="product-meta">${escapeHTML(product.category)} · ${escapeHTML(product.unit ?? 'standard pack')}</p>
        <div class="product-prices"><span>Supplier item / box<strong>₹${product.cost} / ₹${cartonCost}</strong></span><span>Retail per item<strong>₹${product.price}</strong></span></div>
        <label style="display:block;margin:.6rem 0 .3rem;font-size:.8rem">Boxes to order<input data-order-cartons="${escapeHTML(product.id)}" type="number" inputmode="numeric" min="1" max="${MAX_ORDER_CARTONS}" step="1" value="${initialCartons}" ${missingFixture ? 'disabled' : ''} aria-label="Boxes to order for ${escapeHTML(product.name)}" style="display:block;width:100%;box-sizing:border-box;margin-top:.25rem;padding:.55rem"></label>
        <small>1 box = 1 carton = ${ITEMS_PER_CARTON} items · ₹${cartonCost} per box · max ${MAX_ORDER_CARTONS}</small>
        <button class="order-button" data-act="orderDelivery" data-id="${escapeHTML(product.id)}" data-carton-cost="${cartonCost}" data-max="${MAX_ORDER_CARTONS}" data-cash="${state.cash}" data-fixture-blocked="${missingFixture ? 'true' : 'false'}" ${disabled ? 'disabled' : ''}>${action}</button>
        <small class="incoming-note" data-order-feedback>${missingFixture ? 'Requires matching display fixture' : `Current cash ₹${state.cash}. Total updates with the box count.`}</small>
      </article>`
    }).join('')
  }

  const cashEventBanner = root.querySelector<HTMLElement>('#cashEvent')!
  const launchEventBanner = root.querySelector<HTMLElement>('#launchEvent')!
  const parkingEventBanner = root.querySelector<HTMLElement>('#parkingEvent')!
  const renderCashEvent = () => {
    const event = snap?.cashEvent
    if (!event?.active) { cashEventBanner.classList.add('hidden'); return }
    const remaining = Math.max(0, Math.ceil((event.endsAt - Date.now()) / 1000))
    if (remaining <= 0) { game?.checkCashEvent(); if (!snap?.cashEvent?.active) { cashEventBanner.classList.add('hidden'); return } }
    const text = `CASH EVENT · +₹${event.amount.toLocaleString('en-IN')} · ${formatLease(remaining)} left`
    if (cashEventBanner.textContent !== text) cashEventBanner.textContent = text
    cashEventBanner.classList.remove('hidden')
  }
  const renderLaunchEvent = () => {
    const event = snap?.launchEvent
    if (!event?.active) { launchEventBanner.classList.add('hidden'); return }
    const remaining = Math.max(0, Math.ceil((event.endsAt - Date.now()) / 1000))
    if (remaining <= 0) { game?.checkCashEvent(); if (!snap?.launchEvent?.active) { launchEventBanner.classList.add('hidden'); return } }
    const text = `PETROL PUMP LAUNCH EVENT · +₹${event.amount.toLocaleString('en-IN')} · ${formatLease(remaining)} left`
    if (launchEventBanner.textContent !== text) launchEventBanner.textContent = text
    launchEventBanner.classList.remove('hidden')
  }
  const renderParkingEvent = () => {
    const event = snap?.parkingEvent
    if (!event?.active) { parkingEventBanner.classList.add('hidden'); return }
    const remaining = Math.max(0, Math.ceil((event.endsAt - Date.now()) / 1000))
    if (remaining <= 0) { game?.checkCashEvent(); if (!snap?.parkingEvent?.active) { parkingEventBanner.classList.add('hidden'); return } }
    const text = `PARKING LOT GRAND OPENING · +₹${event.amount.toLocaleString('en-IN')} · ${formatLease(remaining)} left`
    if (parkingEventBanner.textContent !== text) parkingEventBanner.textContent = text
    parkingEventBanner.classList.remove('hidden')
  }
  const update = (state: Snapshot) => {
    snap = state
    const shortage = q<HTMLElement>('#shortageAlert')
    shortage.classList.toggle('hidden', !state.shortage)
    setText('#shortageAlert', state.shortage ? `there is shortage of ${state.shortage.name} product` : '')
    const report = state.dayReport
    const reportKey = report ? `${report.day}:${report.sales}:${report.costs}:${report.profit}:${report.lostShoppers}` : ''
    if (report && reportKey !== shownDayReportKey) {
      shownDayReportKey = reportKey
      setText('#dayReportTitle', `Day ${report.day}`)
      setText('#dayReportSales', `₹${report.sales.toLocaleString('en-IN')}`)
      setText('#dayReportCosts', `₹${report.costs.toLocaleString('en-IN')}`)
      setText('#dayReportProfit', `${report.profit < 0 ? '−' : ''}₹${Math.abs(report.profit).toLocaleString('en-IN')}`)
      setText('#dayReportLost', String(report.lostShoppers))
      q<HTMLElement>('#dayReportProfitRow').classList.toggle('is-loss', report.profit < 0)
      if (game?.mode === 'playing') game.pause()
      input.unlockPointer()
      show('.day-report')
    }
    setText('#cash', state.cash.toLocaleString('en-IN'))
    setText('#dayCounter', `DAY ${state.day} · ${state.isNight ? 'NIGHT' : 'DAY'}`)
    setText('#dayClock', state.clock)
    setText('#electricityStatus', state.electricityDebt ? `Electricity ₹10/day · ₹${state.electricityDebt} outstanding` : 'Electricity ₹10/day · paid')
    setText('#cleanlinessStatus', state.waste ? `Waste: ${state.waste} · Customers may decrease` : 'Waste: 0 · Store clean')
    setText('#revenue', state.revenue.toLocaleString('en-IN'))
    setText('#served', String(state.served))
    setText('#level', String(state.level))
    setText('#firstFloorStatus', state.firstFloorUnlocked ? (state.upstairs ? 'Permit active · you are on the second floor showroom' : 'Permit active · door open — walk up the stairs in the market corner') : `Door closed · needs ₹5,000 permit (you have ₹${state.cash.toLocaleString('en-IN')})`)
    { const unlockButton = q<HTMLButtonElement>('#unlockFirstFloor'); const canUnlock = state.cash >= 5000; const unlockLabel = state.firstFloorUnlocked ? 'Second floor door open' : canUnlock ? 'Get permit · ₹5,000' : 'Need ₹5,000'; unlockButton.disabled = state.firstFloorUnlocked || !canUnlock; if (unlockButton.textContent !== unlockLabel) unlockButton.textContent = unlockLabel }
    const security = state.security
    const cctvButton = q<HTMLButtonElement>('#cctvToggle')
    const cctvLabel = security.cctvOn ? 'CCTV monitoring ON · tap to turn off' : 'CCTV monitoring OFF · tap to turn on'
    if (cctvButton.textContent !== cctvLabel) cctvButton.textContent = cctvLabel
    setText('#securityStatus', `Inventory loss: ${security.inventoryLoss} item(s) · ${security.thiefActive ? 'Suspicious shopper inside! ' : ''}${security.guardSeconds > 0 ? `Guard on shift ${formatLease(security.guardSeconds)}` : 'No guard on shift'}`)
    const guardRent = q<HTMLButtonElement>('#guardRent')
    const guardActive = security.guardSeconds > 0
    guardRent.disabled = guardActive || state.cash < 500
    const guardLabel = guardActive ? 'Guard currently on shift' : 'Rent security guard · 1 hour'
    if (guardRent.querySelector('span')!.textContent !== guardLabel) guardRent.querySelector('span')!.textContent = guardLabel
    const guardBadge = guardActive ? 'ACTIVE' : '₹500'
    if (guardRent.querySelector('b')!.textContent !== guardBadge) guardRent.querySelector('b')!.textContent = guardBadge
    const parking = state.parking
    const parkingMaxed = parking.level >= 3
    const parkingEventPending = parkingMaxed && !state.parkingEvent
    const parkingGoal = parkingMaxed ? '' : ' · expand to full size (12 spaces) for a one-time permanent ₹20,000 grand opening reward'
    setText('#parkingStatus', `Level ${parking.level} · ${parking.parked} / ${parking.spaces} cars parked · some customers walk in and some drive in and park · you can walk into the lot on the right side${parkingGoal}`)
    const parkingButton = q<HTMLButtonElement>('#parkingExpand')
    parkingButton.disabled = (parkingMaxed && !parkingEventPending) || state.cash < parking.upgradeCost
    const parkingLabel = parkingMaxed ? (parkingEventPending ? 'Claim ₹20,000 grand opening event' : 'Parking lot is full size') : `Expand parking · ₹${parking.upgradeCost.toLocaleString('en-IN')}`
    if (parkingButton.textContent !== parkingLabel) parkingButton.textContent = parkingLabel
    const petrol = state.petrol
    const petrolText = !petrol.unlocked ? 'Locked · unlock the big petrol pump for ₹6,000. A ₹10,000 launch event starts at once. Unlock includes 120 L starter fuel.' : `Fuel tank: ${petrol.fuel} / ${petrol.capacity} L · Tyres: ${petrol.tyres} / ${petrol.tyreMax} · Petrol ₹${petrol.pricePerLitre}/L · Buy ₹${petrol.costPerLitre}/L · 3 fuel lanes, car wash, air, oil and tyre service · fuel cars come when the tank has fuel and a fuel lane is ON${petrol.fuel < 8 ? ' · TANK EMPTY: order a tanker' : ''} · tyres are used by each tyre service, buy more in the computer${petrol.attendantSeconds > 0 ? ` · attendant on shift ${formatLease(petrol.attendantSeconds)} (serves every car)` : ' · no pump attendant: hire one in Settings or stand near the car'}${petrol.tankerLitres > 0 ? ` · ${petrol.tankerLitres} L tanker arriving` : ''}`
    setText('#petrolStatus', petrolText)
    const pumpOptions = q<HTMLElement>('#pumpOptions')
    const pumpOptionsHtml = petrol.options.map(option => `<button data-act="togglePumpOption" data-option="${option.id}"${option.enabled ? '' : ' class="is-off"'}>${escapeHTML(option.name)} · ₹${option.price} · ${option.enabled ? 'ON' : 'OFF'}</button>`).join('')
    if (pumpOptions && pumpOptions.dataset.sig !== pumpOptionsHtml) { pumpOptions.dataset.sig = pumpOptionsHtml; pumpOptions.innerHTML = pumpOptionsHtml }
    setText('#tyreStockStatus', `${petrol.tyres} / ${petrol.tyreMax} tyres in stock · each tyre service uses 1 tyre`)
    const tyreBuy = q<HTMLButtonElement>('#tyreBuy')
    const tyreFull = petrol.tyres + petrol.tyrePack > petrol.tyreMax
    tyreBuy.disabled = tyreFull || state.cash < petrol.tyreCost
    const tyreLabel = tyreFull ? 'Tyre rack is full' : state.cash < petrol.tyreCost ? `Need ₹${petrol.tyreCost}` : `Buy ${petrol.tyrePack} tyres · ₹${petrol.tyreCost}`
    if (tyreBuy.textContent !== tyreLabel) tyreBuy.textContent = tyreLabel
    const petrolUnlock = q<HTMLButtonElement>('#petrolUnlock')
    petrolUnlock.classList.toggle('hidden', petrol.unlocked)
    petrolUnlock.disabled = state.cash < 6000
    const petrolUnlockLabel = state.cash >= 6000 ? 'Unlock petrol pump · ₹6,000' : 'Need ₹6,000 to unlock'
    if (petrolUnlock.textContent !== petrolUnlockLabel) petrolUnlock.textContent = petrolUnlockLabel
    q<HTMLElement>('#petrolControls').classList.toggle('hidden', !petrol.unlocked)
    const fuel100 = q<HTMLButtonElement>('#fuelOrder100')
    const fuel500 = q<HTMLButtonElement>('#fuelOrder500')
    fuel100.disabled = !!petrol.tankerLitres || state.cash < 100 * petrol.costPerLitre
    fuel500.disabled = !!petrol.tankerLitres || state.cash < 500 * petrol.costPerLitre
    const pumpStaff = q<HTMLButtonElement>('#pumpStaffRent')
    const pumpStaffActive = petrol.attendantSeconds > 0
    pumpStaff.disabled = pumpStaffActive || state.cash < 1200
    const pumpStaffLabel = pumpStaffActive ? 'Attendant on shift · walks to each car' : 'Rent pump attendant · 1 hour · ₹1,200 · serves every car'
    if (pumpStaff.textContent !== pumpStaffLabel) pumpStaff.textContent = pumpStaffLabel
    const cleanerShift = q<HTMLElement>('#cleanerShift')
    const cleanerRent = q<HTMLButtonElement>('#cleanerRent')
    const cleanerActive = state.cleanerSeconds > 0
    const cleanerText = cleanerActive ? `CLEANER ON SHIFT · ${formatLease(state.cleanerSeconds)} remaining · sweeping litter` : 'No cleaner hired · ₹100 buys one hour'
    if (cleanerShift.textContent !== cleanerText) cleanerShift.textContent = cleanerText
    cleanerShift.classList.toggle('is-active', cleanerActive)
    cleanerRent.disabled = cleanerActive || state.cash < 100
    const cleanerLabel = cleanerActive ? 'Cleaner currently on shift' : 'Hire cleaner · 1 hour'
    if (cleanerRent.querySelector('span')!.textContent !== cleanerLabel) cleanerRent.querySelector('span')!.textContent = cleanerLabel
    const cleanerBadge = cleanerActive ? 'ACTIVE' : '₹100'
    if (cleanerRent.querySelector('b')!.textContent !== cleanerBadge) cleanerRent.querySelector('b')!.textContent = cleanerBadge
    const needLabels = { hunger: 'Hunger', thirst: 'Thirst', energy: 'Energy', hygiene: 'Hygiene' } as const
    for (const key of ['hunger', 'thirst', 'energy', 'hygiene'] as const) {
      const value = Math.max(0, Math.min(100, state.needs[key])), row = q<HTMLElement>(`.need[data-need="${key}"]`), bar = q<HTMLElement>(`#need-${key}`), rounded = Math.round(value)
      if (row.dataset.pct !== String(rounded)) {
        row.dataset.pct = String(rounded)
        bar.style.width = `${value}%`
        row.classList.toggle('is-low', value < 25)
        row.classList.toggle('is-mid', value >= 25 && value < 50)
        row.title = `${needLabels[key]}: ${rounded}%`
        row.setAttribute('aria-label', `${needLabels[key]} ${rounded} percent`)
      }
    }
    renderCashEvent()
    renderLaunchEvent()
    renderParkingEvent()
    for (const cameraButton of root.querySelectorAll<HTMLButtonElement>('[data-act="camera"]')) cameraButton.textContent = state.camera === 'third' ? 'FIRST PERSON' : 'THIRD PERSON'
    const shopToggle = q<HTMLButtonElement>('[data-act="shopToggle"]')
    shopToggle.textContent = state.shopOpen ? 'CLOSE' : 'OPEN'
    shopToggle.setAttribute('aria-label', state.shopOpen ? 'Close shop' : 'Open shop')
    shopToggle.title = state.shopOpen ? 'Close shop' : 'Open shop'
    shopToggle.classList.toggle('shop-open', state.shopOpen)
    setText('#staff', String(state.staff))
    setText('#storeLevel', String(state.level))
    const cashierShift = q<HTMLElement>('#cashierShift')
    const cashierRent = q<HTMLButtonElement>('#cashierRent')
    const cashierActive = state.cashierSeconds > 0
    const cashierText = cashierActive ? `CASHIER ON SHIFT · ${formatLease(state.cashierSeconds)} remaining · serving the checkout` : 'No cashier rented · ₹600 buys one hour'
    if (cashierShift.textContent !== cashierText) cashierShift.textContent = cashierText
    cashierShift.classList.toggle('is-active', cashierActive)
    cashierRent.disabled = cashierActive || state.cash < 600
    const rentLabel = cashierActive ? 'Cashier currently on shift' : 'Rent cashier · 1 hour'
    if (cashierRent.querySelector('span')!.textContent !== rentLabel) cashierRent.querySelector('span')!.textContent = rentLabel
    const rentBadge = cashierActive ? 'ACTIVE' : '₹600'
    if (cashierRent.querySelector('b')!.textContent !== rentBadge) cashierRent.querySelector('b')!.textContent = rentBadge
    const syncStaffRow = (shiftSelector: string, buttonSelector: string, active: boolean, shiftText: string, activeLabel: string, idleLabel: string, idleBadge: string, disabled: boolean) => {
      setText(shiftSelector, shiftText)
      q(shiftSelector).classList.toggle('is-active', active)
      const staffButton = q<HTMLButtonElement>(buttonSelector)
      staffButton.disabled = disabled
      const label = active ? activeLabel : idleLabel
      if (staffButton.querySelector('span')!.textContent !== label) staffButton.querySelector('span')!.textContent = label
      const badge = active ? 'ACTIVE' : idleBadge
      if (staffButton.querySelector('b')!.textContent !== badge) staffButton.querySelector('b')!.textContent = badge
    }
    syncStaffRow('#setCashierShift', '#setCashierRent', cashierActive, cashierText, 'Cashier currently on shift', 'Rent cashier · 1 hour', '₹600', cashierActive || state.cash < 600)
    syncStaffRow('#setCleanerShift', '#setCleanerRent', cleanerActive, cleanerText, 'Cleaner currently on shift', 'Hire cleaner · 1 hour', '₹100', cleanerActive || state.cash < 100)
    syncStaffRow('#setGuardShift', '#setGuardRent', security.guardSeconds > 0, security.guardSeconds > 0 ? `GUARD ON SHIFT · ${formatLease(security.guardSeconds)} remaining · patrolling` : 'No guard hired · ₹500 buys one hour', 'Guard currently on shift', 'Rent security guard · 1 hour', '₹500', security.guardSeconds > 0 || state.cash < 500)
    syncStaffRow('#setPumpShift', '#setPumpStaffRent', petrol.attendantSeconds > 0, petrol.attendantSeconds > 0 ? `PUMP ATTENDANT ON SHIFT · ${formatLease(petrol.attendantSeconds)} remaining · serving cars` : petrol.unlocked ? 'No pump attendant · cars wait until you hire one or stand near the car' : 'Unlock the petrol pump first', 'Attendant on shift · serving cars', 'Rent pump attendant · 1 hour', '₹1,200', petrol.attendantSeconds > 0 || state.cash < 1200 || !petrol.unlocked)
    setText('#expandCost', state.level >= 3 ? 'MAX' : `₹${state.level === 1 ? 1200 : 2400}`)
    setText('#prompt', state.prompt || 'Walk to a checkout counter and press E, or tap the counter, to use the cashier view')
    setText('#order', state.checkout ? `CHECKOUT · ${state.checkout.method.toUpperCase()} · ₹${state.checkout.total.toFixed(2)}${state.checkout.stage === 'change' ? ` · CHANGE ₹${state.checkout.changeDue.toFixed(2)} · SELECTED ₹${state.checkout.changeGiven.toFixed(2)}` : state.checkout.stage === 'card-reader' ? ' · POS TERMINAL' : ''}` : state.order ? `CUSTOMER BASKET · ${state.order}` : '')
    const checkoutPanel = q<HTMLElement>('#checkoutPanel')
    const checkoutKey = JSON.stringify([state.checkout, state.lastApproval, state.checkout?.stage === 'scanning' ? state.order : ''])
    if (checkoutKey !== lastCheckoutKey) {
      lastCheckoutKey = checkoutKey
      const checkout = state.checkout
      if (!checkout) {
        if (state.lastApproval) {
          checkoutPanel.classList.remove('hidden')
          checkoutPanel.innerHTML = `<div class="approval-banner"><b>✓ APPROVED</b><span>₹${Math.round(state.lastApproval.total).toLocaleString('en-IN')} paid by ${state.lastApproval.method}</span></div>`
        } else if (state.cashierView) {
          checkoutPanel.classList.remove('hidden')
          checkoutPanel.innerHTML = `<strong class="checkout-head">💳 CASHIER VIEW</strong><div class="checkout-body"><p class="cashier-hint">${escapeHTML(state.prompt || 'Waiting for the first customer at the counter.')}</p><div class="checkout-actions-row"><button type="button" class="big-btn" data-act="scanItem">START NEXT SALE</button><button type="button" class="secondary" data-act="cashierClose">LEAVE COUNTER</button></div></div>`
        } else {
          checkoutPanel.classList.add('hidden')
          checkoutPanel.innerHTML = ''
        }
      } else if (checkout.stage === 'scanning') {
        checkoutPanel.classList.remove('hidden')
        const last = checkout.lastItem
        checkoutPanel.innerHTML = `<strong class="checkout-head">💳 CASHIER VIEW · SCANNING</strong>
          <div class="checkout-body">
            <div class="checkout-receipt"><span>Register screen</span><b>${last ? `${escapeHTML(last.name)} · ₹${last.price}` : '—'}</b><span>Running total</span><b class="checkout-total">₹${Math.round(checkout.scannedTotal)}</b><span>Scanned</span><b>${checkout.itemsScanned} / ${checkout.itemsTotal} items</b><span>Still on belt</span><b>${escapeHTML(state.order || 'All items scanned')}</b><span>Customer patience</span><b>${checkout.satisfaction}%</b></div>
            <div class="checkout-side">
              <p class="cashier-hint">Tap or drag each item on the belt across the scanner.</p>
              <button type="button" class="big-btn" data-act="scanItem" ${checkout.itemsScanned >= checkout.itemsTotal ? 'disabled' : ''}>SCAN NEXT ITEM</button>
              <div class="checkout-footer"><button type="button" class="secondary" data-act="cashierClose">LEAVE COUNTER</button></div>
            </div>
          </div>`
      } else if (checkout.stage === 'payment') {
        checkoutPanel.classList.remove('hidden')
        const isCash = checkout.method === 'cash'
        checkoutPanel.innerHTML = `<strong class="checkout-head">${isCash ? '💵 CASH PAYMENT' : '💳 CARD PAYMENT'} · ₹${Math.round(checkout.total)}</strong>
          <div class="checkout-body">
            <div class="checkout-left">
              <div class="checkout-receipt"><span>Items scanned</span><b>All ${checkout.itemsTotal} items</b><span>Amount due</span><b class="checkout-total">₹${Math.round(checkout.total)}</b><span>Customer patience</span><b>${checkout.satisfaction}%</b></div>
              <div class="checkout-offer"><small>Customer ${isCash ? 'holds cash' : 'holds a card'}</small><b>${isCash ? `₹${Math.round(checkout.cashTendered)}` : 'BANK CARD'}</b></div>
            </div>
            <div class="checkout-side">
              <p class="cashier-hint">Tap the ${isCash ? 'cash' : 'card'} in the customer’s hand, or press the button.</p>
              <button type="button" class="big-btn" data-act="takePayment">TAKE ${isCash ? 'CASH' : 'CARD'}</button>
              <div class="checkout-footer"><button type="button" class="secondary" data-act="cashierClose">LEAVE COUNTER</button></div>
            </div>
          </div>`
      } else if (checkout.stage === 'change') {
        checkoutPanel.classList.remove('hidden')
        const due = Math.round(checkout.changeDue), selected = Math.round(checkout.changeGiven), remaining = Math.max(0, due - selected), exact = selected === due
        const denominations = [500, 200, 100, 50, 20, 10, 5, 2, 1]
        checkoutPanel.innerHTML = `<strong class="checkout-head">💵 CASH DRAWER · CHANGE ₹${due}</strong>
          <div class="checkout-body">
            <div class="checkout-left">
              <div class="checkout-receipt"><span>Bill total</span><b>₹${Math.round(checkout.total)}</b><span>Cash received</span><b>₹${Math.round(checkout.paid)}</b><span>Change due</span><b class="checkout-total">₹${due}</b><span>Change selected</span><b>₹${selected}</b></div>
              <div class="change-total"><span>${exact ? 'Exact change ready' : 'Still to give'}</span><b>${exact ? '✓' : `₹${remaining}`}</b><small>Tap notes and coins to build exactly ₹${due}.</small></div>
            </div>
            <div class="checkout-side">
              <div class="denomination-grid" aria-label="Cash drawer">${denominations.map(value => `<button type="button" class="${value >= 10 ? 'denom-note' : 'denom-coin'}" data-act="addChange" data-denomination="${value}" ${value > remaining ? 'disabled' : ''}>₹${value}<small>${value >= 10 ? 'note' : 'coin'}</small></button>`).join('')}</div>
              <div class="change-actions"><button type="button" class="secondary" data-act="undoChange" ${selected <= 0 ? 'disabled' : ''}>UNDO</button><button type="button" class="big-btn" data-act="submitPayment" data-payment-confirm="change" ${exact ? '' : 'disabled'}>GIVE</button></div>
            </div>
          </div>`
      } else {
        checkoutPanel.classList.remove('hidden')
        const keys = ['1','2','3','4','5','6','7','8','9','clear','0','backspace']
        checkoutPanel.innerHTML = `<strong class="checkout-head">💳 CARD MACHINE · BILL ₹${Math.round(checkout.total)}</strong>
          <div class="checkout-body">
            <div class="checkout-left">
              <div class="pos-terminal ${checkout.paymentError ? 'has-error' : ''}"><small>${checkout.paymentApproved ? 'PAYMENT' : checkout.paymentError ? 'ERROR' : 'ENTER BILL AMOUNT'}</small><b>₹${escapeHTML(checkout.cardEntry || '0')}</b>${checkout.paymentError ? `<em class="payment-error">${escapeHTML(checkout.paymentError)}</em>` : ''}${checkout.paymentApproved ? '<em class="payment-approved">✓ APPROVED</em>' : ''}</div>
              <p class="cashier-hint">Type the bill amount in whole rupees, then press OK.</p>
            </div>
            <div class="checkout-side">
              <div class="pos-keypad" aria-label="Card machine keypad">${keys.map(key => `<button type="button" data-act="cardKey" data-key="${key}" ${key === 'clear' ? 'class="wide-key"' : key === 'backspace' ? 'aria-label="Backspace"' : ''}>${key === 'clear' ? 'CLR' : key === 'backspace' ? '⌫' : key}</button>`).join('')}<button type="button" class="ok-key big-btn" data-act="submitPayment" data-payment-confirm="card">OK</button></div>
              <div class="checkout-footer"><button type="button" class="secondary" data-act="cashierClose">LEAVE COUNTER</button></div>
            </div>
          </div>`
      }
    }
    const checkoutVisible = !checkoutPanel.classList.contains('hidden')
    const controlsLocked = checkoutVisible || state.cashierView
    root.classList.toggle('cashier-mode', state.cashierView)
    root.querySelector<HTMLElement>('.controls')!.classList.toggle('checkout-active', controlsLocked)
    if (controlsLocked !== checkoutWasVisible) {
      checkoutWasVisible = controlsLocked
      if (controlsLocked) input.unlockPointer()
      else if (game?.mode === 'playing' && !state.computerOpen && !state.pumpBoardOpen) input.lockPointer()
    }
    const inventoryKey = JSON.stringify([state.stock.map(product => [product.id, product.qty, product.price, product.tier]), state.deliveries, state.dropped, state.carrying])
    if (inventoryKey !== lastInventoryKey) {
      lastInventoryKey = inventoryKey
      q('#inventoryRows').innerHTML = state.stock.map(product => {
      const pendingUnits = state.deliveries.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0) + state.dropped.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0)
      const carriedUnits = state.carrying?.id === product.id ? state.carrying.qty : 0
      const incomingUnits = pendingUnits + carriedUnits
      const incomingCartons = state.deliveries.filter(delivery => delivery.id === product.id && delivery.qty > 0).length + state.dropped.filter(delivery => delivery.id === product.id && delivery.qty > 0).length + (state.carrying?.id === product.id && state.carrying.qty > 0 ? 1 : 0)
      const incomingLabel = incomingCartons > 0 ? ` · Incoming: ${incomingCartons} box${incomingCartons === 1 ? '' : 'es'} (${incomingUnits} items)` : ''
      return `<div class="stock-row"><span><b>${product.name}</b><small>${product.category} · ₹${product.price} retail/item</small><small>In stock: ${product.qty} item${product.qty === 1 ? '' : 's'}${incomingLabel}</small></span></div>`
    }).join('')
    }

    const computerPanel = q<HTMLElement>('#computerPanel')
    computerPanel.classList.toggle('hidden', !state.computerOpen)
    if (state.computerOpen) q('#panel').classList.add('hidden')
    if (state.computerOpen !== computerWasOpen) {
      if (state.computerOpen) { lastCatalogKey = ''; lastPricingKey = ''; lastDecorKey = ''; lastFixtureKey = '' }
      if (state.computerOpen) input.unlockPointer()
      else input.lockPointer()
      computerWasOpen = state.computerOpen
    }
    const boardPanel = q<HTMLElement>('#pumpBoardPanel')
    boardPanel.classList.toggle('hidden', !state.pumpBoardOpen)
    if (state.pumpBoardOpen) q('#panel').classList.add('hidden')
    if (state.pumpBoardOpen !== boardWasOpen) {
      if (state.pumpBoardOpen) input.unlockPointer()
      else if (game?.mode === 'playing' && !state.computerOpen) input.lockPointer()
      boardWasOpen = state.pumpBoardOpen
    }
    const boardRowsKey = JSON.stringify(state.petrol.options)
    if (state.pumpBoardOpen && boardRowsKey !== lastBoardKey) {
      lastBoardKey = boardRowsKey
      q('#pumpBoardRows').innerHTML = state.petrol.options.map(option => `<button data-act="togglePumpOption" data-option="${option.id}" class="${option.enabled ? 'is-on' : 'is-off'}"><span>${escapeHTML(option.name)}</span><small>₹${option.price}${option.id === 'wash' || option.id === 'air' || option.id === 'oil' || option.id === 'tyre' ? ' · service' : ' / litre'}</small><b>${option.enabled ? 'ON' : 'OFF'}</b></button>`).join('')
    }
    const deliveryCount = state.deliveries.length
    const deliveryUnits = state.deliveries.reduce((sum, delivery) => sum + delivery.qty, 0)
    const carriedName = state.carrying ? state.stock.find(product => product.id === state.carrying?.id)?.name : undefined
    const fixtureCarry = state.fixtures.find(fixture => fixture.id === state.carryingFixture)?.name
    const carriedDescription = state.carrying?.qty === 0 ? 'Holding an empty carton — return it to the green outside bin.' : carriedName ? `Carrying one ${carriedName} carton · ${state.carrying!.qty} of ${ITEMS_PER_CARTON} items left.` : undefined
    setText('#deliveryStatus', `${state.orders.length ? `${state.orders.reduce((sum, order) => sum + order.cartons, 0)} carton(s) on the way · next van from ${supplierById(state.orders[0].supplier).name} in ${state.orders[0].eta}s. ` : ''}${deliveryCount} carton${deliveryCount === 1 ? '' : 's'} (${deliveryUnits} items) waiting on the outdoor supplier pallet. ${state.dropped.length ? `${state.dropped.length} dropped carton(s) to recover. ` : ''}${carriedDescription ?? (fixtureCarry ? `Carrying ${fixtureCarry} — position it anywhere with a clear preview.` : 'Collect a carton, open it at a matching display, then recycle the empty box outside.')}`)
    const carryAction = root.querySelector<HTMLButtonElement>('#carryAction')!
    carryAction.classList.toggle('hidden', !state.carrying && !state.carryingFixture)
    carryAction.textContent = state.carrying?.qty === 0 ? 'DROP CARTON' : state.carryingFixture === 'decoration' ? 'DISCARD DECOR' : 'THROW'
    root.querySelector<HTMLButtonElement>('[data-touch="interact"]')!.textContent = state.carryingFixture ? 'PLACE' : state.cartonBinNearby ? 'RECYCLE CARTON' : 'SCAN / USE'
    const fridgeAction = root.querySelector<HTMLButtonElement>('#fridgeAction')!
    fridgeAction.classList.toggle('hidden', !state.fridgeNearby)
    fridgeAction.textContent = state.fridgeOpen ? 'CLOSE FRIDGE' : 'OPEN FRIDGE'
    root.querySelector<HTMLElement>('#rotateAction')!.classList.toggle('hidden', !state.carryingFixture)
    if (state.computerOpen) { const catalogKey = catalogSignature(state); if (catalogKey !== lastCatalogKey) renderCatalog(state) }
    const pricingKey = JSON.stringify(state.stock.filter(product => product.qty > 0).map(product => [product.id, product.price, product.tier]))
    if (state.computerOpen && pricingKey !== lastPricingKey) {
      lastPricingKey = pricingKey
      const pricingRows = q<HTMLElement>('#pricingRows'), focusedPriceId = (document.activeElement as HTMLElement|null)?.dataset.priceId
      if (focusedPriceId) { for (const input of pricingRows.querySelectorAll<HTMLInputElement>('[data-price-id]')) { const product=state.stock.find(item=>item.id===input.dataset.priceId); if(!product)continue; const value=pricingTiers.indexOf(product.tier??'maintain'),row=input.closest('.pricing-row'); input.value=String(value); row?.querySelector<HTMLElement>('.tier-label') && (row.querySelector<HTMLElement>('.tier-label')!.textContent=pricingLabels[value]); const price=row?.querySelector('span b')?.nextElementSibling; if(price)price.textContent=`₹${product.price} retail · ${pricingLabels[value]}` } } else pricingRows.innerHTML = state.stock.filter(product => product.qty > 0).map(product => { const tier = product.tier ?? 'maintain'; const value = pricingTiers.indexOf(tier); return `<label class="pricing-row"><span><b>${escapeHTML(product.name)}</b><small>₹${product.price} retail · ${pricingLabels[value]}</small></span><span class="price-slider"><input type="range" min="0" max="3" step="1" value="${value}" data-price-id="${escapeHTML(product.id)}" aria-label="Price tier for ${escapeHTML(product.name)}"><small>Loss · Maintain · Profit · Very High</small></span><small class="tier-label">${pricingLabels[value]}</small></label>` }).join('') || '<p class="catalog-empty">Restock products before setting retail prices.</p>'
    }
    const decorKey = JSON.stringify([state.cash, !!state.carrying, !!state.carryingFixture, state.decorations.map(d => d.placed)])
    if (state.computerOpen && decorKey !== lastDecorKey) {
      lastDecorKey = decorKey
          q('#decorationRows').innerHTML = state.decorations.map(item => { const disabled = !!state.carrying || !!state.carryingFixture || state.cash < item.cost; const icons:Record<string,string> = {'potted-palm':'🌴','hanging-ferns':'🪴','flower-vase':'🌷','welcome-rug':'🧶','checkout-runner-rug':'🧵','floor-lamp':'💡','pendant-light':'✨','fairy-lights':'🎇','wall-clock':'🕰️','framed-art':'🖼️','offer-poster':'🏷️','chalkboard-menu':'🪧','wooden-bench':'🪑','round-plant-stand':'🪴','hanging-bunting':'🎏','window-decals':'🌟','mini-fountain':'⛲','aquarium-table':'🐠','mascot-statue':'🗿','festival-marigold-garland':'🌼','led-cove-strip':'🌈','festival-string-lights':'🎆','warm-fairy-curtain':'✨','paper-lantern-string':'🏮','neon-open-sign':'💗','track-spotlights':'🔦','arc-floor-lamp':'🛋️','glowing-wall-sign':'🪧','cluster-pendant-lamps':'💡','crystal-chandelier':'💎','wall-sconce-light':'🪔','twin-wall-sconce':'💡','triple-wall-sconce':'🔆','wall-floodlight':'🔦','mega-wall-floodlight':'☀️'}; return `<article class="decoration-card"><div class="decoration-art" aria-hidden="true">${icons[item.id] ?? '✦'}</div><div class="decoration-info"><b>${escapeHTML(item.name)}</b><small>Placed in store: ${item.placed}</small><strong>₹${item.cost}</strong></div><button data-act="buyDecoration" data-id="${escapeHTML(item.id)}" ${disabled?'disabled':''}>${state.cash < item.cost ? 'Need more cash' : state.carrying || state.carryingFixture ? 'Hands full' : 'Buy & place'}</button></article>` }).join('')
    }
    const fixtureKey = JSON.stringify([state.cash, !!state.carrying, !!state.carryingFixture, state.fixtures.map(f => [f.id, f.placed])])
    if (state.computerOpen && fixtureKey !== lastFixtureKey) {
      lastFixtureKey = fixtureKey
          q('#fixtureRows').innerHTML = state.fixtures.map(fixture => {
        const busy = !!state.carrying || !!state.carryingFixture
        const disabled = busy || state.cash < fixture.cost
        return `<div class="supplier-row"><span><b>${fixture.name}</b><small>Placed: ${fixture.placed} · position anywhere in the shop</small></span><button data-act="buyFixture" data-id="${fixture.id}" ${disabled ? 'disabled' : ''}>${busy ? 'Hands full' : `Buy · ₹${fixture.cost}`}</button></div>`
          }).join('')
    }
  }

  const [{ Game: GameClass }, { Renderer, suggestQuality }] = await Promise.all([import('./game/game'), import('./engine/renderer')])
  const quality = save.data.qualityChosen ? save.data.quality : suggestQuality()
  if (quality !== save.data.quality) save.update({ quality })
  const renderer = new Renderer(canvas, quality)
  game = new GameClass(renderer, input, audio, update, toast)
  const openTitle = () => { game?.toTitle(); show('.title') }
  const pause = () => { if (game?.mode === 'playing') { game.pause(); show('.pause') } }
  const start = () => {
    audio.unlock()
    audio.startMusic()
    game!.start()
    show('.topbar')
    root.querySelector('.crosshair')!.classList.remove('hidden')
    root.querySelector('.prompt')!.classList.remove('hidden')
    root.querySelector('.controls')!.classList.remove('hidden')
    loop?.resetAccumulator()
    input.lockPointer()
  }

  const pointerCoords = (event: PointerEvent) => { const rect = canvas.getBoundingClientRect(); return { x: ((event.clientX - rect.left) / rect.width) * 2 - 1, y: -(((event.clientY - rect.top) / rect.height) * 2 - 1) } }
  canvas.addEventListener('pointerdown', event => { const point = pointerCoords(event); game?.pointerDown(point.x, point.y) })
  canvas.addEventListener('pointermove', event => { if (event.buttons === 0 && event.pointerType !== 'touch') return; const point = pointerCoords(event); game?.pointerMove(point.x, point.y) })
  canvas.addEventListener('pointerup', event => { const point = pointerCoords(event); game?.pointerUp(point.x, point.y) })
  root.addEventListener('click', event => {
    const tab = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-computer-tab]')
    if (tab) { for (const button of root.querySelectorAll('[data-computer-tab]')) button.classList.toggle('is-active', button === tab); for (const panel of root.querySelectorAll<HTMLElement>('[data-tab-panel]')) panel.classList.toggle('hidden', panel.dataset.tabPanel !== tab.dataset.computerTab); return }
    const filter = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-catalog-filter]')
    if (filter) { catalogCategory = filter.dataset.catalogFilter ?? 'All'; if (snap) renderCatalog(snap); return }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-act]')
    if (!button) return
    audio.unlock()
    switch (button.dataset.act) {
      case 'play': start(); break
      case 'install': void installApp(); break
      case 'pause': pause(); break
      case 'closeDayReport': closeDayReport(); break
      case 'resume': game?.resume(); show('.topbar'); root.querySelector('.prompt')!.classList.remove('hidden'); root.querySelector('.controls')!.classList.remove('hidden'); loop?.resetAccumulator(); break
      case 'camera': game?.setCamera(); break
      case 'shopToggle': game?.toggleShop(); break
      case 'inventory': {
        const fromPause = !!button.closest('.pause')
        if (fromPause) { game?.resume(); show('.topbar'); root.querySelector('.prompt')!.classList.remove('hidden'); root.querySelector('.controls')!.classList.remove('hidden'); loop?.resetAccumulator() }
        if (game?.getStats().computerOpen) game.closeComputer()
        root.querySelector('#panel')!.classList.toggle('hidden')
        break
      }
      case 'close': root.querySelector('#panel')!.classList.add('hidden'); break
      case 'computerClose': game?.closeComputer(); break
      case 'closePumpBoard': game?.closePumpBoard(); break
      case 'orderDelivery': { const card = button.closest<HTMLElement>('.product-card'); const cartons = Number(card?.querySelector<HTMLInputElement>('[data-order-cartons]')?.value); game?.orderDelivery(button.dataset.id ?? '', cartons, { supplier: supplierId, express: expressOrder }); break }
      case 'buyFixture': game?.buyFixture(button.dataset.id ?? ''); break
      case 'buyDecoration': game?.buyDecoration(button.dataset.id ?? ''); break
      case 'hire': game?.hire(); break
      case 'hireCleaner': game?.hireCleaner(); break
      case 'unlockFirstFloor': game?.unlockFirstFloor(); break
      case 'expandParking': game?.expandParking(); break
      case 'toggleCctv': game?.toggleCctv(); break
      case 'hireGuard': game?.hireGuard(); break
      case 'unlockPetrol': game?.unlockPetrol(); break
      case 'orderFuel': game?.orderFuel(Number(button.dataset.litres)); break
      case 'hirePumpStaff': game?.hirePumpStaff(); break
      case 'buyTyres': game?.buyTyres(); break
      case 'togglePumpOption': game?.togglePumpOption(button.dataset.option ?? ''); break
      case 'cashierClose': game?.closeCashierView(); break
      case 'expand': game?.expand(); break
      case 'title': input.unlockPointer(); openTitle(); break
      case 'settings': root.querySelector('.settings')!.classList.remove('hidden'); break
      case 'settingsClose': root.querySelector('.settings')!.classList.add('hidden'); break
      case 'scanItem': game?.registerAction(); break
      case 'takePayment': game?.takeCustomerPayment(); break
      case 'addChange': game?.addChangeDenomination(Number(button.dataset.denomination)); break
      case 'undoChange': game?.undoChangeDenomination(); break
      case 'cardKey': {
        const key = button.dataset.key ?? ''
        const current = snap?.checkout?.cardEntry ?? ''
        const next = key === 'clear' ? '' : key === 'backspace' ? current.slice(0, -1) : `${current}${key}`.replace(/[^0-9]/g, '').slice(0, 7)
        game?.setCardEntry(next)
        break
      }
      case 'submitPayment': {
        if (button.dataset.paymentConfirm === 'change') { game?.submitPayment(undefined); break }
        const entry = snap?.checkout?.cardEntry ?? ''
        const amount = entry ? Number(entry) : null
        if (amount === null || !Number.isFinite(amount)) { toast('Type the bill amount on the card machine, then press OK.'); break }
        game?.submitPayment(amount)
        break
      }
    }
  })
  root.addEventListener('input', event => {
    const element = event.target as HTMLInputElement
    if (element.id === 'paymentAmount') { const cursor = element.selectionStart ?? element.value.length; const before = element.value.slice(0, cursor); element.value = normalizePaymentInput(element.value); const nextCursor = normalizePaymentInput(before).length; element.setSelectionRange(nextCursor, nextCursor); game?.setCardEntry(element.value, false); const display = root.querySelector<HTMLElement>('.pos-terminal b'); if (display) display.textContent = `₹${element.value || '0.00'}`; return }
    if (element.id === 'supplierSelect') { supplierId = element.value as SupplierId; if (snap) renderCatalog(snap); return }
    if (element.id === 'expressOrder') { expressOrder = element.checked; if (snap) renderCatalog(snap); return }
    if (element.id === 'catalogSearch') { catalogQuery = element.value; if (snap) renderCatalog(snap); return }
    if (element.dataset.orderCartons) { const card = element.closest<HTMLElement>('.product-card'); const button = card?.querySelector<HTMLButtonElement>('[data-act="orderDelivery"]'); if (button) { const maximum = Number(button.dataset.max); const value = Number(element.value); const valid = Number.isSafeInteger(value) && value >= 1 && value <= maximum; const cartons = valid ? value : 0; const cost = cartons * Number(button.dataset.cartonCost); const cash = Number(button.dataset.cash); button.textContent = valid ? `Order ${cartons} box${cartons === 1 ? '' : 'es'} · ₹${cost}` : `Enter 1–${maximum} whole boxes`; button.disabled = !valid || button.dataset.fixtureBlocked === 'true'; const feedback = card?.querySelector<HTMLElement>('[data-order-feedback]'); if (feedback) feedback.textContent = !valid ? `Enter a whole-number box count from 1 to ${maximum}.` : cost > cash ? `Total ₹${cost}; ₹${cost - cash} short. No partial order will be placed.` : `Total ₹${cost}; balance after order ₹${cash - cost}.` } return }
    if (element.dataset.priceId) { const tier = pricingTiers[Number(element.value)]; game?.setPriceTier(element.dataset.priceId, tier); const row=element.closest('.pricing-row'); const label=row?.querySelector<HTMLElement>('.tier-label'); if(label)label.textContent=pricingLabels[Number(element.value)]; return }
    if (element.name === 'quality') { const selected = element.value as Quality; save.update({ quality: selected, qualityChosen: true }); renderer.applyQuality(selected); return }
    if (element.type === 'range') {
      const patch = { [element.name]: Number(element.value) } as Partial<SaveData>
      save.update(patch)
      input.sensitivity = save.data.sensitivity
      root.querySelector<HTMLOutputElement>('#sensitivityValue')!.textContent = `${save.data.sensitivity.toFixed(1)}×`
      audio.setVolumes(save.data.musicVolume, save.data.sfxVolume, save.data.muted)
    }
  })
  root.querySelector<HTMLSelectElement>('[name="quality"]')!.value = quality
  for (const name of ['musicVolume', 'sfxVolume', 'sensitivity']) {
    const element = root.querySelector<HTMLInputElement>(`[name="${name}"]`)!
    element.value = String(save.data[name as keyof SaveData])
  }
  root.querySelector<HTMLOutputElement>('#sensitivityValue')!.textContent = `${save.data.sensitivity.toFixed(1)}×`
  window.addEventListener('keydown', event => {
    if (event.code === 'Escape') {
      if (game?.mode === 'playing') pause()
      else if (game?.mode === 'paused') { if (!root.querySelector('.day-report')!.classList.contains('hidden')) closeDayReport(); else { game.resume(); show('.topbar') } }
    }
  })
  loop = new GameLoop({ beforeFrame: dt => input.update(dt), step: dt => game?.step(dt), render: (alpha, dt) => game?.render(alpha, dt) })
  loop.start()
  window.setInterval(() => { renderCashEvent(); renderLaunchEvent(); renderParkingEvent() }, 500)
  new TouchControls(root, input, () => game?.mode === 'playing')
  window.setTimeout(() => { root.querySelector('.boot')?.classList.add('hidden'); show('.title') }, 600)
  ;(window as any).__game = { game, input, save, renderer, loop, get snapshot() { return snap } }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(error => console.warn('Offline app support could not be started:', error))
  })
}

boot().catch(error => {
  console.error(error)
  const root = document.getElementById('ui')
  if (root) root.innerHTML = `<p class="fatal">Failed to start the store: ${String(error?.message ?? error)}</p>`
})
