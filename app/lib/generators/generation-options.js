// app/lib/generators/generation-options.js

// Options for generating seed data, chosen in the Clinics section of /settings
// and stored in settings.generation. Session values are strings from the form,
// so the generator reads them through normaliseGenerationOptions, which falls
// back to the defaults for anything missing or invalid.

const dayjs = require('dayjs')
const config = require('../../config')

const CLINIC_STATES = ['as-now', 'not-started', 'finished']
// The most people in one of today's screening slots. 1 is no overbooking and
// 2 is the standard amount.
const MAX_PEOPLE_PER_SLOT_OPTIONS = ['1', '2', '3', '4', '5']

// Form values, as stored in the session
const GENERATION_SETTINGS_DEFAULTS = {
  seed: config.generation.seed,
  clinicTime: config.clinics.simulatedTime,
  // By position in today's clinics, in the order they are generated. Clinics
  // without a state are 'as-now'.
  todaysClinicStates: [],
  maxPeoplePerSlot: '2',
  includeTestParticipants: 'true'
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
 * Turn the generation settings from the session into the options the
 * generator uses, falling back to the defaults for anything missing or invalid.
 *
 * @param {object} [settings] - settings.generation from the session
 * @returns {object} Options with seed, clinicTime, todaysClinicStates,
 *   maxPeoplePerSlot (a number) and includeTestParticipants
 */
const normaliseGenerationOptions = (settings = {}) => {
  const defaults = GENERATION_SETTINGS_DEFAULTS
  const seed = String(settings.seed ?? '').trim() || defaults.seed

  const clinicTime = isValidClinicTime(settings.clinicTime)
    ? dayjs(`2000-01-01T${settings.clinicTime.trim().padStart(5, '0')}`).format(
        'HH:mm'
      )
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

  const includeTestParticipants =
    String(
      settings.includeTestParticipants ?? defaults.includeTestParticipants
    ) !== 'false'

  return {
    seed,
    clinicTime,
    todaysClinicStates,
    maxPeoplePerSlot,
    includeTestParticipants
  }
}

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
  isValidClinicTime,
  normaliseGenerationOptions,
  getTodaysClinicState,
  getClinicTimeToday
}
