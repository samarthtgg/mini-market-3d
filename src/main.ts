import './styles/main.css'
import { Audio } from './engine/audio'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { SaveStore, type SaveData, type Quality } from './engine/save'
import type { Game, Snapshot } from './game/game'
import { TouchControls } from './ui/touch'

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const root = document.querySelector<HTMLElement>('#ui')!
  const save = new SaveStore()
  const input = new Input(canvas)
  input.sensitivity = save.data.sensitivity
  const audio = new Audio()
  document.documentElement.lang = 'en'
  document.title = 'Market Day: Supermarket 3D'

  root.innerHTML = `<section class="boot"><div class="brand-mark">M</div><strong>MARKET DAY</strong><i></i><small>Opening the store…</small></section>
  <section class="title hidden"><div class="brand-mark">M</div><p class="eyebrow">YOUR STORE. YOUR STORY.</p><h1>MARKET DAY</h1><p>Supermarket 3D</p><div class="title-card"><b>Namaste! Your neighbourhood market is ready.</b><span>Start with one shelf • earn from shoppers • buy and place your own aisles</span><button data-act="play">OPEN THE STORE</button><button data-act="install" id="installApp" class="install-app hidden">INSTALL AS AN APP</button><small>Android: install from Chrome’s menu or use the install button when it appears.</small><small>WASD move · Mouse look · E use/place · G throw · R rotate · C camera · O shop · V fridge</small></div></section>
  <header class="topbar hidden"><div class="brand-small"><b>M</b> MARKET DAY</div><div class="stats" aria-label="Store stats"><span class="stat-card stat-cash"><small>CASH</small><b><i>₹</i><strong id="cash">250</strong></b></span><span class="stat-card"><small>SALES</small><b><i>₹</i><strong id="revenue">0</strong></b></span><span class="stat-card"><small>GUESTS</small><b><strong id="served">0</strong></b></span><span class="stat-card"><small>REPUTATION</small><b><strong id="reputation">100</strong></b></span><span class="stat-card"><small>STORE LVL</small><b><strong id="level">1</strong></b></span></div><button data-act="inventory" class="inv-btn">STORE <small>☰</small></button><button data-act="shopToggle" class="shop-toggle" aria-label="Open shop" title="Open shop">OPEN</button><button data-act="camera">CAMERA</button><button data-act="pause">Ⅱ</button></header>
  <div class="crosshair hidden">＋</div><div class="prompt hidden" id="prompt">Visit a checkout to serve your guests</div><div class="order hidden" id="order"></div><div class="toast" id="toast"></div><section class="billing-panel hidden" id="billingPanel" aria-live="polite"><div class="billing-head"><span class="eyebrow">SMART REGISTER · ACTIVE CUSTOMER</span><b id="billingStatus">Waiting for customer</b></div><div class="customer-choice"><span class="choice-avatar">●</span><span><small>CUSTOMER PAYMENT CHOICE</small><strong id="customerChoice">Waiting for the last scan…</strong></span><i>self-selected</i></div><div class="scan-deck"><div class="scan-deck-top"><span>SCAN LANE <b>● READY</b></span><strong id="scanProgress">0 / 0</strong></div><div class="scan-track"><i></i><span class="scan-beam"></span><span class="scan-dot"></span></div><div class="scan-feedback" id="scanFeedback">PLACE ITEM OVER THE RED LASER</div></div><div class="register-screen"><div class="register-screen-label">REGISTER DISPLAY · LIVE TOTAL</div><strong id="registerTotal">₹0.00</strong><span id="registerPaid">CUSTOMER GIVING ₹0.00 · CHANGE DUE ₹0.00</span></div><div id="billingLines"></div><div class="billing-totals"><span>Subtotal <b id="billingSubtotal"></b></span><span>Tax 5% <b id="billingTax"></b></span><span>Discount <b id="billingDiscount"></b></span><strong>TOTAL <b id="billingTotal"></b></strong></div><div class="billing-methods"><button data-pay="cash">CUSTOMER CHOSE CASH</button><button data-pay="card">CUSTOMER CHOSE CARD</button></div><div class="cash-numpad"><button data-pay="cashAdd" data-amount="0.05">5p</button><button data-pay="cashAdd" data-amount="0.10">10p</button><button data-pay="cashAdd" data-amount="0.20">20p</button><button data-pay="cashAdd" data-amount="0.50">50p</button><button data-pay="cashAdd" data-amount="1">₹1</button><button data-pay="cashAdd" data-amount="2">₹2</button><button data-pay="cashAdd" data-amount="5">₹5</button><button data-pay="cashAdd" data-amount="10">₹10</button><button data-pay="cashAdd" data-amount="20">₹20</button><button data-pay="cashAdd" data-amount="50">₹50</button><button data-pay="cashAdd" data-amount="100">₹100</button><button data-pay="cashAdd" data-amount="500">₹500</button></div><div class="card-terminal"><div class="card-terminal-head"><span>CARD TERMINAL · TYPE AMOUNT</span><strong id="cardAmountDisplay">₹0.00</strong></div><div class="card-keypad"><button data-card="1">1</button><button data-card="2">2</button><button data-card="3">3</button><button data-card="4">4</button><button data-card="5">5</button><button data-card="6">6</button><button data-card="7">7</button><button data-card="8">8</button><button data-card="9">9</button><button data-card="dot">.</button><button data-card="0">0</button><button data-card="delete">⌫</button><button class="card-clear" data-card="clear">CLEAR</button></div></div><div class="billing-actions"><button class="scan-register" data-pay="scan">AUTO-SLIDE + SCAN NEXT ITEM</button><button data-pay="confirmChange">CONFIRM EXACT CHANGE</button><button data-pay="approve">APPROVE CARD AMOUNT</button><button data-pay="decline">DECLINE</button><button data-pay="cancel">CANCEL</button></div><small id="billingMessage"></small></section>
  <div class="controls hidden"><div class="stick"><i></i></div><div class="touch-actions"><button data-touch="interact">SCAN / USE</button><button data-touch="fridge" id="fridgeAction" class="hidden">OPEN FRIDGE</button><button data-touch="throw" id="carryAction" class="hidden">THROW</button><button data-touch="rotate" id="rotateAction" class="hidden">ROTATE</button><button data-act="camera" class="camera-touch" aria-label="Switch camera view">FIRST PERSON</button></div></div>
  <aside class="panel hidden" id="panel"><button class="close" data-act="close">×</button><p class="eyebrow">BACK OFFICE</p><h2>Store management</h2><div class="panel-grid"><div class="inventory"><h3>Inventory</h3><div id="inventoryRows"></div></div><div class="manage"><h3>Grow your market</h3><p>Start with one small shelf and a little stock. Scan baskets to earn cash, then buy fixtures and position your own layout.</p><div class="cashier-shift" id="cashierShift" aria-live="polite">No cashier rented · ₹600 for one hour</div><button data-act="hire" id="cashierRent"><span>Rent cashier · 1 hour</span><b>₹600</b></button><button data-act="expand">Expand store <b id="expandCost">₹1,200</b></button><h3>Today</h3><p>Team: <b id="staff">0</b> · Store level: <b id="storeLevel">1</b></p></div></div></aside>
  <aside class="computer-panel hidden" id="computerPanel"><button class="close" data-act="computerClose">×</button><p class="eyebrow">SUPPLIER TERMINAL</p><h2>Supplier market</h2><p>Browse neighbourhood staples, snacks, fresh produce and home essentials. Order stock here, then collect it at the delivery point.</p><div class="delivery-status" id="deliveryStatus"></div><div class="shortage-alert hidden" id="shortageAlert" role="status"></div><nav class="computer-tabs" aria-label="Supplier sections"><button data-computer-tab="products" class="is-active">Products</button><button data-computer-tab="fixtures">Fixtures</button><button data-computer-tab="pricing">Pricing</button></nav><section data-tab-panel="products"><h3 class="catalog-title">Products <small id="catalogCount">56 SKUs</small></h3><label class="catalog-search"><span>Find a product</span><input id="catalogSearch" type="search" placeholder="Rice, apples, milk…" autocomplete="off"></label><div class="catalog-filters" id="catalogFilters" aria-label="Filter products"></div><div class="catalog-grid" id="supplierRows"></div></section><section data-tab-panel="fixtures" class="hidden"><h3>Fixtures &amp; delivery</h3><div class="supplier-list" id="fixtureRows"></div></section><section data-tab-panel="pricing" class="hidden"><h3>Set product prices</h3><p>Loss · Maintain · Profit · Very High</p><div class="pricing-list" id="pricingRows"></div></section></aside>
  <section class="pause hidden"><h2>Store paused</h2><button data-act="resume">Continue trading</button><button data-act="settings">Settings &amp; graphics</button><button data-act="inventory">Manage store</button><button data-act="title">Close for today</button></section>
  <section class="settings hidden"><button data-act="settingsClose">×</button><h2>Settings</h2><div class="day-ledger"><b id="dayCounter">DAY 1</b><span id="electricityStatus">Electricity ₹10 / day</span><span id="cleanlinessStatus">Waste: 0 · Store clean</span></div><label>Music <input name="musicVolume" type="range" min="0" max="1" step=".05"></label><label>Sound effects <input name="sfxVolume" type="range" min="0" max="1" step=".05"></label><label>Camera-look sensitivity <output id="sensitivityValue">1.0×</output><input name="sensitivity" type="range" min=".2" max="3" step=".1" aria-label="Camera-look sensitivity"></label><label>Graphics quality <select name="quality"><option value="low">Battery saver</option><option value="medium">Balanced</option><option value="high">Ultra</option></select></label><button data-act="settingsClose">Done</button></section>`

  const show = (selector: string) => {
    for (const element of root.querySelectorAll<HTMLElement>('.title,.topbar,.crosshair,.prompt,.order,.controls,.panel,.computer-panel,.pause,.settings')) element.classList.add('hidden')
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
  let catalogCategory = 'All'
  let catalogQuery = ''
  let cardInput = ''
  let cardEntryId = ''
  const pricingTiers = ['loss', 'maintain', 'profit', 'very-high'] as const
  const pricingLabels = ['Loss', 'Maintain', 'Profit', 'Very High']

  const renderCatalog = (state: Snapshot) => {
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
      const pending = state.deliveries.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0) + state.dropped.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0)
      const carried = state.carrying?.id === product.id ? state.carrying.qty : 0
      const amount = Math.min(6, Math.max(0, product.max - product.qty - pending - carried), Math.floor(state.cash / product.cost))
      const requiredFixture = product.category === 'Chilled' ? 'fridge' : product.category === 'Produce' ? 'produce' : null
      const missingFixture = requiredFixture && !(state.fixtures.find(fixture => fixture.id === requiredFixture)?.placed)
      const disabled = amount === 0 || !!missingFixture
      const action = missingFixture ? `Needs ${requiredFixture === 'fridge' ? 'a fridge' : 'a produce stand'}` : amount ? `Order ${amount} · ₹${amount * product.cost}` : 'Stock full / low cash'
      const shape = product.form ?? 'box'
      const initials = product.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
      return `<article class="product-card"><div class="product-card-top"><span class="product-art" data-form="${escapeHTML(shape)}" style="--product-color:${escapeHTML(product.color)}"><b>${escapeHTML(initials)}</b></span><span class="stock-pill">${product.qty} / ${product.max} on shelf</span></div><h4>${escapeHTML(product.name)}</h4><p class="product-meta">${escapeHTML(product.category)} · ${escapeHTML(product.unit ?? 'standard pack')}</p><div class="product-prices"><span>Supplier<strong>₹${product.cost}</strong></span><span>Retail<strong>₹${product.price}</strong></span></div><button class="order-button" data-act="orderDelivery" data-id="${escapeHTML(product.id)}" ${disabled ? 'disabled' : ''}>${action}</button><small class="incoming-note">${pending + carried ? `${pending + carried} incoming / carried` : missingFixture ? 'Requires matching display fixture' : 'Ready for next delivery'}</small></article>`
    }).join('')
  }

  const update = (state: Snapshot) => {
    snap = state
    const shortage = root.querySelector<HTMLElement>('#shortageAlert')!
    shortage.classList.toggle('hidden', !state.shortage)
    shortage.textContent = state.shortage ? `there is shortage of ${state.shortage.name} product` : ''
    root.querySelector('#cash')!.textContent = state.cash.toLocaleString('en-IN')
    root.querySelector<HTMLElement>('#dayCounter')!.textContent = `DAY ${state.day}`
    root.querySelector<HTMLElement>('#electricityStatus')!.textContent = state.electricityDebt ? `Electricity ₹10/day · ₹${state.electricityDebt} outstanding` : 'Electricity ₹10/day · paid'
    root.querySelector<HTMLElement>('#cleanlinessStatus')!.textContent = state.waste ? `Waste: ${state.waste} · Customers may decrease` : 'Waste: 0 · Store clean'
    root.querySelector('#revenue')!.textContent = state.revenue.toLocaleString('en-IN')
    root.querySelector('#served')!.textContent = String(state.served)
    root.querySelector('#reputation')!.textContent = String(state.reputation)
    root.querySelector('#level')!.textContent = String(state.level)
    for (const cameraButton of root.querySelectorAll<HTMLButtonElement>('[data-act="camera"]')) cameraButton.textContent = state.camera === 'third' ? 'FIRST PERSON' : 'THIRD PERSON'
    const shopToggle = root.querySelector<HTMLButtonElement>('[data-act="shopToggle"]')!
    shopToggle.textContent = state.shopOpen ? 'CLOSE' : 'OPEN'
    shopToggle.setAttribute('aria-label', state.shopOpen ? 'Close shop' : 'Open shop')
    shopToggle.title = state.shopOpen ? 'Close shop' : 'Open shop'
    shopToggle.classList.toggle('shop-open', state.shopOpen)
    root.querySelector('#staff')!.textContent = String(state.staff)
    root.querySelector('#storeLevel')!.textContent = String(state.level)
    const cashierShift = root.querySelector<HTMLElement>('#cashierShift')!
    const cashierRent = root.querySelector<HTMLButtonElement>('#cashierRent')!
    const cashierActive = state.cashierSeconds > 0
    cashierShift.textContent = cashierActive ? `CASHIER ON SHIFT · ${formatLease(state.cashierSeconds)} remaining · serving the checkout` : 'No cashier rented · ₹600 buys one hour'
    cashierShift.classList.toggle('is-active', cashierActive)
    cashierRent.disabled = cashierActive || state.cash < 600
    cashierRent.querySelector('span')!.textContent = cashierActive ? 'Cashier currently on shift' : 'Rent cashier · 1 hour'
    cashierRent.querySelector('b')!.textContent = cashierActive ? 'ACTIVE' : '₹600'
    root.querySelector('#expandCost')!.textContent = state.level >= 3 ? 'MAX' : `₹${state.level === 1 ? 1200 : 2400}`
    root.querySelector<HTMLElement>('#prompt')!.textContent = state.prompt || 'Go to a checkout and press E to scan a basket'
    root.querySelector<HTMLElement>('#order')!.textContent = state.checkout ? `CHECKOUT · ${(state.checkout.method ?? 'SELECT PAYMENT').toUpperCase()} · ₹${state.checkout.total.toFixed(2)}${state.checkout.stage === 'change' ? ` · CHANGE ₹${state.checkout.changeDue.toFixed(2)}` : state.checkout.stage === 'completed' ? ' · PAID' : ''}` : state.order ? `CUSTOMER BASKET · ${state.order}` : ''
    const billing = root.querySelector<HTMLElement>('#billingPanel')!
    billing.classList.toggle('hidden', !state.checkout)
    if (state.checkout) {
      const checkout = state.checkout
      billing.classList.toggle('is-card', checkout.method === 'card')
      billing.classList.toggle('is-cash', checkout.method === 'cash')
      if (cardEntryId !== checkout.id) { cardEntryId = checkout.id; cardInput = '' }
      root.querySelector('#billingStatus')!.textContent = `${checkout.stage.replaceAll('-', ' ').toUpperCase()} · ${checkout.method?.toUpperCase() ?? 'CUSTOMER DECIDING'}`
      root.querySelector('#customerChoice')!.textContent = checkout.method ? `CUSTOMER HANDED OVER ${checkout.method.toUpperCase()}` : 'Waiting for the last scan…'
      root.querySelector('#scanProgress')!.textContent = `${checkout.scanned} / ${checkout.lines.reduce((sum, line) => sum + line.qty, 0)}`
      root.querySelector('#scanFeedback')!.textContent = checkout.scanned ? (checkout.stage === 'scanning' ? 'BEEP · GREEN FLASH · ITEM BAGGED' : checkout.stage === 'processing' ? `${checkout.method?.toUpperCase()} READY · COMPLETE PAYMENT` : checkout.message.toUpperCase()) : 'PLACE ITEM OVER THE RED LASER'
      for (const methodButton of billing.querySelectorAll<HTMLButtonElement>('.billing-methods button')) methodButton.disabled = !!checkout.method
      billing.querySelector<HTMLElement>('.cash-numpad')!.classList.toggle('is-active', checkout.method === 'cash' && (checkout.stage === 'processing' || checkout.stage === 'change'))
      for (const cashButton of billing.querySelectorAll<HTMLButtonElement>('.cash-numpad button')) cashButton.dataset.pay = checkout.stage === 'change' ? 'changeAdd' : 'cashAdd'
      billing.querySelector<HTMLButtonElement>('[data-pay="approve"]')!.classList.toggle('is-active', checkout.method === 'card')
      root.querySelector('#billingLines')!.innerHTML = checkout.lines.map(line => `<div class=\"billing-line\"><span class=\"billing-thumb\" style=\"--product-color:${escapeHTML(line.color)}\"></span><span><b>${escapeHTML(line.name)}</b><small>${line.qty} × ₹${line.unitPrice.toFixed(2)}</small></span><strong>₹${line.subtotal.toFixed(2)}</strong></div>`).join('')
      root.querySelector('#billingSubtotal')!.textContent = `₹${checkout.subtotal.toFixed(2)}`
      root.querySelector('#billingTax')!.textContent = `₹${checkout.tax.toFixed(2)}`
      root.querySelector('#billingDiscount')!.textContent = `₹${checkout.discount.toFixed(2)}`
      root.querySelector('#billingTotal')!.textContent = `₹${checkout.total.toFixed(2)}`
      root.querySelector('#registerTotal')!.textContent = `₹${checkout.scannedSubtotal.toFixed(2)}`
      const giving = checkout.method === 'card' ? checkout.cardEntered : checkout.cashReceived
      const changeLabel = checkout.stage === 'change' || checkout.stage === 'completed' ? `CHANGE DUE ₹${checkout.changeDue.toFixed(2)}` : `MORE NEEDED ₹${checkout.changeDue.toFixed(2)}`
      root.querySelector('#registerPaid')!.textContent = `CUSTOMER GIVING ₹${giving.toFixed(2)} · ${changeLabel} · RETURNED ₹${checkout.changeReturned.toFixed(2)}`
      root.querySelector('#cardAmountDisplay')!.textContent = `₹${cardInput || '0.00'}`
      root.querySelector('#billingMessage')!.textContent = `${checkout.customerMood === 'angry' ? '😠 ' : checkout.customerMood === 'happy' ? '🙂 ' : ''}${checkout.message}${checkout.wrongChange ? ' Reputation -3' : ''}`
    }
    root.querySelector('#inventoryRows')!.innerHTML = state.stock.map(product => {
      const pending = state.deliveries.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0) + state.dropped.filter(delivery => delivery.id === product.id).reduce((sum, delivery) => sum + delivery.qty, 0)
      const carried = state.carrying?.id === product.id ? state.carrying.qty : 0
      return `<div class="stock-row"><span><b>${product.name}</b><small>${product.category} · ₹${product.price} retail</small><small>On shelf: ${product.qty}/${product.max} · Incoming: ${pending + carried}</small></span></div>`
    }).join('')

    const computerPanel = root.querySelector<HTMLElement>('#computerPanel')!
    computerPanel.classList.toggle('hidden', !state.computerOpen)
    if (state.computerOpen) root.querySelector<HTMLElement>('#panel')!.classList.add('hidden')
    if (state.computerOpen !== computerWasOpen) {
      if (state.computerOpen) input.unlockPointer()
      else input.lockPointer()
      computerWasOpen = state.computerOpen
    }
    const deliveryCount = state.deliveries.length
    const carriedName = state.carrying ? state.stock.find(product => product.id === state.carrying?.id)?.name : undefined
    const fixtureCarry = state.fixtures.find(fixture => fixture.id === state.carryingFixture)?.name
    root.querySelector('#deliveryStatus')!.textContent = `${deliveryCount} parcel${deliveryCount === 1 ? '' : 's'} waiting at the delivery point. ${state.dropped.length ? `${state.dropped.reduce((sum, item) => sum + item.qty, 0)} dropped item(s) to recover. ` : ''}${carriedName ? `Carrying ${carriedName} ×${state.carrying!.qty}.` : fixtureCarry ? `Carrying ${fixtureCarry} — position it anywhere with a clear preview.` : 'Your hands are free.'}`
    const carryAction = root.querySelector<HTMLButtonElement>('#carryAction')!
    carryAction.classList.toggle('hidden', !state.carrying && !state.carryingFixture)
    carryAction.textContent = 'THROW'
    root.querySelector<HTMLButtonElement>('[data-touch="interact"]')!.textContent = state.carryingFixture ? 'PLACE' : 'SCAN / USE'
    const fridgeAction = root.querySelector<HTMLButtonElement>('#fridgeAction')!
    fridgeAction.classList.toggle('hidden', !state.fridgeNearby)
    fridgeAction.textContent = state.fridgeOpen ? 'CLOSE FRIDGE' : 'OPEN FRIDGE'
    root.querySelector<HTMLElement>('#rotateAction')!.classList.toggle('hidden', !state.carryingFixture)
    renderCatalog(state)
    const pricingRows = root.querySelector<HTMLElement>('#pricingRows')!, focusedPriceId = (document.activeElement as HTMLElement|null)?.dataset.priceId
    if (focusedPriceId) { for (const input of pricingRows.querySelectorAll<HTMLInputElement>('[data-price-id]')) { const product=state.stock.find(item=>item.id===input.dataset.priceId); if(!product)continue; const value=pricingTiers.indexOf(product.tier??'maintain'),row=input.closest('.pricing-row'); input.value=String(value); row?.querySelector<HTMLElement>('.tier-label') && (row.querySelector<HTMLElement>('.tier-label')!.textContent=pricingLabels[value]); const price=row?.querySelector('span b')?.nextElementSibling; if(price)price.textContent=`₹${product.price} retail · ${pricingLabels[value]}` } } else pricingRows.innerHTML = state.stock.filter(product => product.qty > 0).map(product => { const tier = product.tier ?? 'maintain'; const value = pricingTiers.indexOf(tier); return `<label class="pricing-row"><span><b>${escapeHTML(product.name)}</b><small>₹${product.price} retail · ${pricingLabels[value]}</small></span><span class="price-slider"><input type="range" min="0" max="3" step="1" value="${value}" data-price-id="${escapeHTML(product.id)}" aria-label="Price tier for ${escapeHTML(product.name)}"><small>Loss · Maintain · Profit · Very High</small></span><small class="tier-label">${pricingLabels[value]}</small></label>` }).join('') || '<p class="catalog-empty">Restock products before setting retail prices.</p>'
    root.querySelector('#fixtureRows')!.innerHTML = state.fixtures.map(fixture => {
      const busy = !!state.carrying || !!state.carryingFixture
      const disabled = busy || state.cash < fixture.cost
      return `<div class="supplier-row"><span><b>${fixture.name}</b><small>Placed: ${fixture.placed} · position anywhere in the shop</small></span><button data-act="buyFixture" data-id="${fixture.id}" ${disabled ? 'disabled' : ''}>${busy ? 'Hands full' : `Buy · ₹${fixture.cost}`}</button></div>`
    }).join('')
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

  root.addEventListener('click', event => {
    const tab = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-computer-tab]')
    if (tab) { for (const button of root.querySelectorAll('[data-computer-tab]')) button.classList.toggle('is-active', button === tab); for (const panel of root.querySelectorAll<HTMLElement>('[data-tab-panel]')) panel.classList.toggle('hidden', panel.dataset.tabPanel !== tab.dataset.computerTab); return }
    const filter = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-catalog-filter]')
    if (filter) { catalogCategory = filter.dataset.catalogFilter ?? 'All'; if (snap) renderCatalog(snap); return }
    const payButton = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-pay]')
    if (payButton) {
      audio.unlock()
      const action = payButton.dataset.pay
      if (action === 'cash' || action === 'card' || action === 'contactless' || action === 'mobile') game?.choosePayment(action)
      else if (action === 'scan') game?.scanActiveCustomer()
      else if (action === 'cashAdd') game?.addCashTender(Number(payButton.dataset.amount))
      else if (action === 'changeAdd') game?.addChangeTender(Number(payButton.dataset.amount))
      else if (action === 'confirmChange') game?.confirmReturnedChange()
      else if (action === 'tender') game?.acceptCash(Number(root.querySelector<HTMLInputElement>('#cashTender')!.value))
      else if (action === 'change') game?.returnChange()
      else if (action === 'approve') game?.approvePayment(Number(cardInput || 0))
      else if (action === 'decline') game?.declinePayment()
      else if (action === 'cancel') game?.cancelPayment()
      return
    }
    const cardButton = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-card]')
    if (cardButton) {
      const key = cardButton.dataset.card
      if (key === 'clear') cardInput = ''
      else if (key === 'delete') cardInput = cardInput.slice(0, -1)
      else if (key === 'dot' && !cardInput.includes('.')) cardInput = cardInput ? `${cardInput}.` : '0.'
      else if (key && /^\d$/.test(key) && cardInput.replace('.', '').length < 9) cardInput += key
      root.querySelector('#cardAmountDisplay')!.textContent = `₹${cardInput || '0.00'}`
      return
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-act]')
    if (!button) return
    audio.unlock()
    switch (button.dataset.act) {
      case 'play': start(); break
      case 'install': void installApp(); break
      case 'pause': pause(); break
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
      case 'orderDelivery': game?.orderDelivery(button.dataset.id ?? ''); break
      case 'buyFixture': game?.buyFixture(button.dataset.id ?? ''); break
      case 'hire': game?.hire(); break
      case 'expand': game?.expand(); break
      case 'title': input.unlockPointer(); openTitle(); break
      case 'settings': root.querySelector('.settings')!.classList.remove('hidden'); break
      case 'settingsClose': root.querySelector('.settings')!.classList.add('hidden'); break
    }
  })
  root.addEventListener('input', event => {
    const element = event.target as HTMLInputElement
    if (element.id === 'catalogSearch') { catalogQuery = element.value; if (snap) renderCatalog(snap); return }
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
      else if (game?.mode === 'paused') { game.resume(); show('.topbar') }
    }
  })
  loop = new GameLoop({ beforeFrame: dt => input.update(dt), step: dt => game?.step(dt), render: (alpha, dt) => game?.render(alpha, dt) })
  loop.start()
  new TouchControls(root, input, () => game?.mode === 'playing')
  window.setTimeout(() => { root.querySelector('.boot')?.classList.add('hidden'); show('.title') }, 600)
  ;(window as any).__game = { game, input, save, get snapshot() { return snap } }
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
