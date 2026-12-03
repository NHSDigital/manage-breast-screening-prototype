// app/assets/javascript/lib/event-log.js
//
// An on-page event log for the PACS test pages, so a tester can see
// afterwards what happened and when. Kept outside the entry point glob in
// app.js so it isn't built on its own.

/**
 * Makes a function that adds a timestamped line to an on-page log list and
 * the console.
 * @param {HTMLElement} list - The list element to add lines to
 * @param {string} prefix - Prefix for console lines
 * @returns {function(string): void}
 */
export const createLog = (list, prefix) => (message) => {
  const item = document.createElement('li')
  const time = new Date().toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3
  })
  item.textContent = `${time} ${message}`
  list.appendChild(item)
  console.log(`[${prefix}] ${message}`)
}
