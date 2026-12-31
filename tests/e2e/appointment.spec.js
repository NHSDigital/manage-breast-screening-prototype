// tests/e2e/appointment.spec.js
//
// Two journeys through a screening appointment: one that records medical
// information along the way, and one that goes straight through with nothing
// to record. Together they exercise check-in, the workflow steps, the modal
// forms, the imaging step and completion.

const { test, expect } = require('./helpers/fixtures')
const { pinSettings, appointmentSettings } = require('./helpers/settings')
const { findTodayAppointment } = require('./helpers/seed-data')
const users = require('../../app/data/users')
const {
  getAppointmentMammographerSummary,
  getEndedByLabel
} = require('../../app/lib/utils/roles-and-permissions')
const {
  clickToOpenModal,
  clickLinkToOpenModal,
  openFormModal,
  revealInModal,
  expectModalClosed,
  openSection,
  waitForModalsReady
} = require('./helpers/modals')

/**
 * Check a participant in from the clinic list, through the identity modal
 *
 * @param {import('@playwright/test').Page} page - Playwright page
 * @param {object} appointment - Appointment record from the seed data
 */
const checkIn = async (page, appointment) => {
  await waitForModalsReady(page)
  await page.locator(`a[onclick*="check-in-modal-${appointment.id}"]`).click()

  const modal = page.locator(`#check-in-modal-${appointment.id}`)
  await expect(modal.locator('.app-modal__dialog')).toBeVisible()
  await modal
    .getByRole('button', { name: 'Confirm identity and check in' })
    .click()
  await expectModalClosed(modal)
}

/**
 * Walk the imaging and completion steps that both journeys share
 *
 * @param {import('@playwright/test').Page} page - Playwright page
 * @param {string} [imagesTakenBy] - Different mammographer to record as taking the images
 */
const takeImagesAndComplete = async (page, imagesTakenBy) => {
  await expect(
    page.getByRole('heading', { name: 'Take mammogram images' })
  ).toBeVisible()
  await page
    .locator(
      'input[name="appointment[mammogramDataTemp][isStandardSet]"][value="yes"]'
    )
    .check()
  await page.getByRole('button', { name: 'Continue' }).first().click()

  await expect(
    page.getByRole('heading', { name: 'Check information' })
  ).toBeVisible()

  if (imagesTakenBy) {
    const mammographerModal = await clickLinkToOpenModal(
      page,
      'Change who took the images'
    )
    const imagesTakenByRadio = mammographerModal.locator(
      `input[name="appointment[imagesTakenByTemp][userId]"][value="${imagesTakenBy}"]`
    )
    await revealInModal(imagesTakenByRadio)
    await imagesTakenByRadio.check()
    await mammographerModal.getByRole('button', { name: 'Save' }).click()
    await expectModalClosed(mammographerModal)
  }

  await page
    .getByRole('button', { name: 'Complete screening and return to clinic' })
    .click()
}

test.describe('Screening appointment', () => {
  test('shows the right action for HRT, pregnancy and breastfeeding details', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment()
    await pinSettings(page, {
      'settings[appointment][useCondensedReviewSummaries]': 'true'
    })

    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    await page.goto(`${appointmentUrl}/start?returnTo=check-information`)

    for (const [hrt, pregnancyAndBreastfeeding, action] of [
      ['', '', 'Add details'],
      ['no', '', 'View or change'],
      ['yes', '', 'View or change'],
      ['', 'currently-pregnant', 'View or change'],
      ['', 'currently-breastfeeding', 'View or change'],
      ['', 'stopped-less-than-3-months', 'View or change'],
      ['', '', 'Add details']
    ]) {
      const query = new URLSearchParams({
        'appointment[medicalInformation][hrt][status]': hrt,
        'appointment[medicalInformation][pregnancyAndBreastfeeding]':
          pregnancyAndBreastfeeding
      })
      await page.goto(`${appointmentUrl}/check-information?${query}`)
      const row = page
        .locator('.nhsuk-summary-list__row')
        .filter({ hasText: 'HRT, pregnancy and breastfeeding' })
      await expect(
        row.getByRole('link', {
          name: `${action} HRT, pregnancy and breastfeeding`,
          exact: true
        })
      ).toBeVisible()
    }
  })

  test('shows the right action for other medical information', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment()
    await pinSettings(page, {
      'settings[appointment][useCondensedReviewSummaries]': 'true',
      'settings[modalForms]': 'false'
    })

    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    await page.goto(`${appointmentUrl}/start?returnTo=check-information`)

    for (const [information, action] of [
      ['', 'Add other medical information'],
      ['   ', 'Add other medical information'],
      ['Some medical information', 'View or change other medical information'],
      ['', 'Add other medical information']
    ]) {
      const query = new URLSearchParams({
        'appointment[medicalInformation][otherMedicalInformation]': information
      })
      await page.goto(`${appointmentUrl}/check-information?${query}`)
      const row = page
        .locator('.nhsuk-summary-list__row')
        .filter({ hasText: 'Other medical information' })
      await expect(
        row.getByRole('link', { name: action, exact: true })
      ).toBeVisible()
      await page.goto(`${appointmentUrl}/review-medical-information`)
      await expect(
        page.locator(
          '#other-medical-information .app-details__contents-summary'
        )
      ).toHaveText(
        information.trim()
          ? 'Other medical information added'
          : 'No other medical information added'
      )
    }

    await page.goto(`${appointmentUrl}/check-information`)
    await page
      .getByRole('link', { name: 'Add other medical information', exact: true })
      .click()
    await page
      .getByRole('link', { name: 'Enter other medical information details' })
      .click()
    await page
      .locator(
        'textarea[name="appointment[medicalInformation][otherMedicalInformation]"]'
      )
      .fill('Some medical information')
    await page.getByRole('button', { name: 'Save' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(
      page.getByRole('link', {
        name: 'View or change other medical information',
        exact: true
      })
    ).toBeVisible()
  })

  test('shows what each person did', () => {
    const [authoriser, imager] = users
    const summarise = (appointment) =>
      getAppointmentMammographerSummary.call(
        { ctx: { data: { users } } },
        appointment
      )
    const nameOf = (user) => `${user.firstName} ${user.lastName}`

    // One person authorises imaging and takes the images
    expect(
      summarise({
        attribution: {
          startedBy: authoriser.id,
          authorisedBy: authoriser.id,
          imagesTakenBy: authoriser.id
        },
        activityLog: [
          { type: 'started', userId: authoriser.id },
          { type: 'imaging_started', userId: authoriser.id }
        ]
      })
    ).toEqual({
      label: 'Mammographer',
      people: [
        {
          id: authoriser.id,
          name: nameOf(authoriser),
          actions: ['authorised imaging', 'took images']
        }
      ]
    })

    // One person authorises and pauses, and someone else takes over to take
    // the images
    expect(
      summarise({
        attribution: {
          startedBy: authoriser.id,
          authorisedBy: authoriser.id,
          imagesTakenBy: imager.id
        },
        activityLog: [
          { type: 'started', userId: authoriser.id },
          { type: 'paused', userId: authoriser.id },
          { type: 'resumed', userId: imager.id }
        ]
      })
    ).toEqual({
      label: 'Mammographers',
      people: [
        {
          id: authoriser.id,
          name: nameOf(authoriser),
          actions: ['authorised imaging']
        },
        { id: imager.id, name: nameOf(imager), actions: ['taking images'] }
      ]
    })

    // Someone who isn't a user taking the images
    expect(
      summarise({
        attribution: {
          startedBy: authoriser.id,
          authorisedBy: authoriser.id,
          imagesTakenByOtherName: 'Alex Locum'
        },
        activityLog: [{ type: 'started', userId: authoriser.id }]
      }).people
    ).toEqual([
      {
        id: authoriser.id,
        name: nameOf(authoriser),
        actions: ['authorised imaging']
      },
      { id: null, name: 'Alex Locum', actions: ['taking images'] }
    ])

    // Started, then cancelled by someone else
    expect(
      summarise({
        status: 'cancelled',
        attribution: { startedBy: authoriser.id, endedBy: imager.id },
        activityLog: [{ type: 'started', userId: authoriser.id }]
      }).people
    ).toEqual([
      { id: authoriser.id, name: nameOf(authoriser), actions: [] },
      {
        id: imager.id,
        name: nameOf(imager),
        actions: ['cancelled appointment']
      }
    ])

    // Never started: nobody worked on it, and who ended it has its own label
    const cancelledBeforeStarting = {
      status: 'cancelled',
      attribution: { endedBy: imager.id },
      activityLog: [{ type: 'ended', userId: imager.id }]
    }
    expect(summarise(cancelledBeforeStarting).people).toEqual([])
    expect(getEndedByLabel(cancelledBeforeStarting)).toBe('Cancelled by')
    expect(
      getEndedByLabel({
        status: 'cancelled',
        attribution: { startedBy: authoriser.id, endedBy: imager.id }
      })
    ).toBe('')
  })

  test('records medical history and a symptom, then completes', async ({
    page
  }) => {
    const { clinic, appointment, participant, fullName, shortName } =
      findTodayAppointment({ index: 0 })

    await pinSettings(page, appointmentSettings)
    await page.goto(`/clinics/${clinic.id}`)

    await checkIn(page, appointment)
    await expect(page.getByText('Checked in').first()).toBeVisible()

    await page.getByRole('button', { name: `Claim for ${shortName}` }).click()

    // Confirm identity
    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await expect(page.getByText(fullName).first()).toBeVisible()
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()

    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()

    // Medical history - the routes behind this modal are the ones the
    // 2026-07-15 stranded-helper bug broke
    await openSection(page, 'Medical history')

    const historyModal = await clickToOpenModal(page, 'Breast cancer')
    // Under a loaded full-suite run Playwright intermittently reports this
    // checkbox "outside of the viewport" inside the transformed dialog and
    // retries forever (see revealInModal's note). A DOM-level click sidesteps
    // the geometry, and the assertion keeps it honest.
    const cancerLocation = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][cancerLocation]"][value="Right breast"]'
    )
    await cancerLocation.evaluate((element) => element.click())
    await expect(cancerLocation).toBeChecked()

    const lumpectomy = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][procedures]"][value="Lumpectomy"]'
    )
    await lumpectomy.evaluate((element) => element.click())
    await expect(lumpectomy).toBeChecked()

    const saveButton = historyModal.getByRole('button', { name: 'Save' })
    await revealInModal(saveButton)
    await saveButton.click()
    await expect(
      historyModal.locator('.nhsuk-error-message', {
        hasText: 'Select which breast for lumpectomy'
      })
    ).toBeVisible()

    const lumpectomySide = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][lumpectomySide]"][value="Right"]'
    )
    await revealInModal(lumpectomySide)
    await lumpectomySide.check()

    const treatmentLocation = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][location]"][value="At an NHS clinic or hospital"]'
    )
    await revealInModal(treatmentLocation)
    await treatmentLocation.check()
    await historyModal
      .locator(
        'textarea[name="appointment[medicalHistoryTemp][locationNhsHospitalDetails]"]'
      )
      .fill('First clinic\n<Second & clinic>')
    await saveButton.click()
    await expectModalClosed(historyModal)

    await expect(page.getByText('Cancer location')).toBeVisible()
    await expect(page.getByText('Lumpectomy').first()).toBeVisible()

    const breastCancerCard = page.locator('.nhsuk-card').filter({
      has: page.getByRole('heading', {
        name: 'Breast cancer',
        exact: true
      })
    })
    const treatmentLocationRow = breastCancerCard
      .locator('.nhsuk-summary-list__row')
      .filter({ hasText: 'Treatment location' })
    await expect(treatmentLocationRow).toContainText('First clinic')
    await expect(treatmentLocationRow).toContainText('<Second & clinic>')
    await expect(treatmentLocationRow.locator('br')).toHaveCount(2)
    await expect(treatmentLocationRow.locator('second')).toHaveCount(0)
    await waitForModalsReady(page)
    await breastCancerCard.getByRole('link', { name: 'Change' }).click()
    const editHistoryModal = await openFormModal(page)
    await expect(
      editHistoryModal.locator(
        'input[name="appointment[medicalHistoryTemp][procedures]"][value="Lumpectomy"]'
      )
    ).toBeChecked()

    const savedLumpectomySide = editHistoryModal.locator(
      'input[name="appointment[medicalHistoryTemp][lumpectomySide]"][value="Right"]'
    )
    await expect(savedLumpectomySide).toBeChecked()
    await editHistoryModal.getByRole('button', { name: 'Save' }).click()
    await expectModalClosed(editHistoryModal)

    const mammogramModal = await clickToOpenModal(
      page,
      /Add (another )?mammogram/
    )
    const mammogramLocation = mammogramModal.locator(
      'input[name="appointment[previousMammogramTemp][location]"][value="bsu"]'
    )
    await revealInModal(mammogramLocation)
    await mammogramLocation.check()
    await mammogramModal
      .locator('textarea[name="appointment[previousMammogramTemp][bsu]"]')
      .fill('First unit\n<Second & unit>')
    const mammogramDate = mammogramModal.locator(
      'input[name="appointment[previousMammogramTemp][dateType]"][value="moreThanSixMonths"]'
    )
    await revealInModal(mammogramDate)
    await mammogramDate.check()
    await mammogramModal.getByRole('button', { name: 'Save' }).click()
    await expectModalClosed(mammogramModal)

    const mammogramRow = page
      .locator('.nhsuk-summary-list__row')
      .filter({ hasText: 'NHS BSU: First unit' })
    await expect(mammogramRow).toContainText('<Second & unit>')
    await expect(mammogramRow.locator('br')).toHaveCount(2)
    await expect(mammogramRow.locator('second')).toHaveCount(0)

    for (const [location, field, prefix, first, second] of [
      [
        'otherUk',
        'otherUk',
        'In the UK',
        'First UK place',
        '<Second & UK place>'
      ],
      [
        'otherNonUk',
        'otherNonUk',
        'Outside the UK',
        'First overseas place',
        '<Second & overseas place>'
      ]
    ]) {
      const locationModal = await clickToOpenModal(
        page,
        'Add another mammogram'
      )
      const locationRadio = locationModal.locator(
        `input[name="appointment[previousMammogramTemp][location]"][value="${location}"]`
      )
      await revealInModal(locationRadio)
      await locationRadio.check()
      await locationModal
        .locator(
          `textarea[name="appointment[previousMammogramTemp][${field}]"]`
        )
        .fill(`${first}\n${second}`)
      const dateRadio = locationModal.locator(
        'input[name="appointment[previousMammogramTemp][dateType]"][value="moreThanSixMonths"]'
      )
      await revealInModal(dateRadio)
      await dateRadio.check()
      await locationModal.getByRole('button', { name: 'Save' }).click()
      await expectModalClosed(locationModal)

      const locationRow = page
        .locator('.nhsuk-summary-list__row')
        .filter({ hasText: `${prefix}: ${first}` })
      await expect(locationRow).toContainText(second)
      await expect(locationRow.locator('br')).toHaveCount(2)
      await expect(locationRow.locator('second')).toHaveCount(0)
    }

    // Symptom
    await openSection(page, 'Symptoms')

    const symptomModal = await clickToOpenModal(page, 'Lump', { exact: true })
    await expect(
      symptomModal.locator(
        'input[name="appointment[symptomTemp][classification]"][value="Symptom"]'
      )
    ).toBeChecked()
    await revealInModal(
      symptomModal.locator(
        'input[name="appointment[symptomTemp][location]"][value="right breast"]'
      )
    )
    await symptomModal
      .locator(
        'input[name="appointment[symptomTemp][location]"][value="right breast"]'
      )
      .check()
    await symptomModal
      .locator(
        'input[name="appointment[symptomTemp][dateType]"][value="Less than 3 months"]'
      )
      .check()
    await symptomModal.getByRole('button', { name: 'Save symptom' }).click()
    await expectModalClosed(symptomModal)

    const lumpRow = page.locator('.nhsuk-summary-list__row').filter({
      has: page.locator('.nhsuk-summary-list__key', { hasText: 'Lump' })
    })
    await expect(lumpRow).toBeVisible()
    await expect(lumpRow).toContainText('Symptom')

    await page
      .getByRole('button', { name: 'Complete all and authorise imaging' })
      .first()
      .click()

    await takeImagesAndComplete(page)

    // Back on the clinic list, with the appointment finished
    await expect(page).toHaveURL(new RegExp(`/clinics/${clinic.id}`))
    await expect(page.getByText(`${shortName} has been screened`)).toBeVisible()
    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/appointment`
    )
    const mammographerRow = page
      .locator('.nhsuk-summary-list__row')
      .filter({ has: page.getByText('Mammographer', { exact: true }) })
    await expect(mammographerRow).toContainText('Mammographer')
    await expect(mammographerRow).toContainText(
      `${users[0].firstName} ${users[0].lastName}`
    )
    await expect(mammographerRow).not.toContainText('(')

    await page.goto(
      `/reading/cases?q=${participant.medicalInformation.nhsNumber}`
    )
    await page.getByRole('link', { name: `View case for ${shortName}` }).click()
    await page.goto(`${page.url()}/priors`)
    for (const [first, second] of [
      ['First unit', '<Second & unit>'],
      ['First UK place', '<Second & UK place>'],
      ['First overseas place', '<Second & overseas place>']
    ]) {
      const locationRow = page
        .locator('.nhsuk-summary-list__row')
        .filter({ hasText: first })
        .first()
      await expect(locationRow).toContainText(second)
      await expect(locationRow.locator('br')).toHaveCount(1)
      await expect(locationRow.locator('second')).toHaveCount(0)
    }

    await page.goto('/reading/priors')
    for (const [first, second] of [
      ['First unit', '<Second & unit>'],
      ['First UK place', '<Second & UK place>'],
      ['First overseas place', '<Second & overseas place>']
    ]) {
      const location = page.locator('p').filter({ hasText: first })
      await expect(location).toContainText(second)
      await expect(location.locator('br')).toHaveCount(1)
      await expect(location.locator('second')).toHaveCount(0)
    }
  })

  test('goes straight through with nothing to record', async ({ page }) => {
    // A different appointment to the journey above, so a failure points at one
    // journey rather than at the two interfering
    const { clinic, appointment, shortName } = findTodayAppointment({
      index: 1
    })
    const imager = users.find(
      (user) =>
        user.id !== users[0].id && user.permissions.includes('implantImaging')
    )
    if (!imager) {
      throw new Error(
        'Seed data needs another mammographer with implant imaging permission'
      )
    }

    await pinSettings(page, appointmentSettings)
    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/start`
    )

    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()

    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Complete all and authorise imaging' })
      .first()
      .click()

    await takeImagesAndComplete(page, imager.id)

    await expect(page).toHaveURL(new RegExp(`/clinics/${clinic.id}`))
    await expect(page.getByText(`${shortName} has been screened`)).toBeVisible()
    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/appointment`
    )
    const mammographersRow = page
      .locator('.nhsuk-summary-list__row')
      .filter({ has: page.getByText('Mammographers', { exact: true }) })
    await expect(mammographersRow).toContainText(
      `${users[0].firstName} ${users[0].lastName} (authorised imaging)`
    )
    await expect(mammographersRow).toContainText(
      `${imager.firstName} ${imager.lastName} (took images)`
    )

    await page.goto(`/clinics/${clinic.id}/complete`)
    const clinicRow = page.locator(`tr[data-fragment-id="${appointment.id}"]`)
    const completedColumn = clinicRow.locator(
      '.app-clinic-appointments-table__completed-column'
    )
    await expect(
      completedColumn.locator('.app-clinic-appointments-table__completed-time')
    ).toHaveCSS('display', 'block')
    await expect(
      completedColumn.locator(
        '.app-clinic-appointments-table__completed-details'
      )
    ).toHaveCSS('display', 'block')
    await expect(completedColumn).toContainText(
      `${users[0].firstName} ${users[0].lastName} (you), ${imager.firstName} ${imager.lastName}`
    )
  })

  test('adds a symptom and a breast feature while taking images', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 4 })
    const imagingUrl = `/clinics/${clinic.id}/appointments/${appointment.id}/take-images`

    await pinSettings(page, appointmentSettings)
    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/start`
    )
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    const reviewSummaries = []
    for (const sectionId of ['breast-features', 'symptoms']) {
      const section = page.locator(`#${sectionId}`)
      await expect(section).toHaveClass(/js-expandable-section/)
      reviewSummaries.push(await section.locator('summary').innerText())
    }
    await page
      .getByRole('button', { name: 'Complete all and authorise imaging' })
      .first()
      .click()

    await expect(
      page.getByRole('heading', { name: 'Take mammogram images' })
    ).toBeVisible()

    const breastFeatures = page.locator('#breast-features')
    const symptoms = page.locator('#symptoms')
    for (const [index, section] of [breastFeatures, symptoms].entries()) {
      await expect(section.locator('summary')).toHaveText(
        reviewSummaries[index]
      )
      await expect(section).not.toHaveClass(/js-expandable-section/)
    }
    await expect(
      breastFeatures.getByRole('heading', { name: 'Breast features' })
    ).toBeVisible()
    await expect(
      symptoms.getByRole('heading', { name: 'Symptoms' })
    ).toBeVisible()
    await expect(breastFeatures).not.toHaveAttribute('open')
    await expect(symptoms).not.toHaveAttribute('open')
    await expect(breastFeatures).toContainText('No breast features added')
    await expect(symptoms).toContainText('No symptoms added')
    await expect(
      page
        .locator('details#breast-features, details#symptoms')
        .evaluateAll((expanders) => expanders.map((expander) => expander.id))
    ).resolves.toEqual(['breast-features', 'symptoms'])
    await symptoms.locator('summary').click()
    await expect(symptoms.locator('.nhsuk-inset-text')).toHaveCSS(
      'margin-top',
      '0px'
    )

    // Symptom, in the modal
    const symptomModal = await clickToOpenModal(page, 'Lump', { exact: true })
    await symptomModal
      .locator(
        'input[name="appointment[symptomTemp][classification]"][value="Clinical sign"]'
      )
      .check()
    const symptomLocation = symptomModal.locator(
      'input[name="appointment[symptomTemp][location]"][value="right breast"]'
    )
    await revealInModal(symptomLocation)
    await symptomLocation.check()
    await symptomModal
      .locator(
        'input[name="appointment[symptomTemp][dateType]"][value="Less than 3 months"]'
      )
      .check()
    await symptomModal.getByRole('button', { name: 'Save symptom' }).click()
    await expectModalClosed(symptomModal)

    await expect(page).toHaveURL(new RegExp(imagingUrl))
    await expect(symptoms).toHaveAttribute('open')
    await expect(breastFeatures).not.toHaveAttribute('open')
    await expect(symptoms).toContainText('1 symptom added')
    await expect(breastFeatures).toContainText('No breast features added')
    await expect(symptoms).toContainText('Clinical sign')

    // Breast feature, on its own page - the diagram's popover can't work in
    // a modal. Clicking anywhere on the body outline picks a region.
    await breastFeatures.locator('summary').click()
    await breastFeatures.getByRole('button', { name: 'Add a feature' }).click()
    await expect(
      page.getByRole('heading', { name: 'Record breast features' })
    ).toBeVisible()

    // The diagram is a module script, so it can attach its click handler after
    // the heading is already visible
    await page.waitForFunction(() => window.breastFeaturesInitialized)
    const diagram = page.locator('.breast-features__diagram svg')
    const diagramBox = await diagram.boundingBox()
    await diagram.click({
      position: { x: diagramBox.width * 0.3, y: diagramBox.height * 0.6 }
    })
    const popover = page.locator('.breast-features__popover')
    await expect(popover).toBeVisible()
    await popover
      .locator('input[name="feature"]')
      .first()
      .check({ force: true })
    await popover.locator('[data-action="add"]').click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await expect(page).toHaveURL(new RegExp(imagingUrl))
    await expect(page).not.toHaveURL(/_modal_breakout/)
    await expect(breastFeatures).toHaveAttribute('open')
    await expect(symptoms).not.toHaveAttribute('open')
    await expect(breastFeatures).toContainText('1 breast feature added')
    await expect(symptoms).toContainText('1 symptom added')

    await page.setViewportSize({ width: 800, height: 1000 })
    await symptoms.locator('summary').click()
    await expect(symptoms.locator('.nhsuk-summary-list')).toHaveCSS(
      'display',
      'block'
    )

    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/medical-information`
    )
    await expect(page.getByRole('heading', { name: 'Symptoms' })).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Breast features' })
    ).toBeVisible()
  })

  test('records why no images were needed after bilateral mastectomy', async ({
    page
  }) => {
    const { clinic, appointment, shortName } = findTodayAppointment({
      index: 2
    })

    await pinSettings(page, appointmentSettings)
    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/start`
    )

    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()

    await openSection(page, 'Medical history')
    const historyModal = await clickToOpenModal(page, 'Breast cancer')

    const cancerLocation = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][cancerLocation]"][value="Right breast"]'
    )
    await cancerLocation.evaluate((element) => element.click())
    const mastectomy = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][procedures]"][value="Mastectomy"]'
    )
    await mastectomy.evaluate((element) => element.click())
    const mastectomySide = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][mastectomySide]"][value="Both"]'
    )
    await mastectomySide.evaluate((element) => element.click())
    await expect(mastectomySide).toBeChecked()

    await historyModal.getByRole('button', { name: 'Save' }).click()
    await expect(
      historyModal.getByRole('heading', { name: 'Bilateral mastectomy' })
    ).toBeVisible()
    const noImages = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][mastectomyImagingSide]"][value="None"]'
    )
    await expect(noImages).not.toBeChecked()
    await historyModal
      .getByRole('button', { name: 'Save and continue' })
      .click()
    await expect(
      historyModal
        .locator('.nhsuk-error-message')
        .filter({ hasText: 'Select whether any images need to be taken' })
    ).toBeVisible()
    await revealInModal(noImages)
    await noImages.check()
    await historyModal
      .getByRole('button', { name: 'Save and continue' })
      .click()

    await expect(
      historyModal.getByRole('heading', {
        name: 'This appointment cannot continue'
      })
    ).toBeVisible()

    await historyModal
      .getByRole('button', { name: 'Confirm and return to clinic' })
      .click()

    await expect(page).toHaveURL(new RegExp(`/clinics/${clinic.id}`))
    await expect(
      page.locator('.nhsuk-notification-banner__heading')
    ).toHaveText(
      `Appointment ended. ${shortName} does not need any images because of their bilateral mastectomy. View their appointment`
    )
    const endedAppointmentPage = await page.request.get(
      `/clinics/${clinic.id}/appointments/${appointment.id}/appointment`
    )
    expect(await endedAppointmentPage.text()).toContain(
      'No, not invited to future screening episodes'
    )
    await page.getByRole('link', { name: /^All/ }).click()
    await expect(
      page.locator(`#appointment-row-${appointment.id}`)
    ).toContainText('Reason for stopping: Other reason (Bilateral mastectomy)')
  })

  test('requests consent when breast implants are selected', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 3 })

    await pinSettings(page, appointmentSettings)
    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/start`
    )

    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()

    await openSection(page, 'Medical history')
    const historyModal = await clickToOpenModal(
      page,
      'Breast implants or augmentation'
    )
    const implants = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][procedures]"][value="Breast implants"]'
    )
    await implants.evaluate((element) => element.click())
    const implantSide = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][breastImplantsSide]"][value="Both"]'
    )
    await revealInModal(implantSide)
    await implantSide.check()
    await historyModal.getByRole('button', { name: 'Save' }).click()

    await expect(
      historyModal.getByRole('heading', {
        name: 'Request consent to continue'
      })
    ).toBeVisible()
    await historyModal.getByLabel('Yes', { exact: true }).check()
    await historyModal.getByRole('button', { name: 'Continue' }).click()
    await expectModalClosed(historyModal)
    await expect(page.getByText('Breast implants').first()).toBeVisible()
  })

  test('clears mastectomy imaging details when changing to one side', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 5 })

    await pinSettings(page, appointmentSettings)
    await page.goto(
      `/clinics/${clinic.id}/appointments/${appointment.id}/start`
    )

    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await openSection(page, 'Medical history')
    let historyModal = await clickToOpenModal(page, 'Breast cancer')

    const cancerLocation = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][cancerLocation]"][value="Right breast"]'
    )
    await cancerLocation.evaluate((element) => element.click())
    const mastectomy = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][procedures]"][value="Mastectomy"]'
    )
    await mastectomy.evaluate((element) => element.click())
    const bilateralMastectomy = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][mastectomySide]"][value="Both"]'
    )
    await revealInModal(bilateralMastectomy)
    await bilateralMastectomy.check()
    await historyModal.getByRole('button', { name: 'Save' }).click()

    const imageBothSides = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][mastectomyImagingSide]"][value="Both"]'
    )
    await revealInModal(imageBothSides)
    await imageBothSides.check()
    await historyModal
      .locator(
        'input[name="appointment[medicalHistoryTemp][mastectomyImagingDetailsTemp][Both]"]'
      )
      .fill('Details for bilateral imaging')
    await historyModal
      .getByRole('button', { name: 'Save and continue' })
      .click()
    await expectModalClosed(historyModal)

    const breastCancerCard = page.locator('.nhsuk-card').filter({
      has: page.getByRole('heading', {
        name: 'Breast cancer',
        exact: true
      })
    })
    await waitForModalsReady(page)
    await breastCancerCard.getByRole('link', { name: 'Change' }).click()
    historyModal = await openFormModal(page)
    const rightMastectomy = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][mastectomySide]"][value="Right"]'
    )
    await revealInModal(rightMastectomy)
    await rightMastectomy.check()
    await historyModal.getByRole('button', { name: 'Save' }).click()

    const imageLeftSide = historyModal.locator(
      'input[name="appointment[medicalHistoryTemp][mastectomyImagingSide]"][value="Left"]'
    )
    await revealInModal(imageLeftSide)
    await imageLeftSide.check()
    await historyModal
      .getByRole('button', { name: 'Save and continue' })
      .click()
    await expectModalClosed(historyModal)
    await expect(breastCancerCard).not.toContainText(
      'Details for bilateral imaging'
    )
  })
})

// Another mammographer who can image any participant, so implants never
// block the second half of the appointment
const findOtherMammographer = () => {
  const mammographer = users.find(
    (user) =>
      user.id !== users[0].id &&
      [user.role].flat().includes('clinician') &&
      user.permissions.includes('implantImaging')
  )
  if (!mammographer) {
    throw new Error(
      'Seed data needs another mammographer with implant imaging permission'
    )
  }
  return mammographer
}

test.describe('Claiming an appointment', () => {
  test('claims from the clinic list, then releases it', async ({ page }) => {
    const { clinic, appointment, shortName } = findTodayAppointment({
      status: 'checked_in'
    })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    const row = page.locator(`tr[data-fragment-id="${appointment.id}"]`)

    await pinSettings(page, appointmentSettings)
    await page.goto(`/clinics/${clinic.id}/checked-in`)
    await row.getByRole('button', { name: `Claim for ${shortName}` }).click()
    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()

    // Later steps wait until identity is confirmed
    await page.goto(`${appointmentUrl}/take-images`)
    await expect(page).toHaveURL(
      new RegExp(`${appointmentUrl}/confirm-identity$`)
    )

    await page.goto(`/clinics/${clinic.id}/active`)
    await expect(row).toContainText('Claimed')
    await expect(row).toContainText(
      `${users[0].firstName} ${users[0].lastName}`
    )
    await row.getByRole('button', { name: /Resume/ }).click()
    await page.getByRole('button', { name: 'Release' }).first().click()

    await expect(
      page.getByText(`${shortName}’s appointment has been released`)
    ).toBeVisible()
    await page.goto(`/clinics/${clinic.id}/checked-in`)
    await expect(row).toContainText('Checked in')
  })

  test('confirming identity starts a claimed appointment', async ({ page }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 10 })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, appointmentSettings)
    await page.goto(`${appointmentUrl}/appointment`)
    await page.getByRole('button', { name: 'Claim' }).click()
    await page.goto(`${appointmentUrl}/appointment`)
    await expect(page.locator('.app-header-with-status')).toContainText(
      'Claimed'
    )

    await page.getByRole('button', { name: 'Resume' }).click()
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()

    await page.goto(`${appointmentUrl}/appointment`)
    await expect(page.locator('.app-header-with-status')).toContainText(
      'In progress'
    )
  })

  test('exiting a claimed appointment releases it', async ({ page }) => {
    const { clinic, appointment, shortName } = findTodayAppointment({
      index: 11
    })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, appointmentSettings)
    await page.goto(`${appointmentUrl}/claim`)
    await page.goto(`${appointmentUrl}/exit-appointment`)
    await page.getByRole('button', { name: 'Release' }).click()

    await expect(
      page.getByText(`${shortName}’s appointment has been released`)
    ).toBeVisible()
    await page.goto(`${appointmentUrl}/appointment`)
    await expect(page.locator('.app-header-with-status')).toContainText(
      'Scheduled'
    )
  })

  test('another mammographer can’t claim it, but can take it over', async ({
    page
  }) => {
    const { clinic, appointment, shortName } = findTodayAppointment({
      index: 12
    })
    const otherMammographer = findOtherMammographer()
    const claimantName = `${users[0].firstName} ${users[0].lastName}`
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, appointmentSettings)
    await page.goto(`${appointmentUrl}/claim`)

    // As if their clinic list was loaded before the claim
    await page.goto(
      `${appointmentUrl}/claim?currentUserId=${otherMammographer.id}`
    )
    await expect(
      page.getByText(
        `${claimantName} has already claimed ${shortName}’s appointment`
      )
    ).toBeVisible()
    await expect(
      page.getByText(`${claimantName} claimed this appointment at`)
    ).toBeVisible()

    const takeOverModal = await clickToOpenModal(page, 'Take over')
    await expect(takeOverModal).toContainText(
      `Check with ${claimantName} first`
    )
    await takeOverModal.getByRole('button', { name: /Take over/ }).click()

    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()
  })

  test('the header logo releases a claim', async ({ page }) => {
    const { clinic, appointment, shortName } = findTodayAppointment({
      index: 13
    })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, appointmentSettings)
    await page.goto(`${appointmentUrl}/claim`)
    await page
      .getByRole('link', { name: /Run breast screening in England homepage/ })
      .click()

    await expect(
      page.getByText(`${shortName}’s appointment has been released`)
    ).toBeVisible()
    await page.goto(`${appointmentUrl}/appointment`)
    await expect(page.locator('.app-header-with-status')).toContainText(
      'Scheduled'
    )
  })

  test('a page loaded before the claim can’t move it on', async ({ page }) => {
    const { clinic, appointment, shortName } = findTodayAppointment({
      index: 14
    })
    const otherMammographer = findOtherMammographer()
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    const header = page.locator('.app-header-with-status')

    await pinSettings(page, appointmentSettings)
    await page.goto(`${appointmentUrl}/claim`)

    // Another mammographer cannot open confirm identity or submit a stale form
    await page.goto(
      `${appointmentUrl}/confirm-identity?currentUserId=${otherMammographer.id}`
    )
    await expect(page).toHaveURL(new RegExp(`${appointmentUrl}/appointment$`))
    await expect(header).toContainText('Claimed')

    await page.request.post(`${appointmentUrl}/confirm-identity-answer`)
    await page.goto(`${appointmentUrl}/appointment`)
    await expect(header).toContainText('Claimed')

    // Did not attend was offered while it was still scheduled
    await page.goto(`${appointmentUrl}/mark-did-not-attend`)
    await expect(
      page.getByText(
        `${shortName}’s appointment has changed since your page loaded`
      )
    ).toBeVisible()
    await expect(header).toContainText('Claimed')
  })
})

test.describe('Handing over an appointment', () => {
  const handOverSettings = {
    ...appointmentSettings,
    'settings[appointment][handOver]': 'true'
  }

  test('hand over is hidden unless the setting is on', async ({ page }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 9 })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, {
      ...appointmentSettings,
      'settings[appointment][handOver]': 'false'
    })
    await page.goto(`${appointmentUrl}/start`)
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()

    await expect(page.getByRole('button', { name: /hand over/i })).toHaveCount(
      0
    )
    await expect(
      page.getByRole('link', { name: 'Hand over appointment' })
    ).toHaveCount(0)

    await page.goto(`${appointmentUrl}/exit-appointment`)
    await expect(
      page.getByRole('radio', { name: 'Yes, pause and save changes' })
    ).toBeVisible()
    await expect(page.getByRole('radio', { name: /hand over/i })).toHaveCount(0)
  })

  test('one mammographer authorises and hands over, another picks up and takes the images', async ({
    page
  }) => {
    const { clinic, appointment, shortName } = findTodayAppointment({
      index: 6
    })
    const imager = findOtherMammographer()
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, handOverSettings)
    await page.goto(`${appointmentUrl}/start`)
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Authorise and hand over for imaging' })
      .first()
      .click()

    await expect(page).toHaveURL(new RegExp(`/clinics/${clinic.id}$`))
    await expect(
      page.getByText(`${shortName}’s appointment has been handed over`)
    ).toBeVisible()

    await page.goto(`${appointmentUrl}/appointment`)
    await expect(page.locator('.app-header-with-status')).toContainText(
      'Waiting'
    )
    await expect(
      page.getByText('Next step: take mammogram images')
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()

    await page.goto(`/clinics/${clinic.id}/all?currentUserId=${imager.id}`)
    const clinicRow = page.locator(`tr[data-fragment-id="${appointment.id}"]`)
    await expect(clinicRow).toContainText(
      `from ${users[0].firstName} ${users[0].lastName}`
    )
    await clinicRow.getByRole('button', { name: /Pick up/ }).click()

    await takeImagesAndComplete(page)

    await expect(page.getByText(`${shortName} has been screened`)).toBeVisible()
    await page.goto(`${appointmentUrl}/appointment`)
    const mammographersRow = page
      .locator('.nhsuk-summary-list__row')
      .filter({ has: page.getByText('Mammographers', { exact: true }) })
    await expect(mammographersRow).toContainText(
      `${users[0].firstName} ${users[0].lastName} (authorised imaging)`
    )
    await expect(mammographersRow).toContainText(
      `${imager.firstName} ${imager.lastName} (took images)`
    )
  })

  test('another mammographer takes over a running appointment', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 7 })
    const otherMammographer = findOtherMammographer()
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, handOverSettings)
    await page.goto(`${appointmentUrl}/start`)
    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()

    await page.goto(
      `${appointmentUrl}/appointment?currentUserId=${otherMammographer.id}`
    )
    await expect(
      page.getByText(
        `This appointment is currently being run by ${users[0].firstName} ${users[0].lastName}`
      )
    ).toBeVisible()
    const takeOverModal = await clickToOpenModal(page, 'Take over')
    await takeOverModal.getByRole('button', { name: /Take over/ }).click()

    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await page.goto(`${appointmentUrl}/appointment`)
    await expect(
      page.getByText('This appointment is currently being run by')
    ).not.toBeVisible()
  })

  test('whoever picks up sees which medical information has been reviewed', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 8 })
    const otherMammographer = findOtherMammographer()
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    const sectionStatus = (sectionId) =>
      page
        .locator('.app-details__container', {
          has: page.locator(`#${sectionId}`)
        })
        .locator('.app-details__status')

    await pinSettings(page, handOverSettings)
    await page.goto(`${appointmentUrl}/start`)
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()

    const reviewSaved = page.waitForResponse((response) =>
      response.url().endsWith('/medical-information/review-section')
    )
    await page
      .locator('#mammogram-history')
      .getByRole('button', { name: 'Mark as reviewed' })
      .click()
    await reviewSaved
    await expect(sectionStatus('mammogram-history')).toHaveText('Reviewed')

    // Leaving breast features to review at imaging stays deferred, even
    // after moving on from the section with "Next section"
    const breastFeatures = page.locator('#breast-features')
    await breastFeatures.locator('.nhsuk-details__summary').click()
    const deferralSaved = page.waitForResponse((response) =>
      response.url().endsWith('/medical-information/review-section')
    )
    await breastFeatures
      .getByRole('button', { name: 'Review at imaging' })
      .click()
    await deferralSaved
    await breastFeatures.locator('.nhsuk-details__summary').click()
    await breastFeatures.getByRole('button', { name: 'Next section' }).click()
    await expect(sectionStatus('breast-features')).toHaveText(
      'Review at imaging'
    )

    await expect(
      page.getByRole('link', { name: 'Hand over appointment' })
    ).toBeVisible()
    await page.goto(`${appointmentUrl}/hand-over`)
    await page.getByRole('button', { name: 'Hand over appointment' }).click()

    await page.goto(
      `/clinics/${clinic.id}/all?currentUserId=${otherMammographer.id}`
    )
    await page
      .locator(`tr[data-fragment-id="${appointment.id}"]`)
      .getByRole('button', { name: /Pick up/ })
      .click()

    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()
    await expect(sectionStatus('mammogram-history')).toHaveText('Reviewed')
    await expect(sectionStatus('medical-history')).toHaveText('To review')
    await expect(sectionStatus('breast-features')).toHaveText(
      'Review at imaging'
    )
  })

  test('paused appointment shows its owner and hides take over on the clinic list', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 12 })
    const otherMammographer = findOtherMammographer()
    const ownerName = `${users[0].firstName} ${users[0].lastName}`
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`
    const row = page.locator(`tr[data-fragment-id="${appointment.id}"]`)

    await pinSettings(page, handOverSettings)
    await page.goto(`${appointmentUrl}/start`)
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()
    await page.request.post(`${appointmentUrl}/exit-appointment-answer`, {
      form: { _exitAction: 'save' }
    })

    // Owner sees who paused it and Resume on the clinic list
    await page.goto(`/clinics/${clinic.id}/all`)
    await expect(row).toContainText(`by ${ownerName}`)
    await expect(row.getByRole('button', { name: /Resume/ })).toBeVisible()

    // Another mammographer sees who paused it, but no action button on the clinic list
    await page.goto(
      `/clinics/${clinic.id}/all?currentUserId=${otherMammographer.id}`
    )
    await expect(row).toContainText(`by ${ownerName}`)
    await expect(
      row.getByRole('button', { name: /Take over|Resume/ })
    ).toHaveCount(0)

    // On the appointment page, they see who paused it and Take over with a warning button
    await page.goto(`${appointmentUrl}/appointment`)
    await expect(
      page.getByText(`This appointment was paused by ${ownerName} at`)
    ).toBeVisible()
    const takeOverModal = await clickToOpenModal(page, 'Take over')
    await expect(
      takeOverModal.getByRole('button', { name: /Take over/ })
    ).toHaveClass(/nhsuk-button--warning/)
  })

  test('review medical information omits taking images, and completed steps advance to the latest section', async ({
    page
  }) => {
    const { clinic, appointment } = findTodayAppointment({ index: 13 })
    const appointmentUrl = `/clinics/${clinic.id}/appointments/${appointment.id}`

    await pinSettings(page, {
      ...appointmentSettings,
      'settings[appointment][imageStreaming][enabled]': 'false'
    })
    await page.goto(`${appointmentUrl}/start`)
    await page.getByRole('button', { name: 'Confirm identity' }).first().click()

    await expect(
      page.getByRole('heading', { name: 'Review medical information' })
    ).toBeVisible()
    await expect(page.getByText('Taking images:')).toHaveCount(0)

    // Authorise imaging to reach Take mammogram images
    await page
      .getByRole('button', { name: 'Complete all and authorise imaging' })
      .first()
      .click()
    await expect(page).toHaveURL(/\/take-images/)

    // Going back to Confirm identity offers to jump straight to the latest section
    await page
      .locator('.app-workflow-side-nav')
      .getByRole('link', { name: /Confirm identity/ })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Confirm identity' })
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Go to take mammogram images' })
      .first()
      .click()
    await expect(page).toHaveURL(/\/take-images/)
  })
})
