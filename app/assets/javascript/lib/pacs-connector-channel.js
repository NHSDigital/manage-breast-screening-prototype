// app/assets/javascript/lib/pacs-connector-channel.js
//
// Shared by the PACS link test page and the PACS connector page, which talk
// over a BroadcastChannel. Both are on our site, so no server is involved.
// Kept outside the entry point glob in app.js so it isn't built on its own.
//
// Messages, each with a type:
//   ping (test page to connector): the test page's id and window description
//   status (connector to test page): the connector's id and window
//     description, and whether its launch tab is open
//   launch (test page to connector): the test page's id, a label and a URL
//   launched (connector to test page): the id of the test page that sent the
//     launch, the label and what happened
//
// Every open connector receives every launch, so the test page warns when
// more than one answers. The ids also let the connector notice more than one
// test page, such as one left behind after opening it in a popup. The test page counts a connector as gone once it
// misses MISSED_PINGS_LIMIT pings in a row, rather than after a set time,
// because a background page's timers can slow to once a minute. The
// connector only displays, and does not log, whether pings have stopped, so
// it can use the time since the last one.

export const CONNECTOR_URL = '/pacs-link-test/connector'
export const CONNECTOR_WINDOW_NAME = 'pacs-connector'
export const CONNECTOR_LAUNCH_TAB_NAME = 'pacs-connector-launch'
export const PING_INTERVAL = 1500
export const MISSED_PINGS_LIMIT = 3

const CHANNEL_NAME = 'pacs-connector'
const BOUNDS_KEYS = ['screenX', 'screenY', 'outerWidth', 'outerHeight']

/**
 * Opens the channel, or returns null where BroadcastChannel is unsupported.
 * @returns {BroadcastChannel|null}
 */
export const openConnectorChannel = () =>
  typeof BroadcastChannel === 'undefined'
    ? null
    : new BroadcastChannel(CHANNEL_NAME)

/**
 * A short random id, so pages on the channel can tell each other apart.
 * @returns {string}
 */
export const createPageId = () => Math.random().toString(36).slice(2, 8)

/**
 * What this page can see of the browser window it is in.
 * @returns {object} The window's position and size, whether it is a popup
 * and whether this page is visible
 */
export const describeWindow = () => ({
  screenX: window.screenX,
  screenY: window.screenY,
  outerWidth: window.outerWidth,
  outerHeight: window.outerHeight,
  isPopup: !window.toolbar.visible,
  visibility: document.visibilityState
})

/**
 * Works out whether two pages are in the same browser window. Tabs in one
 * window share its position and size, including tabs side by side in split
 * screen, so different bounds mean different windows. The same bounds
 * usually mean the same window, but 2 maximised windows on one screen match
 * too. A hidden page may report bounds from when it was last shown, so no
 * answer is given unless both pages are visible.
 * @param {object} own - describeWindow() from this page
 * @param {object} [other] - describeWindow() from the other page
 * @returns {string} A sentence describing where the other page is
 */
export const compareWindows = (own, other) => {
  if (!other) {
    return 'Not seen yet'
  }
  if (own.visibility !== 'visible' || other.visibility !== 'visible') {
    return 'Can’t tell while either page is hidden, for example in a background tab or a minimised window'
  }
  const sameBounds = BOUNDS_KEYS.every((key) => own[key] === other[key])
  return sameBounds
    ? 'Probably in the same window, or in another window exactly on top of it. Move one window to check'
    : 'In a separate window'
}

/**
 * Describes the kind of window a page is in.
 * @param {object} description - describeWindow() from the page
 * @returns {string}
 */
export const describeWindowKind = (description) =>
  description.isPopup
    ? 'A popup window. Tabs it opens go to a normal window instead'
    : 'A normal browser window'
