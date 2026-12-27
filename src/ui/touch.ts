import type { Input } from '../engine/input'

/**
 * On-screen touch controls: a floating stick on the left half, drag-to-look on the right half,
 * and interaction buttons. Enabled automatically on the first touch.
 */
export class TouchControls {
  private stickId: number | null = null
  private lookId: number | null = null
  private origin = { x: 0, y: 0 }
  private last = { x: 0, y: 0 }
  private radius = 1
  private readonly stick: HTMLElement
  private readonly knob: HTMLElement

  constructor(root: HTMLElement, private readonly input: Input, private readonly active: () => boolean) {
    const layer = root.querySelector<HTMLElement>('.controls')!
    this.stick = layer.querySelector('.stick')!
    this.knob = this.stick.querySelector('i')!

    const enable = () => document.body.classList.add('has-touch')
    if (matchMedia('(pointer: coarse)').matches) enable()
    window.addEventListener('touchstart', enable, { once: true, passive: true })
    // Any touch switches hints/prompts to touch, even taps on menu buttons.
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') this.input.method = 'touch'
    }, { capture: true })

    const canvas = document.querySelector<HTMLCanvasElement>('#game')!
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !this.active()) return
      if (e.clientX < window.innerWidth * 0.45 && this.stickId === null) {
        e.preventDefault()
        this.stickId = e.pointerId
        this.origin = { x: e.clientX, y: e.clientY }
        const pad = this.stick.getBoundingClientRect()
        const knob = this.knob.getBoundingClientRect()
        this.radius = Math.max(16, Math.min(pad.width, pad.height) / 2 - Math.max(knob.width, knob.height) / 2 - 4)
        this.stick.style.left = `${e.clientX}px`
        this.stick.style.top = `${e.clientY}px`
        this.stick.classList.add('is-active')
      } else if (this.lookId === null) {
        e.preventDefault()
        this.lookId = e.pointerId
        this.last = { x: e.clientX, y: e.clientY }
      }
      canvas.setPointerCapture?.(e.pointerId)
    })
    window.addEventListener('pointermove', e => {
      if (e.pointerId === this.stickId) {
        let dx = e.clientX - this.origin.x
        let dy = e.clientY - this.origin.y
        const len = Math.hypot(dx, dy)
        if (len > this.radius) {
          dx = (dx / len) * this.radius
          dy = (dy / len) * this.radius
        }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`
        const deadzone = 5
        this.input.setTouchMove(len <= deadzone ? 0 : dx / this.radius, len <= deadzone ? 0 : -dy / this.radius)
      } else if (e.pointerId === this.lookId) {
        this.input.addTouchLook(e.clientX - this.last.x, e.clientY - this.last.y)
        this.last = { x: e.clientX, y: e.clientY }
      }
    })
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) {
        this.stickId = null
        this.knob.style.transform = ''
        this.stick.classList.remove('is-active')
        this.stick.style.left = ''
        this.stick.style.top = ''
        this.input.setTouchMove(0, 0)
      }
      if (e.pointerId === this.lookId) this.lookId = null
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)

    for (const btn of layer.querySelectorAll<HTMLElement>('[data-touch]')) {
      const action = btn.dataset.touch as 'jump' | 'dash' | 'interact' | 'throw' | 'rotate' | 'fridge'
      btn.addEventListener('pointerdown', e => {
        e.preventDefault()
        try { btn.setPointerCapture(e.pointerId) } catch { /* synthetic pointer */ }
        btn.classList.add('is-down')
        this.input.setTouchButton(action, true)
      })
      const up = () => {
        btn.classList.remove('is-down')
        this.input.setTouchButton(action, false)
      }
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
    }

    // Driving pads: steer on the left, accelerate and reverse on the right.
    for (const btn of root.querySelectorAll<HTMLElement>('[data-drive]')) {
      const direction = btn.dataset.drive as 'left' | 'right' | 'gas' | 'reverse'
      const down = (e: PointerEvent) => {
        e.preventDefault()
        try { btn.setPointerCapture?.(e.pointerId) } catch { /* synthetic pointer */ }
        btn.classList.add('is-down')
        this.input.setDriveButton(direction, true)
      }
      const up = () => {
        btn.classList.remove('is-down')
        this.input.setDriveButton(direction, false)
      }
      btn.addEventListener('pointerdown', down)
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
      btn.addEventListener('lostpointercapture', up)
    }
  }
}
