// app/assets/javascript/pacs-connector.js
// The PACS connector page, meant to sit in a browser window of its own. The
// test page sends it viewer links over a BroadcastChannel and it opens them
// in one launch tab. A tab opens in the same window as the page that opened
// it, so the launch tab, and any tabs the viewer's page opens from it,
// collect in this window rather than the test page's.
//
// A message is not a click, so the browser usually blocks this page from
// opening a new tab when a link arrives. The launch tab is opened with a
// click during set up, and each link changes its address, which needs no
// click.

import { createLog } from './lib/event-log.js'
import {
  CONNECTOR_LAUNCH_TAB_NAME,
  MISSED_PINGS_LIMIT,
  PING_INTERVAL,
  compareWindows,
  createPageId,
  describeWindow,
  describeWindowKind,
  openConnectorChannel
} from './lib/pacs-connector-channel.js'

class PacsConnector {
  constructor(container) {
    this.container = container
    this.record = createLog(
      document.getElementById('connector-event-log'),
      'PACS connector'
    )
    this.status = {
      window: container.querySelector('[data-connector-status="window"]'),
      testPage: container.querySelector('[data-connector-status="test-page"]'),
      launchTab: container.querySelector(
        '[data-connector-status="launch-tab"]'
      ),
      lastLaunch: container.querySelector(
        '[data-connector-status="last-launch"]'
      )
    }
    this.launchTab = null
    // Each test page that has pinged, by id, with its window and when
    this.testPages = new Map()
    this.id = createPageId()
    this.channel = openConnectorChannel()

    this.init()
  }

  init() {
    this.container.removeAttribute('hidden')
    document.querySelector('[data-connector-no-js]').setAttribute('hidden', '')

    if (!this.channel) {
      this.record(
        'This browser has no BroadcastChannel, so the test page cannot reach this one'
      )
      return
    }
    this.channel.addEventListener('message', (event) =>
      this.handleMessage(event.data)
    )

    this.container
      .querySelector('[data-connector-open-launch]')
      .addEventListener('click', () => this.openLaunchTab())
    this.container
      .querySelector('[data-connector-close-launch]')
      .addEventListener('click', () => this.closeLaunchTab())

    window.addEventListener('focus', () => this.record('Page gained focus'))
    window.addEventListener('blur', () => this.record('Page lost focus'))
    document.addEventListener('visibilitychange', () => {
      this.record(`Page is now ${document.visibilityState}`)
      this.sendStatus()
      this.updateStatus()
    })

    // Timers in a background page slow down, so this only keeps the display
    // fresh. Replies to the test page are sent when its messages arrive.
    setInterval(() => this.updateStatus(), PING_INTERVAL)

    this.record(`Ready. ${describeWindowKind(describeWindow())}`)
    this.sendStatus()
    this.updateStatus()
  }

  get isLaunchTabOpen() {
    return Boolean(this.launchTab && !this.launchTab.closed)
  }

  handleMessage(message) {
    switch (message.type) {
      case 'ping':
        this.testPages.set(message.id, {
          window: message.window,
          seenAt: Date.now()
        })
        this.sendStatus()
        this.updateStatus()
        break
      case 'launch':
        this.launch(message)
        break
    }
  }

  sendStatus() {
    this.channel.postMessage({
      type: 'status',
      id: this.id,
      window: describeWindow(),
      isLaunchTabOpen: this.isLaunchTabOpen
    })
  }

  // With no URL, window.open finds an existing window with the name, or
  // opens a blank one
  openLaunchTab() {
    const opened = window.open('', CONNECTOR_LAUNCH_TAB_NAME)
    if (opened === null) {
      this.record('Opening the launch tab was blocked by the browser')
      return
    }
    this.launchTab = opened
    this.record(`Opened the launch tab (name ${CONNECTOR_LAUNCH_TAB_NAME})`)
    this.sendStatus()
    this.updateStatus()
  }

  closeLaunchTab() {
    if (!this.isLaunchTabOpen) {
      this.record('The launch tab is not open')
      return
    }
    this.launchTab.close()
    this.launchTab = null
    this.record('Closed the launch tab')
    this.sendStatus()
    this.updateStatus()
  }

  launch({ from, label, url }) {
    let outcome
    if (this.isLaunchTabOpen) {
      // Allowed cross-origin for a window this page opened, and needs no click
      this.launchTab.location.href = url
      outcome = 'reused the launch tab'
    } else {
      const opened = window.open(url, CONNECTOR_LAUNCH_TAB_NAME)
      if (opened === null) {
        outcome =
          'was blocked opening a new launch tab. Click “Open the launch tab” first'
      } else {
        this.launchTab = opened
        outcome = 'opened a new launch tab'
      }
    }

    const visibility = document.visibilityState
    this.record(`${label}: ${outcome} (this page is ${visibility})`)
    this.status.lastLaunch.textContent = `${label}: ${outcome}`
    this.channel.postMessage({
      type: 'launched',
      to: from,
      label,
      outcome,
      visibility
    })
    this.sendStatus()
    this.updateStatus()
  }

  // Test pages that have pinged recently
  get recentTestPages() {
    const cutoff = Date.now() - PING_INTERVAL * MISSED_PINGS_LIMIT
    return [...this.testPages.values()].filter((page) => page.seenAt > cutoff)
  }

  describeTestPage(own) {
    const recent = this.recentTestPages
    if (recent.length > 1) {
      return `${recent.length} test pages are open, so this can’t say where the test page is. Close all but one`
    }
    if (recent.length === 1) {
      return compareWindows(own, recent[0].window)
    }
    return this.testPages.size > 0 ? 'Not seen recently' : 'Not seen yet'
  }

  updateStatus() {
    const own = describeWindow()
    this.status.window.textContent = describeWindowKind(own)
    this.status.testPage.textContent = this.describeTestPage(own)
    this.status.launchTab.textContent = this.isLaunchTabOpen
      ? 'Open'
      : 'Not open'
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const container = document.querySelector('[data-connector]')
  if (container) {
    new PacsConnector(container)
  }
})
