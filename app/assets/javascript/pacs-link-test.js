// app/assets/javascript/pacs-link-test.js
// Enhances the PACS link test page. Each participant has one button per way
// of opening its server-rendered URL, a timing choice applies to whichever
// button is clicked next, and an on-page log records what happened, including
// this page's own focus and visibility changes so a tester can see afterwards
// whether focus moved to the viewer.
//
// An immediate same-tab click is left to the browser as a real link click, so
// what is tested is the link itself. New tabs and popups always go through
// window.open with a fixed name, so this page keeps a reference it can use to
// reuse or close them. A delayed launch into a window that is already open
// changes its address rather than calling window.open, which needs no click.
// Opening a new window 5 seconds after a click is usually blocked. The Direct
// URL row is left out of the cycle, which is for participants.

const DELAY = 5000
const COUNTDOWN_REFRESH = 500
const BODY_PREVIEW_LENGTH = 300
const LAUNCH_WINDOWS = {
  'New tab': {
    name: 'pacs-launch-tab',
    features: ''
  },
  'Popup': {
    name: 'pacs-viewer',
    features: 'popup,width=1200,height=900,left=100,top=100'
  }
}
const SELF_POPUP_NAME = 'pacs-link-test-popup'
const SELF_POPUP_FEATURES = 'popup,width=1000,height=1000,left=40,top=40'

class PacsLinkTest {
  constructor(linksList) {
    this.linksList = linksList
    this.participants = Array.from(
      linksList.querySelectorAll('[data-url]:not([data-pacs-direct])')
    ).map((item) => ({
      label: item.dataset.label,
      url: item.dataset.url
    }))

    this.log = document.getElementById('pacs-event-log')
    this.countdown = document.querySelector('[data-pacs-countdown]')
    this.queue = []
    this.countdownInterval = null
    // Keyed by style ('New tab' or 'Popup'): the window, what it shows,
    // when it was opened and any pending auto-close
    this.launched = new Map()
    this.launchWatcher = null

    this.init()
  }

  init() {
    document
      .querySelectorAll(
        '[data-pacs-timing], [data-pacs-controls], [data-pacs-log-controls], [data-pacs-close-by-name], [data-pacs-open][hidden]'
      )
      .forEach((element) => {
        element.removeAttribute('hidden')
      })

    document
      .querySelector('[data-pacs-cancel]')
      .addEventListener('click', () => this.cancelQueue())
    document
      .querySelector('[data-pacs-close-launched]')
      .addEventListener('click', () => this.closeAllLaunched('Close button'))
    document
      .querySelector('[data-pacs-open-self]')
      .addEventListener('click', () => this.openSelfInPopup())
    document
      .querySelector('[data-pacs-close-by-name-button]')
      .addEventListener('click', () =>
        this.closeByName(document.getElementById('close-by-name').value.trim())
      )
    document
      .querySelector('[data-pacs-clear-log]')
      .addEventListener('click', () => this.log.replaceChildren())

    this.linksList.querySelectorAll('[data-pacs-open]').forEach((button) => {
      button.addEventListener('click', (event) =>
        this.handleOpenClick(event, button)
      )
    })

    window.addEventListener('focus', () => this.record('Page gained focus'))
    window.addEventListener('blur', () => this.record('Page lost focus'))
    document.addEventListener('visibilitychange', () =>
      this.record(`Page is now ${document.visibilityState}`)
    )

    const where = window.opener
      ? 'a window opened by another page'
      : 'a normal tab or window'
    this.record(
      `Ready with ${this.participants.length} participant(s), running in ${where}`
    )
  }

  get timing() {
    const checked = document.querySelector('input[name="timing"]:checked')
    return checked ? checked.value : 'Immediately'
  }

  get closeLaunch() {
    const checked = document.querySelector('input[name="closeLaunch"]:checked')
    return checked ? checked.value : 'never'
  }

  handleOpenClick(event, button) {
    const item = button.closest('[data-url]')
    const participant = {
      label: item.dataset.label,
      url: item.dataset.url,
      isDirect: item.hasAttribute('data-pacs-direct')
    }
    const style = button.dataset.pacsOpen

    // Let the browser handle an immediate same-tab click natively; just record it
    if (style === 'Same tab' && this.timing === 'Immediately') {
      this.record(
        `Link clicked for ${participant.label} (Same tab, native link)`
      )
      return
    }

    event.preventDefault()
    this.launch(participant, style)
  }

  launch(participant, style) {
    this.cancelQueue()

    if (this.timing === 'After 5 seconds') {
      this.schedule(participant, style, DELAY)
    } else if (this.timing === 'Cycle') {
      if (this.participants.length === 0) {
        this.record(
          'Nothing to cycle through: fill in at least one participant'
        )
        return
      }
      if (participant.isDirect) {
        this.record('Cycle opens the participants, not the Direct URL')
      }
      this.participants.forEach((each, position) => {
        this.schedule(each, style, DELAY * (position + 1))
      })
    } else {
      this.open(participant, style)
    }
  }

  schedule(participant, style, delay) {
    this.record(`Scheduled ${participant.label} (${style}) in ${delay / 1000}s`)

    const queued = { participant, due: Date.now() + delay }
    queued.timer = setTimeout(() => {
      this.queue = this.queue.filter((other) => other !== queued)
      this.open(participant, style)
      this.updateCountdown()
    }, delay)

    this.queue.push(queued)
    this.startCountdown()
  }

  cancelQueue() {
    if (this.queue.length === 0) {
      return
    }
    this.queue.forEach(({ timer }) => clearTimeout(timer))
    this.queue = []
    this.record('Queued launches cancelled')
    this.updateCountdown()
  }

  startCountdown() {
    if (!this.countdownInterval) {
      this.countdownInterval = setInterval(
        () => this.updateCountdown(),
        COUNTDOWN_REFRESH
      )
    }
    this.updateCountdown()
  }

  updateCountdown() {
    if (this.queue.length === 0) {
      clearInterval(this.countdownInterval)
      this.countdownInterval = null
      this.countdown.setAttribute('hidden', '')
      this.countdown.textContent = ''
      return
    }

    const next = this.queue[0]
    const seconds = Math.max(0, Math.ceil((next.due - Date.now()) / 1000))
    this.countdown.removeAttribute('hidden')
    this.countdown.textContent = `Next: ${next.participant.label} in ${seconds}s (${this.queue.length} queued)`
  }

  open(participant, style) {
    switch (style) {
      case 'New tab':
      case 'Popup':
        this.openLaunchWindow(participant, style)
        break
      case 'Fetch':
        this.fetch(participant)
        break
      case 'Hidden iframe':
        this.loadInIframe(participant)
        break
      default:
        this.record(
          `Navigating this tab to ${participant.label} (location.assign)`
        )
        window.location.assign(participant.url)
    }
  }

  // window.open without the noopener feature: with it window.open always
  // returns null, so this page would get no reference to reuse or close the
  // window, and a blocked window would look the same as an opened one
  openLaunchWindow({ label, url }, style) {
    const { name, features } = LAUNCH_WINDOWS[style]
    const kind = style === 'Popup' ? 'popup' : 'new tab'
    if (this.closeLaunch === 'before-next') {
      this.closeLaunched(style, 'Closed before the next launch')
    }

    const existing = this.launched.get(style)
    let opened
    if (existing && !existing.window.closed) {
      // Allowed cross-origin for a window this page opened, and needs no click
      existing.window.location.href = url
      clearTimeout(existing.autoClose)
      opened = existing.window
      this.record(`Reused the ${kind} for ${label} by changing its address`)
    } else {
      opened = window.open(url, name, features)
      if (opened === null) {
        this.record(
          `The ${kind} for ${label} was blocked by the browser (window.open without a click)`
        )
        return
      }
      this.record(`Opened a ${kind} for ${label} (window.open, name ${name})`)
    }

    const entry = { window: opened, label, kind, openedAt: Date.now() }
    this.launched.set(style, entry)
    this.scheduleAutoClose(style, entry)
    this.watchLaunched()
  }

  scheduleAutoClose(style, entry) {
    const seconds = Number(this.closeLaunch)
    if (!seconds) {
      return
    }
    entry.autoClose = setTimeout(
      () => this.closeLaunched(style, `Closed automatically after ${seconds}s`),
      seconds * 1000
    )
  }

  closeLaunched(style, reason) {
    const entry = this.launched.get(style)
    if (!entry || entry.window.closed) {
      return false
    }
    clearTimeout(entry.autoClose)
    this.launched.delete(style)
    entry.window.close()
    this.record(`${reason}: the ${entry.kind} for ${entry.label}`)
    return true
  }

  closeAllLaunched(reason) {
    const closedAny = Object.keys(LAUNCH_WINDOWS)
      .map((style) => this.closeLaunched(style, reason))
      .includes(true)
    if (!closedAny) {
      this.record('No new tab or popup from this page is open')
    }
  }

  // Polls because a cross-origin window fires no events this page can hear.
  // Windows this page closes are dropped from the map first, so anything
  // still in it that closes was closed by the viewer's page (close_on_exit),
  // by the user, or the browser cut this page's link to it.
  watchLaunched() {
    if (this.launchWatcher) {
      return
    }
    this.launchWatcher = setInterval(() => {
      this.launched.forEach((entry, style) => {
        if (!entry.window.closed) {
          return
        }
        this.launched.delete(style)
        clearTimeout(entry.autoClose)
        const seconds = ((Date.now() - entry.openedAt) / 1000).toFixed(1)
        this.record(
          `The ${entry.kind} for ${entry.label} closed, or this page lost its link to it, about ${seconds}s after opening. Check by eye whether it is still open`
        )
      })
      if (this.launched.size === 0) {
        clearInterval(this.launchWatcher)
        this.launchWatcher = null
      }
    }, COUNTDOWN_REFRESH)
  }

  // If nothing has the name, the browser opens a new blank window instead,
  // which is same-origin, so its address can be read
  closeByName(name) {
    if (!name) {
      this.record('Enter a window name first')
      return
    }

    const found = window.open('', name)
    if (found === null) {
      this.record(`Looking up “${name}” was blocked by the browser`)
      return
    }

    const ownStyle = [...this.launched.keys()].find(
      (style) => this.launched.get(style).window === found
    )
    if (ownStyle) {
      this.closeLaunched(
        ownStyle,
        `Found “${name}”, which this page opened, and closed it`
      )
      return
    }

    let isNewBlankWindow
    try {
      isNewBlankWindow = found.location.href === 'about:blank'
    } catch {
      // Reading a cross-origin window's address throws, so it already existed
      isNewBlankWindow = false
    }

    found.close()
    if (isNewBlankWindow) {
      this.record(
        `No window called “${name}” is reachable from this page. The blank window the browser opened instead was closed`
      )
    } else {
      this.record(`Found a window called “${name}” and asked it to close`)
    }
  }

  // Tabs opened from a popup window go into a normal browser window, so
  // running this page in a popup shows where the viewer's tabs end up when
  // the service has a window of its own
  openSelfInPopup() {
    const opened = window.open(
      window.location.href,
      SELF_POPUP_NAME,
      SELF_POPUP_FEATURES
    )
    if (opened === null) {
      this.record(
        'Opening this page in a popup window was blocked by the browser'
      )
      return
    }
    this.record('Opened this page in a popup window. Carry on testing there')
  }

  // Tries a CORS request first so the response can be read when the viewer
  // allows our origin, and falls back to no-cors, which still sends the
  // request but returns an opaque response
  async fetch({ label, url }) {
    this.record(`Fetching ${label} (mode cors)`)
    const started = performance.now()

    try {
      const response = await window.fetch(url, {
        mode: 'cors',
        credentials: 'include',
        cache: 'no-store'
      })
      const body = await response.text()
      const contentType =
        response.headers.get('content-type') || 'no content-type'
      this.record(
        `Fetch for ${label} returned ${response.status} ${response.statusText} (${contentType}) after ${this.elapsed(started)}`
      )
      this.record(
        `Response body (first ${BODY_PREVIEW_LENGTH} chars): ${body.slice(0, BODY_PREVIEW_LENGTH)}`
      )
    } catch (error) {
      this.record(
        `CORS fetch for ${label} failed after ${this.elapsed(started)}: ${error.message}. Usually the viewer has not allowed this origin. Retrying with mode no-cors`
      )
      await this.fetchOpaque({ label, url })
    }
  }

  async fetchOpaque({ label, url }) {
    const started = performance.now()

    try {
      const response = await window.fetch(url, {
        mode: 'no-cors',
        credentials: 'include',
        cache: 'no-store'
      })
      this.record(
        `no-cors fetch for ${label} completed after ${this.elapsed(started)} (response type ${response.type}, status and body unreadable)`
      )
    } catch (error) {
      this.record(
        `no-cors fetch for ${label} failed after ${this.elapsed(started)}: ${error.message}`
      )
    }
  }

  loadInIframe({ label, url }) {
    const existing = document.getElementById('pacs-hidden-iframe')
    if (existing) {
      existing.remove()
    }

    const iframe = document.createElement('iframe')
    iframe.id = 'pacs-hidden-iframe'
    iframe.setAttribute('hidden', '')
    iframe.setAttribute('title', 'PACS activation')
    // The load event fires even when the browser shows its own error page,
    // so it only proves the request finished, not that it succeeded
    iframe.addEventListener('load', () =>
      this.record(
        `Hidden iframe for ${label} fired its load event (fires for error pages too)`
      )
    )
    iframe.src = url
    document.body.appendChild(iframe)
    this.record(`Hidden iframe requested ${label}`)
  }

  elapsed(started) {
    return `${Math.round(performance.now() - started)}ms`
  }

  record(message) {
    const item = document.createElement('li')
    const time = new Date().toLocaleTimeString('en-GB', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3
    })
    item.textContent = `${time} ${message}`
    this.log.appendChild(item)
    console.log(`[PACS link test] ${message}`)
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const linksList = document.getElementById('pacs-links')
  if (linksList) {
    new PacsLinkTest(linksList)
  }
})
