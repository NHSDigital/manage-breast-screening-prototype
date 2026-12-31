// tests/e2e/shared-data.spec.js
//
// Sharing changes between browsers. Each browser is its own Playwright
// context, so its own session, as on separate machines.
//
// The server's mode is set to 'room' rather than 'on': other specs run in
// parallel against the same server, and sessions outside a room keep their own
// changes, so they are unaffected.

const dayjs = require('dayjs')
const { test, expect } = require('./helpers/fixtures')
const { pinSettings } = require('./helpers/settings')
const { findTodayAppointment, readCollection } = require('./helpers/seed-data')
const { formatTimeString } = require('../../app/lib/utils/dates')
const users = require('../../app/data/users')

const settings = {
  // Check in straight from the row, without the confirm identity modal
  'settings[appointment][confirmIdentityOnCheckIn]': 'false'
}

const openBrowser = async (browser) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await pinSettings(page, settings)
  return { context, page }
}

const modesByLabel = {
  'Browsers that join': 'off',
  'Every browser': 'on',
  'By room': 'room'
}

// The count on a clinic list tab, eg 3 from "Checked in 3"
const getTabCount = async (page, label) => {
  const text = await page
    .locator('.app-secondary-navigation__link', { hasText: label })
    .innerText()
  return Number(text.replace(/\D/g, ''))
}

// Sets the server-wide mode to 'room' from this browser, and returns the mode
// it started in so it can be put back afterwards
const switchToRoomMode = async (page) => {
  await page.goto('/settings')
  const originalModeLabel = await page
    .locator('p', { hasText: /^\s*Mode:/ })
    .locator('strong')
    .innerText()
  await page.goto('/settings/shared-data?settings[sharedData][mode]=room')
  return modesByLabel[originalModeLabel.trim()] || 'off'
}

test.describe('Shared data', () => {
  // Both tests change the server-wide mode, so they mustn't overlap
  test.describe.configure({ mode: 'serial' })

  test('close clinic outcome message updates when another browser records an outcome', async ({
    browser,
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({
      status: 'scheduled'
    })
    const originalMode = await switchToRoomMode(page)
    await page.goto(`/clinics/${clinic.id}/close?room=research-1`)
    const otherBrowser = await openBrowser(browser)

    try {
      const eventStream = otherBrowser.page.waitForResponse(
        (response) =>
          response.url().includes('/shared-data/events') && response.ok()
      )
      await otherBrowser.page.goto(
        `/clinics/${clinic.id}/close?room=research-1`
      )
      await eventStream
      const message = otherBrowser.page.locator('#close-clinic-outstanding')
      const initialText = await message.innerText()
      const initialCount = Number(initialText.match(/\d+/)?.[0])
      expect(initialCount).toBeGreaterThan(0)

      await page
        .locator(`tr[data-fragment-id="${appointment.id}"]`)
        .getByRole('link', { name: 'Mark as did not attend' })
        .click()

      if (initialCount === 1) {
        await expect(message).toHaveCount(0)
        await expect(
          otherBrowser.page.getByRole('button', {
            name: 'Confirm and close clinic'
          })
        ).toBeEnabled()
      } else {
        await expect(message).toContainText(`${initialCount - 1} appointment`)
      }
      await expect(
        otherBrowser.page.locator('#close-clinic-status')
      ).toContainText(
        initialCount === 1
          ? 'All appointments have a completed status'
          : `${initialCount - 1} appointment`
      )
    } finally {
      await otherBrowser.context.close()
      await page.request.post('/shared-data/reset')
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })

  test('a check-in in one browser shows live in another in the same room, and nowhere else', async ({
    browser,
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({
      status: 'scheduled'
    })
    const row = (otherPage) =>
      otherPage.locator(`tr[data-fragment-id="${appointment.id}"]`)
    const checkedInUrl = `/clinics/${clinic.id}/checked-in`

    // Reception's browser also sets the server-wide mode
    await pinSettings(page, settings)
    const originalMode = await switchToRoomMode(page)
    await page.goto(`/clinics/${clinic.id}/all?room=research-1`)

    const mammographyRoom = await openBrowser(browser)
    const otherRoom = await openBrowser(browser)
    const notInRoom = await openBrowser(browser)

    try {
      // Live updates only reach a browser once its event stream is open
      const eventStream = mammographyRoom.page.waitForResponse(
        (response) =>
          response.url().includes('/shared-data/events') && response.ok()
      )
      await mammographyRoom.page.goto(`${checkedInUrl}?room=research-1`)
      await eventStream
      await otherRoom.page.goto(`${checkedInUrl}?room=research-2`)
      await notInRoom.page.goto(checkedInUrl)
      await expect(row(mammographyRoom.page)).toHaveCount(0)
      const countBefore = await getTabCount(mammographyRoom.page, 'Checked in')

      await row(page).locator('.js-check-in-link').click()
      await expect(
        row(page).getByText('Checked in', { exact: true })
      ).toBeVisible()

      // The mammography room's list updates without a reload
      await expect(row(mammographyRoom.page)).toBeVisible()
      await expect
        .poll(() => getTabCount(mammographyRoom.page, 'Checked in'))
        .toBe(countBefore + 1)

      // A different room, or no room, doesn't see the change even on reload
      await otherRoom.page.reload()
      await notInRoom.page.reload()
      await expect(row(otherRoom.page)).toHaveCount(0)
      await expect(row(notInRoom.page)).toHaveCount(0)

      // Resetting from one browser resets the room for everyone in it
      await page.getByRole('link', { name: 'Reset data' }).click()
      await page.waitForURL(/\/clinics\//)
      await expect(row(mammographyRoom.page)).toHaveCount(0)
    } finally {
      await mammographyRoom.context.close()
      await otherRoom.context.close()
      await notInRoom.context.close()
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })

  test('an open check-in modal stays open when another browser changes the clinic, and checks in at the real time', async ({
    browser,
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({
      status: 'scheduled',
      index: 3
    })
    const otherAppointment = readCollection(
      'appointments.json',
      'appointments'
    ).find(
      (candidate) =>
        candidate.clinicId === clinic.id &&
        candidate.status === 'scheduled' &&
        candidate.id !== appointment.id
    )
    const row = (id) => page.locator(`tr[data-fragment-id="${id}"]`)
    const modal = page
      .locator(`#check-in-modal-${appointment.id}`)
      .getByRole('dialog', { name: 'Confirm participant identity' })

    await pinSettings(page, {
      'settings[appointment][confirmIdentityOnCheckIn]': 'true'
    })
    const originalMode = await switchToRoomMode(page)
    const reception = await openBrowser(browser)

    try {
      const eventStream = page.waitForResponse(
        (response) =>
          response.url().includes('/shared-data/events') && response.ok()
      )
      await page.goto(`/clinics/${clinic.id}/all?room=research-1`)
      await eventStream
      await reception.page.goto(`/clinics/${clinic.id}/all?room=research-1`)

      await row(appointment.id)
        .getByRole('link', { name: /Check in/ })
        .click()
      await expect(modal).toBeVisible()

      await reception.page.goto(
        `/clinics/${clinic.id}/check-in/${otherAppointment.id}`
      )
      await expect(
        row(otherAppointment.id).getByText('Checked in', { exact: true })
      ).toBeVisible()
      await expect(modal).toBeVisible()

      // Either side of a minute boundary
      const now = dayjs()
      const times = [now, now.add(1, 'minute')].map((time) =>
        formatTimeString(time.toISOString())
      )
      await modal
        .getByRole('button', { name: 'Confirm identity and check in' })
        .click()
      await expect(modal).toBeHidden()
      await expect(row(appointment.id)).toContainText(
        new RegExp(`at (${times.join('|')})`)
      )
    } finally {
      await reception.context.close()
      await page.request.post('/shared-data/reset')
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })

  test('an appointment page shows status changes from another browser live, and a banner for other changes', async ({
    browser,
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({
      status: 'scheduled',
      index: 2
    })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    const otherAppointment = readCollection(
      'appointments.json',
      'appointments'
    ).find(
      (candidate) =>
        candidate.clinicId === clinic.id &&
        candidate.status === 'scheduled' &&
        candidate.id !== appointment.id
    )

    await pinSettings(page, settings)
    const originalMode = await switchToRoomMode(page)
    await page.goto(`/clinics/${clinic.id}/all?room=research-2`)

    const mammographyRoom = await openBrowser(browser)

    try {
      const otherPage = mammographyRoom.page
      const eventStream = otherPage.waitForResponse(
        (response) =>
          response.url().includes('/shared-data/events') && response.ok()
      )
      await otherPage.goto(`${appointmentUrl}?room=research-2`)
      await eventStream
      const header = otherPage.locator('#appointment-header')
      const details = otherPage.locator('#appointment-details')
      const banner = otherPage.locator('[data-live-updates-shown]')
      const announcement = otherPage.locator('[data-live-updates-status]')
      await expect(header.getByText('Scheduled', { exact: true })).toBeVisible()

      // Checking in also moves the episode on, which the header covers too,
      // so there is nothing left for a banner to announce
      await page.goto(`/clinics/${clinic.id}/check-in/${appointment.id}`)
      await expect(
        header.getByText('Checked in', { exact: true })
      ).toBeVisible()
      await expect(
        details.getByText('Checked in', { exact: true })
      ).toBeVisible()
      await expect(banner).toHaveCount(0)
      await expect(announcement).toHaveText('Appointment status: Checked in')

      // Another appointment in the same clinic changing isn't this page's
      // business
      if (otherAppointment) {
        await page.goto(`/clinics/${clinic.id}/check-in/${otherAppointment.id}`)
        // Nothing to wait for when nothing should happen, so allow time for
        // the notice to arrive (notices are handled after 300ms)
        await otherPage.waitForTimeout(1000)
        await expect(banner).toHaveCount(0)
      }

      // A note isn't shown in a live region, so the page says it has changed.
      // The note saves from reception's working copy of the appointment,
      // which opening it sets up.
      await page.goto(appointmentUrl)
      await page.request.post(`${appointmentUrl}/appointment-note-answer`, {
        form: {
          'appointment[appointmentNote]': 'Shared data test note'
        }
      })
      await expect(banner).toBeVisible()
      await expect(announcement).toHaveText(
        'This page has been updated. Refresh the page to see the changes.'
      )
    } finally {
      await mammographyRoom.context.close()
      // Clear the room's changes so a failed run doesn't leave them for the next
      await page.request.post('/shared-data/reset')
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })

  test('another user can take over a paused appointment', async ({
    browser,
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({
      status: 'checked_in',
      index: 2
    })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    const [firstUser, secondUser] = users.filter((user) =>
      user.role.includes('clinician')
    )
    const userName = (user) => `${user.firstName} ${user.lastName}`

    await pinSettings(page, settings)
    const originalMode = await switchToRoomMode(page)
    await page.goto(
      `/clinics/${clinic.id}/all?room=research-2&currentUserId=${firstUser.id}`
    )

    const secondRoom = await openBrowser(browser)

    try {
      const otherPage = secondRoom.page
      await otherPage.goto(
        `/clinics/${clinic.id}/all?room=research-2&currentUserId=${secondUser.id}`
      )

      // The first user starts and then pauses the appointment
      await page.goto(`${appointmentUrl}/start`)
      await otherPage.goto(`${appointmentUrl}/appointment`)
      await expect(
        otherPage.getByText(`currently being run by ${userName(firstUser)}`)
      ).toBeVisible()
      await page.request.post(`${appointmentUrl}/exit-appointment-answer`, {
        form: { _exitAction: 'save' }
      })

      // The second user takes it over, confirming first, so it opens in the
      // workflow for them, and the first user sees that they are now running it
      await otherPage.goto(`${appointmentUrl}/take-over`)
      await expect(
        otherPage.getByText(`${userName(firstUser)} paused this appointment`)
      ).toBeVisible()
      await otherPage.getByRole('button', { name: /Take over/ }).click()
      await expect(otherPage.locator('.app-workflow-container')).toBeVisible()
      await page.goto(`${appointmentUrl}/appointment`)
      await expect(
        page.getByText(`currently being run by ${userName(secondUser)}`)
      ).toBeVisible()
    } finally {
      await secondRoom.context.close()
      await page.request.post('/shared-data/reset')
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })

  test('when another user takes over an active appointment, the previous owner sees a takeover banner and reloading redirects to the appointment page', async ({
    browser,
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 11 })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    const [firstUser, secondUser] = users.filter((user) =>
      user.role.includes('clinician')
    )
    const userName = (user) => `${user.firstName} ${user.lastName}`

    await pinSettings(page, settings)
    const originalMode = await switchToRoomMode(page)
    await page.goto(
      `/clinics/${clinic.id}/all?room=research-2&currentUserId=${firstUser.id}`
    )

    const secondRoom = await openBrowser(browser)

    try {
      const otherPage = secondRoom.page
      await otherPage.goto(
        `/clinics/${clinic.id}/all?room=research-2&currentUserId=${secondUser.id}`
      )

      // First user starts the appointment and sits on Review medical information
      await page.goto(`${appointmentUrl}/start`)
      await page
        .getByRole('button', { name: 'Confirm identity' })
        .first()
        .click()
      await expect(
        page.getByRole('heading', { name: 'Review medical information' })
      ).toBeVisible()

      // Second user force-takes over the active appointment
      await otherPage.goto(`${appointmentUrl}/take-over`)
      await otherPage.getByRole('button', { name: /Take over/ }).click()
      await expect(otherPage.locator('.app-workflow-container')).toBeVisible()

      // First user sees a specific takeover banner with a link to the appointment
      const banner = page.locator('[data-live-updates-shown]')
      await expect(banner).toBeVisible()
      await expect(banner).toContainText(
        `${userName(secondUser)} has taken over this appointment`
      )
      await expect(
        banner.getByRole('link', { name: 'View appointment' })
      ).toBeVisible()

      // Reloading the workflow page redirects to the appointment page
      await page.reload()
      await expect(page).toHaveURL(new RegExp(`${appointmentUrl}/appointment$`))
      await expect(
        page.getByText(`currently being run by ${userName(secondUser)}`)
      ).toBeVisible()
    } finally {
      await secondRoom.context.close()
      await page.request.post('/shared-data/reset')
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })

  test('the choose user page shows who is signed in on other browsers in the same room, and warns before choosing them', async ({
    browser,
    page
  }) => {
    // Users the other tests don't sign in as, so their sessions don't count
    const [userHere, userInSameRoom, userInOtherRoom] = [
      users.find((user) => user.lastName === 'Sharma'),
      users.find((user) => user.lastName === 'Thompson'),
      users.find((user) => user.lastName === 'Lowen')
    ]
    const fullName = (user) => `${user.firstName} ${user.lastName}`
    const userRow = (user) =>
      page.locator('.nhsuk-radios__item', { hasText: fullName(user) })

    await pinSettings(page, settings)
    const originalMode = await switchToRoomMode(page)
    await page.goto(`/dashboard?room=research-1&currentUserId=${userHere.id}`)

    const sameRoom = await openBrowser(browser)
    const otherRoom = await openBrowser(browser)

    try {
      await sameRoom.page.goto(
        `/dashboard?room=research-1&currentUserId=${userInSameRoom.id}`
      )
      await otherRoom.page.goto(
        `/dashboard?room=research-2&currentUserId=${userInOtherRoom.id}`
      )

      await page.goto('/choose-user')
      await expect(userRow(userInSameRoom)).toContainText(
        /Signed in on (another browser|\d+ other browsers)/
      )
      await expect(userRow(userInOtherRoom)).not.toContainText('Signed in')

      // Choosing a user signed in elsewhere asks first
      await page.getByLabel(fullName(userInSameRoom)).check()
      await page.getByRole('button', { name: 'Continue' }).click()
      await expect(page.getByRole('heading', { level: 1 })).toContainText(
        `${fullName(userInSameRoom)} is signed in on`
      )
      await page
        .getByRole('button', {
          name: `Continue as ${fullName(userInSameRoom)}`
        })
        .click()
      await expect(page).toHaveURL(/\/dashboard/)
      await expect(page.locator('.nhsuk-header__account')).toContainText(
        fullName(userInSameRoom)
      )
    } finally {
      await sameRoom.context.close()
      await otherRoom.context.close()
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })

  test('when the mode is Browsers that join, only browsers that start shared data share it', async ({
    browser,
    page
  }) => {
    const joiningUser = users.find((user) => user.lastName === 'Bennett')
    const joiningUserRow = (otherPage) =>
      otherPage.locator('.nhsuk-radios__item', {
        hasText: `${joiningUser.firstName} ${joiningUser.lastName}`
      })
    const footerStatus = (otherPage) =>
      otherPage.locator('footer', { hasText: 'Shared data: on' })

    await pinSettings(page, settings)
    await page.goto('/settings')
    const originalModeLabel = await page
      .locator('p', { hasText: /^\s*Mode:/ })
      .locator('strong')
      .innerText()
    await page.goto('/settings/shared-data?settings[sharedData][mode]=off')

    const joining = await openBrowser(browser)
    const notJoining = await openBrowser(browser)

    try {
      await page.goto('/')
      await page.getByRole('button', { name: 'Start shared data' }).click()
      await expect(page).toHaveURL(/\/choose-user/)
      await expect(footerStatus(page)).toBeVisible()

      await joining.page.goto('/shared-data/start')
      await joining.page.goto(`/dashboard?currentUserId=${joiningUser.id}`)
      await notJoining.page.goto('/dashboard')
      await expect(footerStatus(notJoining.page)).toHaveCount(0)

      await page.goto('/choose-user')
      await expect(joiningUserRow(page)).toContainText('Signed in on')
      await notJoining.page.goto('/choose-user')
      await expect(joiningUserRow(notJoining.page)).not.toContainText(
        'Signed in on'
      )

      await page.goto('/')
      await page.getByRole('button', { name: 'Stop sharing' }).click()
      await expect(footerStatus(page)).toHaveCount(0)
    } finally {
      await joining.context.close()
      await notJoining.context.close()
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${modesByLabel[originalModeLabel.trim()] || 'off'}`
      )
    }
  })

  test('without JavaScript, resetting data clears the shared changes and stays in the room', async ({
    browser,
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({
      status: 'scheduled',
      index: 3
    })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}/appointment`

    await pinSettings(page, settings)
    const originalMode = await switchToRoomMode(page)
    await page.goto(`/clinics/${clinic.id}/all?room=research-1`)

    const context = await browser.newContext({ javaScriptEnabled: false })
    const noScriptPage = await context.newPage()

    try {
      await noScriptPage.goto(`${appointmentUrl}?room=research-1`)
      await page.goto(`/clinics/${clinic.id}/check-in/${appointment.id}`)
      await noScriptPage.reload()
      const header = noScriptPage.locator('#appointment-header')
      await expect(
        header.getByText('Checked in', { exact: true })
      ).toBeVisible()

      await noScriptPage.getByRole('link', { name: 'Reset data' }).click()
      await noScriptPage.getByRole('button', { name: 'Reset all data' }).click()
      await noScriptPage.getByRole('link', { name: 'Return' }).click()
      await expect(noScriptPage).toHaveURL(/\/appointments\//)

      await expect(header.getByText('Scheduled', { exact: true })).toBeVisible()
      await noScriptPage.goto('/settings')
      await expect(
        noScriptPage.getByText('sharing changes with Research 1')
      ).toBeVisible()
    } finally {
      await context.close()
      await page.request.post('/shared-data/reset')
      await page.goto(
        `/settings/shared-data?settings[sharedData][mode]=${originalMode}`
      )
    }
  })
})
