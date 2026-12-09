// tests/e2e/clinic-default-image-taker.spec.js
//
// Test that clinic default image taker can be set via modal, and that
// appointments created after setting the default will have that default
// applied when imaging starts.

const { test, expect } = require('./helpers/fixtures')
const { findTodayAppointment, readCollection } = require('./helpers/seed-data')
const users = require('../../app/data/users')
const {
  clickLinkToOpenModal,
  revealInModal,
  expectModalClosed
} = require('./helpers/modals')

/**
 * Open the clinic default image taker modal from the clinic page
 *
 * @param {import('@playwright/test').Page} page - Playwright page
 * @returns {import('@playwright/test').Locator} - The opened modal
 */
const openClinicDefaultImageTakerModal = async (page) => {
  const modal = await clickLinkToOpenModal(
    page,
    'Set default image taker'
  )
  return modal
}

test.describe('Clinic default image taker', () => {
  test('sets a registered clinician as the default and applies it when imaging starts', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment()
    const clinicId = clinic.id
    const appointmentId = appointment.id

    // Start by going to the clinic page
    await page.goto(`/clinics/${clinicId}`)

    // Open the modal to set default image taker
    const modal = await openClinicDefaultImageTakerModal(page)
    await expect(modal.locator('.app-modal__dialog')).toBeVisible()

    // Select a different clinician (not the current user)
    const otherClinician = users.find((user) => {
      return (
        user.role === 'clinician' &&
        user.id !== 'user-1' // Assuming current user is user-1 in tests
      )
    })
    if (!otherClinician) {
      throw new Error('No other clinician user found in seed data')
    }

    const userRadio = modal.locator(
      `input[name="clinicImagesTakenByTemp[userId]"][value="${otherClinician.id}"]`
    )
    await revealInModal(userRadio)
    await userRadio.check()
    await modal.getByRole('button', { name: 'Save' }).click()
    await expectModalClosed(modal)

    // Verify the clinic now shows the default is set
    // (the appointment check is below when we start imaging)

    // Now go to an appointment and start imaging
    const appointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`
    await page.goto(`${appointmentUrl}/start`)

    // Work through check-in
    const checkInModal = page.locator(`#check-in-modal-${appointmentId}`)
    await expect(checkInModal.locator('.app-modal__dialog')).toBeVisible()
    await checkInModal
      .getByRole('button', { name: 'Confirm identity and check in' })
      .click()
    await expectModalClosed(checkInModal)

    // Get to imaging step
    await expect(
      page.getByRole('heading', { name: 'Take mammogram images' })
    ).toBeVisible()
    await page
      .locator(
        'input[name="appointment[mammogramDataTemp][isStandardSet]"][value="yes"]'
      )
      .check()
    await page.getByRole('button', { name: 'Continue' }).first().click()

    // Verify that the default clinician is now shown as taking images
    // (without manually changing it)
    const checkInfoPage = await page.getByRole('heading', {
      name: 'Check information'
    })
    await expect(checkInfoPage).toBeVisible()

    const imagesTakenByText = page.locator(
      'p:has-text("Taking images:")'
    )
    await expect(imagesTakenByText).toContainText(otherClinician.id)
  })

  test('sets a custom name as the default and applies it when imaging starts', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment()
    const clinicId = clinic.id
    const appointmentId = appointment.id
    const customName = 'Alex Locum'

    // Start by going to the clinic page
    await page.goto(`/clinics/${clinicId}`)

    // Open the modal to set default image taker
    const modal = await openClinicDefaultImageTakerModal(page)
    await expect(modal.locator('.app-modal__dialog')).toBeVisible()

    // Select "Other" and enter a custom name
    const otherRadio = modal.locator(
      'input[name="clinicImagesTakenByTemp[userId]"][value="other"]'
    )
    await revealInModal(otherRadio)
    await otherRadio.check()

    const nameInput = modal.locator(
      'input[name="clinicImagesTakenByTemp[otherName]"]'
    )
    await nameInput.fill(customName)
    await modal.getByRole('button', { name: 'Save' }).click()
    await expectModalClosed(modal)

    // Now go to an appointment and start imaging
    const appointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`
    await page.goto(`${appointmentUrl}/start`)

    // Work through check-in
    const checkInModal = page.locator(`#check-in-modal-${appointmentId}`)
    await expect(checkInModal.locator('.app-modal__dialog')).toBeVisible()
    await checkInModal
      .getByRole('button', { name: 'Confirm identity and check in' })
      .click()
    await expectModalClosed(checkInModal)

    // Get to imaging step
    await expect(
      page.getByRole('heading', { name: 'Take mammogram images' })
    ).toBeVisible()
    await page
      .locator(
        'input[name="appointment[mammogramDataTemp][isStandardSet]"][value="yes"]'
      )
      .check()
    await page.getByRole('button', { name: 'Continue' }).first().click()

    // Verify that the custom name is now shown as taking images
    const checkInfoPage = await page.getByRole('heading', {
      name: 'Check information'
    })
    await expect(checkInfoPage).toBeVisible()

    const imagesTakenByText = page.locator(
      'p:has-text("Taking images:")'
    )
    await expect(imagesTakenByText).toContainText(customName)
  })

  test('shows error when no image taker is selected', async ({ page }) => {
    const { clinic } = findTodayAppointment()
    const clinicId = clinic.id

    // Start by going to the clinic page
    await page.goto(`/clinics/${clinicId}`)

    // Open the modal to set default image taker
    const modal = await openClinicDefaultImageTakerModal(page)
    await expect(modal.locator('.app-modal__dialog')).toBeVisible()

    // Try to save without selecting anything
    await modal.getByRole('button', { name: 'Save' }).click()

    // Should show validation error and stay on the form
    await expect(
      modal.getByText('Select who is taking images')
    ).toBeVisible()
    await expect(modal.locator('.app-modal__dialog')).toBeVisible()
  })

  test('shows error when "Other" is selected but no name is entered', async ({
    page
  }) => {
    const { clinic } = findTodayAppointment()
    const clinicId = clinic.id

    // Start by going to the clinic page
    await page.goto(`/clinics/${clinicId}`)

    // Open the modal to set default image taker
    const modal = await openClinicDefaultImageTakerModal(page)
    await expect(modal.locator('.app-modal__dialog')).toBeVisible()

    // Select "Other" but don't enter a name
    const otherRadio = modal.locator(
      'input[name="clinicImagesTakenByTemp[userId]"][value="other"]'
    )
    await revealInModal(otherRadio)
    await otherRadio.check()
    await modal.getByRole('button', { name: 'Save' }).click()

    // Should show validation error and stay on the form
    await expect(
      modal.getByText('Enter the name of the person taking images')
    ).toBeVisible()
    await expect(modal.locator('.app-modal__dialog')).toBeVisible()
  })
})
