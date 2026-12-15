// app/assets/javascript/is-sticky.js

// Based on https://github.com/nhsuk/manage-vaccinations-in-schools-prototype/blob/main/app/assets/javascripts/custom-elements/is-sticky.js
//
// Custom element that tracks whether a position: sticky element (top or bottom)
// is currently stuck via data-stuck="true|false", drops it back into flow via
// data-in-flow="true" when it would cover more than half the viewport height,
// and optionally publishes its active height to the CSS custom property named
// in data-height-var.

const IsStickyComponent = class extends HTMLElement {
  constructor() {
    super()
    this.rafId = null
    this.resizeObserver = null

    this.scheduleUpdate = this.scheduleUpdate.bind(this)
    this.updateStickyState = this.updateStickyState.bind(this)
  }

  connectedCallback() {
    window.addEventListener('scroll', this.scheduleUpdate, { passive: true })
    window.addEventListener('resize', this.scheduleUpdate)

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.scheduleUpdate)
      this.resizeObserver.observe(this)
      if (this.parentElement) {
        this.resizeObserver.observe(this.parentElement)
      }
    }

    this.updateStickyState()
  }

  disconnectedCallback() {
    window.removeEventListener('scroll', this.scheduleUpdate)
    window.removeEventListener('resize', this.scheduleUpdate)

    if (this.resizeObserver) {
      this.resizeObserver.disconnect()
      this.resizeObserver = null
    }

    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId)
      this.rafId = null
    }

    const heightVar = this.dataset.heightVar
    if (heightVar) {
      document.documentElement.style.removeProperty(heightVar)
    }
  }

  scheduleUpdate() {
    if (this.rafId) return
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null
      this.updateStickyState()
    })
  }

  updateStickyState() {
    const rect = this.getBoundingClientRect()
    this.dataset.inFlow = String(rect.height > window.innerHeight / 2)

    const computedStyle = window.getComputedStyle(this)
    const isStickyPosition = computedStyle.position === 'sticky'

    const heightVar = this.dataset.heightVar
    if (heightVar) {
      const height = isStickyPosition ? `${Math.ceil(rect.height)}px` : '0px'
      document.documentElement.style.setProperty(heightVar, height)
    }

    if (!isStickyPosition) {
      this.dataset.stuck = 'false'
      return
    }

    const isBottomSticky =
      computedStyle.bottom !== 'auto' && computedStyle.top === 'auto'

    if (isBottomSticky) {
      const stickyBottom = parseFloat(computedStyle.bottom) || 0
      const threshold = window.innerHeight - stickyBottom
      const naturalBottom = this.nextElementSibling
        ? this.nextElementSibling.getBoundingClientRect().top
        : this.parentElement.getBoundingClientRect().bottom
      // Stuck while pinned to the bottom edge and before reaching its natural end
      const isStuck = rect.bottom >= threshold - 1 && naturalBottom > threshold
      this.dataset.stuck = String(isStuck)
      return
    }

    const stickyTop = parseFloat(computedStyle.top) || 0
    // Allow 1px tolerance for subpixel rounding on zoomed or HiDPI displays
    const isStuck = window.scrollY > 0 && rect.top <= stickyTop + 1
    this.dataset.stuck = String(isStuck)
  }
}

customElements.define('is-sticky', IsStickyComponent)
