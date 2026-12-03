// app/lib/generators/generation-options.js

// Options for generating seed data, chosen in the Clinics section of /settings
// and stored in settings.generation. Session values are strings from the form,
// so the generator reads them through normaliseGenerationOptions, which falls
// back to the defaults for anything missing or invalid.

const _ = require('lodash')
const dayjs = require('dayjs')
const config = require('../../config')
const breastScreeningUnits = require('../../data/breast-screening-units')

const CLINIC_STATES = ['as-now', 'not-started', 'finished']
// The most people in one of today's screening slots. 1 is no overbooking and
// 2 is the standard amount.
const MAX_PEOPLE_PER_SLOT_OPTIONS = ['1', '2', '3', '4', '5']
const SESSION_NAMES = ['morning', 'afternoon']
const SLOT_DURATION_RANGE = { min: 4, max: 30 }
// Bookings in today's screening clinics as a percentage of their slots. The
// most that fit is 100 times the most people in a slot.
const BOOKING_PERCENT_RANGE = {
  min: 0,
  max: 100 * Number(MAX_PEOPLE_PER_SLOT_OPTIONS.at(-1))
}

// The default morning and afternoon clinic times come from the breast
// screening unit's split day pattern
const [defaultMorningSession, defaultAfternoonSession] =
  breastScreeningUnits[0].sessionPatterns.find(
    (pattern) => pattern.type === 'paired'
  ).sessions

// Form values, as stored in the session
const GENERATION_SETTINGS_DEFAULTS = {
  seed: config.generation.seed,
  clinicTime: config.clinics.simulatedTime,
  // By position in today's clinics, in the order they are generated. Clinics
  // without a state are 'as-now'.
  todaysClinicStates: [],
  slotDurationMinutes: String(config.clinics.slotDurationMinutes),
  maxPeoplePerSlot: '2',
  bookingPercent: String(config.generation.todaysBookingPercent),
  didNotAttendPercent: String(config.generation.todaysDidNotAttendPercent),
  includeTestParticipants: 'true',
  // Blank uses the seed data profile's rate
  specialAppointmentPercent: '',
  appointmentNotePercent: '',
  sessionTimes: {
    morning: { ...defaultMorningSession },
    afternoon: { ...defaultAfternoonSession }
  }
}

/**
 * Fill in any generation settings missing from the session, such as those
 * added since the session started, keeping the values already chosen.
 *
 * @param {object} settings - data.settings from the session
 * @returns {object} settings.generation, filled in
 */
const ensureGenerationSettings = (settings) => {
  settings.generation = _.defaultsDeep(
    settings.generation || {},
    _.cloneDeep(GENERATION_SETTINGS_DEFAULTS)
  )
  return settings.generation
}

/**
 * Whether a clinic time is a valid 24-hour time, such as "10:30" or "9:05".
 *
 * @param {string} value - Time to check
 * @returns {boolean} True if valid
 */
const isValidClinicTime = (value) =>
  typeof value === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(value.trim())

/**
 * Format a valid clinic time as "HH:mm", so "9:05" becomes "09:05".
 *
 * @param {string} value - Valid 24-hour time
 * @returns {string} Time as "HH:mm"
 */
const formatClinicTime = (value) =>
  dayjs(`2000-01-01T${value.trim().padStart(5, '0')}`).format('HH:mm')

/**
 * Whether a setting is a whole number within a range.
 *
 * @param {string|number} value - Value from the form
 * @param {object} range - min and max, inclusive
 * @returns {boolean} True if a whole number from min to max
 */
const isWholeNumberInRange = (value, { min, max }) => {
  const text = String(value ?? '').trim()
  const number = Number(text)
  return /^\d+$/.test(text) && number >= min && number <= max
}

/**
 * Whether a slot duration is a whole number of minutes from 4 to 30.
 *
 * @param {string} value - Minutes from the form
 * @returns {boolean} True if valid
 */
const isValidSlotDuration = (value) =>
  isWholeNumberInRange(value, SLOT_DURATION_RANGE)

/**
 * Whether a booking percentage is a whole number from 0 to 500.
 *
 * @param {string} value - Percentage from the form
 * @returns {boolean} True if valid
 */
const isValidBookingPercent = (value) =>
  isWholeNumberInRange(value, BOOKING_PERCENT_RANGE)

/**
 * Whether a percentage setting is blank or a number from 0 to 100.
 *
 * @param {string} value - Percentage from the form
 * @returns {boolean} True if blank or valid
 */
const isValidOptionalPercent = (value) => {
  const text = String(value ?? '').trim()
  if (text === '') {
    return true
  }
  const number = Number(text)
  return !Number.isNaN(number) && number >= 0 && number <= 100
}

/**
 * Whether a percentage setting is a number from 0 to 100, not blank.
 *
 * @param {string} value - Percentage from the form
 * @returns {boolean} True if valid
 */
const isValidPercent = (value) =>
  String(value ?? '').trim() !== '' && isValidOptionalPercent(value)

/**
 * Turn a percentage setting into a probability, or null if blank or invalid.
 *
 * @param {string} value - Percentage from the form
 * @returns {number|null} Probability from 0 to 1, or null
 */
const percentToProbability = (value) => {
  const text = String(value ?? '').trim()
  return text !== '' && isValidOptionalPercent(text) ? Number(text) / 100 : null
}

/**
 * Whether a session's start and end are valid times with the end after the
 * start.
 *
 * @param {object} [session] - Session with startTime and endTime
 * @returns {boolean} True if valid
 */
const isValidSessionTimes = (session) =>
  isValidClinicTime(session?.startTime) &&
  isValidClinicTime(session?.endTime) &&
  formatClinicTime(session.endTime) > formatClinicTime(session.startTime)

/**
 * Whether a session is long enough for at least one slot.
 *
 * @param {object} session - Valid session with startTime and endTime
 * @param {number|string} slotDurationMinutes - Valid slot length
 * @returns {boolean} True if one slot fits
 */
const isSessionLongEnoughForSlot = (session, slotDurationMinutes) => {
  const toMinutes = (time) => {
    const [hours, minutes] = formatClinicTime(time).split(':').map(Number)
    return hours * 60 + minutes
  }
  return (
    toMinutes(session.endTime) - toMinutes(session.startTime) >=
    Number(slotDurationMinutes)
  )
}

/**
 * Turn the generation settings from the session into the options the
 * generator uses, falling back to the defaults for anything missing or invalid.
 *
 * @param {object} [settings] - settings.generation from the session
 * @returns {object} Options with seed, clinicTime, todaysClinicStates,
 *   slotDurationMinutes, maxPeoplePerSlot and bookingPercent (numbers),
 *   didNotAttendProbability (a number),
 *   includeTestParticipants, specialAppointmentProbability and
 *   appointmentNoteProbability (null to use the seed data profile's rate) and
 *   sessionTimes (morning and afternoon)
 */
const normaliseGenerationOptions = (settings = {}) => {
  const defaults = GENERATION_SETTINGS_DEFAULTS
  const seed = String(settings.seed ?? '').trim() || defaults.seed

  const clinicTime = isValidClinicTime(settings.clinicTime)
    ? formatClinicTime(settings.clinicTime)
    : defaults.clinicTime

  // From a form these can arrive as an array or as an object keyed by index
  const rawStates = settings.todaysClinicStates ?? defaults.todaysClinicStates
  const todaysClinicStates = (
    Array.isArray(rawStates) ? rawStates : Object.values(rawStates || {})
  ).map((state) => (CLINIC_STATES.includes(state) ? state : 'as-now'))

  const maxPeoplePerSlot = Number(
    MAX_PEOPLE_PER_SLOT_OPTIONS.includes(String(settings.maxPeoplePerSlot))
      ? settings.maxPeoplePerSlot
      : defaults.maxPeoplePerSlot
  )

  const slotDurationMinutes = Number(
    isValidSlotDuration(settings.slotDurationMinutes)
      ? String(settings.slotDurationMinutes).trim()
      : defaults.slotDurationMinutes
  )

  const bookingPercent = Number(
    isValidBookingPercent(settings.bookingPercent)
      ? String(settings.bookingPercent).trim()
      : defaults.bookingPercent
  )

  const includeTestParticipants =
    String(
      settings.includeTestParticipants ?? defaults.includeTestParticipants
    ) !== 'false'

  const sessionTimes = Object.fromEntries(
    SESSION_NAMES.map((sessionName) => {
      const session = settings.sessionTimes?.[sessionName]
      return [
        sessionName,
        isValidSessionTimes(session)
          ? {
              startTime: formatClinicTime(session.startTime),
              endTime: formatClinicTime(session.endTime)
            }
          : { ...defaults.sessionTimes[sessionName] }
      ]
    })
  )

  return {
    seed,
    clinicTime,
    todaysClinicStates,
    slotDurationMinutes,
    maxPeoplePerSlot,
    bookingPercent,
    didNotAttendProbability:
      percentToProbability(settings.didNotAttendPercent) ??
      percentToProbability(defaults.didNotAttendPercent),
    includeTestParticipants,
    specialAppointmentProbability: percentToProbability(
      settings.specialAppointmentPercent
    ),
    appointmentNoteProbability: percentToProbability(
      settings.appointmentNotePercent
    ),
    sessionTimes
  }
}

/**
 * The seed data profile with the special appointment and appointment note
 * rates from the generation options in place of the profile's own.
 *
 * @param {object} seedDataProfile - Seed data profile
 * @param {object} options - Normalised generation options
 * @returns {object} Profile with the rates applied
 */
const applyGenerationRates = (seedDataProfile, options) => ({
  ...seedDataProfile,
  specialAppointment: {
    ...seedDataProfile.specialAppointment,
    ...(options.specialAppointmentProbability !== null && {
      probability: options.specialAppointmentProbability
    })
  },
  appointmentNotes: {
    ...seedDataProfile.appointmentNotes,
    ...(options.appointmentNoteProbability !== null && {
      probability: options.appointmentNoteProbability
    })
  }
})

/**
 * The state chosen for one of today's clinics: 'as-now' (statuses follow the
 * clinic time), 'not-started' (everyone is scheduled) or 'finished' (the end
 * of the day, ready to close).
 *
 * @param {object} options - Normalised generation options
 * @param {number} index - Position in today's clinics, in generation order
 * @returns {string} 'as-now', 'not-started' or 'finished'
 */
const getTodaysClinicState = (options, index) =>
  options.todaysClinicStates[index] || 'as-now'

/**
 * The clinic time as a date and time today, for comparing slot times with.
 *
 * @param {string} clinicTime - 24-hour time, such as "10:30"
 * @returns {object} dayjs instance for today at the clinic time
 */
const getClinicTimeToday = (clinicTime) => {
  const [hours, minutes] = clinicTime.split(':')
  return dayjs()
    .hour(parseInt(hours, 10))
    .minute(parseInt(minutes, 10))
    .second(0)
    .millisecond(0)
}

module.exports = {
  CLINIC_STATES,
  MAX_PEOPLE_PER_SLOT_OPTIONS,
  GENERATION_SETTINGS_DEFAULTS,
  SESSION_NAMES,
  SLOT_DURATION_RANGE,
  BOOKING_PERCENT_RANGE,
  ensureGenerationSettings,
  isValidClinicTime,
  isValidSlotDuration,
  isValidBookingPercent,
  isValidOptionalPercent,
  isValidPercent,
  isValidSessionTimes,
  isSessionLongEnoughForSlot,
  normaliseGenerationOptions,
  applyGenerationRates,
  getTodaysClinicState,
  getClinicTimeToday
}
