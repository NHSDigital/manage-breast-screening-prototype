// app/routes/settings.js

const { regenerateData } = require('../lib/utils/regenerate-data')
const {
  CUSTOM_SEED_DATA_PROFILE,
  DEFAULT_SEED_DATA_PROFILE,
  ensureSeedProfilesState,
  getSeedDataProfileFromState,
  mergeDeep
} = require('../lib/generators/seed-profiles')
const {
  BOOKING_PERCENT_RANGE,
  GENERATION_SETTINGS_DEFAULTS,
  SESSION_NAMES,
  SLOT_DURATION_RANGE,
  ensureGenerationSettings,
  isValidBookingPercent,
  isValidClinicTime,
  isValidOptionalPercent,
  isValidPercent,
  isValidSessionTimes,
  isSessionLongEnoughForSlot,
  isValidSlotDuration
} = require('../lib/generators/generation-options')

const parsePercentageAsProbability = (value, fallbackProbability) => {
  const parsed = Number(value)
  const fallbackPercentage = Number(fallbackProbability) * 100

  if (Number.isNaN(parsed)) {
    return Number.isNaN(fallbackPercentage) ? 0 : fallbackPercentage / 100
  }

  if (parsed < 0) {
    return 0
  }

  if (parsed > 100) {
    return 1
  }

  return parsed / 100
}

const convertPercentageOverrides = (overrides, fallbackProfile) => {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return parsePercentageAsProbability(overrides, fallbackProfile)
  }

  return Object.keys(overrides).reduce((result, key) => {
    result[key] = convertPercentageOverrides(
      overrides[key],
      fallbackProfile?.[key]
    )

    return result
  }, {})
}

const getCustomOverridesFromForm = (form = {}, fallbackProfile = {}) => {
  const rawOverrides = {
    reads: form.reads,
    medicalInformation: form.medicalInformation,
    specialAppointment: form.specialAppointment,
    previousMammograms: form.previousMammograms,
    mammogram: form.mammogram,
    imageSetSelection: form.imageSetSelection
  }

  const converted = convertPercentageOverrides(rawOverrides, {
    reads: fallbackProfile.reads,
    medicalInformation: fallbackProfile.medicalInformation,
    specialAppointment: fallbackProfile.specialAppointment,
    previousMammograms: fallbackProfile.previousMammograms,
    mammogram: fallbackProfile.mammogram,
    imageSetSelection: fallbackProfile.imageSetSelection
  })

  // reading.backlogLimit is a plain integer (not a probability), so handle separately
  const readingForm = form.reading || {}
  const rawLimit = readingForm.backlogLimit
  const parsedLimit =
    rawLimit === '' || rawLimit === undefined || rawLimit === null
      ? null
      : Number(rawLimit)

  converted.reading = {
    backlogLimit: Number.isNaN(parsedLimit) ? null : parsedLimit,
    backlogPartialReadRatio: parsePercentageAsProbability(
      readingForm.backlogPartialReadRatio,
      fallbackProfile?.reading?.backlogPartialReadRatio
    )
  }

  return converted
}

module.exports = (router) => {
  // Ensure any POST to settings resolves to a GET render
  router.post('/settings', (req, res) => {
    return res.redirect(303, '/settings')
  })

  // Sessions keep the settings they started with, so fill in generation
  // settings added since then before the page shows them
  router.get('/settings', (req, res, next) => {
    if (!req.session.data.settings) {
      req.session.data.settings = {}
    }
    ensureGenerationSettings(req.session.data.settings)
    res.locals.generationDefaults = GENERATION_SETTINGS_DEFAULTS
    next()
  })

  router.get('/settings/seed-profiles/custom', (req, res) => {
    if (!req.session.data.settings) {
      req.session.data.settings = {}
    }

    const seedProfiles = ensureSeedProfilesState(req.session.data.settings)
    const requestedBaseProfileKey =
      typeof req.query?.baseProfile === 'string' ? req.query.baseProfile : null
    const generatedProfileKey =
      req.session.data?.generationInfo?.seedDataProfile
    const hasValidRequestedProfile =
      requestedBaseProfileKey && seedProfiles.profiles[requestedBaseProfileKey]
    const hasValidGeneratedProfile =
      generatedProfileKey && seedProfiles.profiles[generatedProfileKey]
    const baseProfileKey = hasValidRequestedProfile
      ? requestedBaseProfileKey
      : hasValidGeneratedProfile
        ? generatedProfileKey
        : seedProfiles.customBaseKey || DEFAULT_SEED_DATA_PROFILE
    const formProfileKey = baseProfileKey
    const customFormProfile = getSeedDataProfileFromState(
      seedProfiles,
      formProfileKey
    )

    return res.render('settings/seed-profiles/custom', {
      customBaseProfileKey: baseProfileKey,
      customFormProfile
    })
  })

  router.post('/settings/seed-profiles/custom', (req, res) => {
    if (!req.session.data.settings) {
      req.session.data.settings = {}
    }

    const seedProfiles = ensureSeedProfilesState(req.session.data.settings)
    const customForm = seedProfiles.customForm || {}
    // The pressed button's value, so read from this request, not the session
    const submitAction = req.body?.settings?.seedProfiles?.customForm?.action
    const requestedBaseKey = customForm.baseKey || seedProfiles.customBaseKey
    const baseProfileKey = seedProfiles.profiles[requestedBaseKey]
      ? requestedBaseKey
      : DEFAULT_SEED_DATA_PROFILE
    const baseProfile = getSeedDataProfileFromState(
      seedProfiles,
      baseProfileKey
    )
    const customOverrides = getCustomOverridesFromForm(customForm, baseProfile)
    const customProfile = {
      ...mergeDeep(baseProfile, customOverrides),
      key: CUSTOM_SEED_DATA_PROFILE,
      label: 'Custom'
    }

    seedProfiles.customBaseKey = baseProfileKey
    seedProfiles.selectedKey = CUSTOM_SEED_DATA_PROFILE
    seedProfiles.profiles[CUSTOM_SEED_DATA_PROFILE] = customProfile

    if (submitAction === 'save-and-regenerate') {
      regenerateData(req, {
        seedDataProfile: CUSTOM_SEED_DATA_PROFILE
      })
        .then(() => {
          req.flash('success', 'Custom profile saved and data regenerated')
          return res.redirect(303, '/settings')
        })
        .catch((err) => {
          console.error('Error regenerating data from custom profile:', err)
          req.flash('error', {
            text: 'Custom profile saved but data regeneration failed'
          })
          return res.redirect(303, '/settings/seed-profiles/custom')
        })

      return
    }

    req.flash('success', 'Custom profile updated')

    return res.redirect(303, '/settings/seed-profiles/custom')
  })

  // Handle regenerate data action
  router.post('/settings/regenerate', async (req, res) => {
    // Checks values that would break generation or that need an answer
    const generation = req.session.data.settings?.generation || {}
    const errors = []
    if (!isValidClinicTime(generation.clinicTime)) {
      errors.push({
        text: 'Enter a clinic time in 24-hour format, for example 10:30',
        name: 'settings[generation][clinicTime]',
        href: '#generationClinicTime'
      })
    }
    const sessionTimeFields = {
      morning: {
        startId: 'generationMorningStart',
        endId: 'generationMorningEnd'
      },
      afternoon: {
        startId: 'generationAfternoonStart',
        endId: 'generationAfternoonEnd'
      }
    }
    SESSION_NAMES.forEach((sessionName) => {
      const session = generation.sessionTimes?.[sessionName] || {}
      const { startId, endId } = sessionTimeFields[sessionName]
      const fieldName = (time) =>
        `settings[generation][sessionTimes][${sessionName}][${time}]`
      if (!isValidClinicTime(session.startTime)) {
        errors.push({
          text: `Enter a ${sessionName} start time in 24-hour format, for example 09:00`,
          name: fieldName('startTime'),
          href: `#${startId}`
        })
      }
      if (!isValidClinicTime(session.endTime)) {
        errors.push({
          text: `Enter a ${sessionName} end time in 24-hour format, for example 12:00`,
          name: fieldName('endTime'),
          href: `#${endId}`
        })
      } else if (
        isValidClinicTime(session.startTime) &&
        !isValidSessionTimes(session)
      ) {
        errors.push({
          text: `The ${sessionName} end time must be after the start time`,
          name: fieldName('endTime'),
          href: `#${endId}`
        })
      }
    })
    if (!isValidSlotDuration(generation.slotDurationMinutes)) {
      errors.push({
        text: `Enter a slot length from ${SLOT_DURATION_RANGE.min} to ${SLOT_DURATION_RANGE.max} minutes`,
        name: 'settings[generation][slotDurationMinutes]',
        href: '#generationSlotDurationMinutes'
      })
    } else {
      const tooShortSessions = SESSION_NAMES.filter((sessionName) => {
        const session = generation.sessionTimes?.[sessionName]
        return (
          isValidSessionTimes(session) &&
          !isSessionLongEnoughForSlot(session, generation.slotDurationMinutes)
        )
      })
      if (tooShortSessions.length) {
        errors.push({
          text: `The ${tooShortSessions.join(' and ')} clinics must be at least one slot long`,
          name: 'settings[generation][slotDurationMinutes]',
          href: '#generationSlotDurationMinutes'
        })
      }
    }
    if (!isValidBookingPercent(generation.bookingPercent)) {
      errors.push({
        text: `Enter bookings as a whole number percentage from ${BOOKING_PERCENT_RANGE.min} to ${BOOKING_PERCENT_RANGE.max}`,
        name: 'settings[generation][bookingPercent]',
        href: '#generationBookingPercent'
      })
    }
    if (!isValidPercent(generation.didNotAttendPercent)) {
      errors.push({
        text: 'Enter a percentage of people who did not attend from 0 to 100',
        name: 'settings[generation][didNotAttendPercent]',
        href: '#generationDidNotAttendPercent'
      })
    }
    const percentFields = [
      {
        field: 'specialAppointmentPercent',
        id: 'generationSpecialAppointmentPercent',
        description: 'special appointments'
      },
      {
        field: 'appointmentNotePercent',
        id: 'generationAppointmentNotePercent',
        description: 'appointment notes'
      }
    ]
    percentFields.forEach(({ field, id, description }) => {
      if (!isValidOptionalPercent(generation[field])) {
        errors.push({
          text: `Enter a percentage of ${description} from 0 to 100, or leave it blank`,
          name: `settings[generation][${field}]`,
          href: `#${id}`
        })
      }
    })
    if (errors.length) {
      req.flash('error', errors)
      return res.redirect(303, '/settings#clinics')
    }

    try {
      if (!req.session.data.settings) {
        req.session.data.settings = {}
      }

      // The chosen profile is already in seedProfiles.selectedKey, stored from the form
      const seedProfiles = ensureSeedProfilesState(req.session.data.settings)

      await regenerateData(req, {
        seedDataProfile: seedProfiles.selectedKey
      })

      req.flash('success', 'Data regenerated successfully')
    } catch (err) {
      console.error('Error regenerating data:', err)
      req.flash('error', { text: 'Error regenerating data' })
    }
    return res.redirect(303, '/settings')
  })

  // Apply v1 reading mode preset
  router.get('/settings/presets/v1', (req, res) => {
    if (!req.session.data.settings) {
      req.session.data.settings = {}
    }
    if (!req.session.data.settings.reading) {
      req.session.data.settings.reading = {}
    }

    req.session.data.settings.modalForms = 'false'
    req.session.data.settings.reading.secondReaderComparison = 'off'
    req.session.data.settings.reading.annotationsMode = 'without-images'
    req.session.data.settings.reading.confirmNormal = 'false'
    req.session.data.settings.reading.confirmNormalWithDetails = 'false'
    req.session.data.settings.reading.confirmTechnicalRecall = 'false'
    req.session.data.settings.reading.confirmRecallForAssessment = 'true'

    req.flash('success', 'Image reading v1 mode enabled')
    return res.redirect('/settings')
  })
}
