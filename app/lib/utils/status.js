// app/lib/utils/status.js

const dayjs = require('dayjs')
const config = require('../../config')
const { getAppointmentOwnerId } = require('./roles-and-permissions')
let simulatedClockStartedAt = Date.now()

/**
 * Define status groups for easier checking
 *
 * @type {object}
 */
const STATUS_GROUPS = {
  not_started: ['scheduled', 'checked_in'],
  completed: ['complete', 'partially_screened'],
  final: [
    'complete',
    'partially_screened',
    'did_not_attend',
    'attended_not_screened',
    'cancelled',
    'rescheduled'
  ],
  // Final statuses for seed data generation - excludes rescheduled which is user-initiated only
  final_seed_data: [
    'complete',
    'partially_screened',
    'did_not_attend',
    'attended_not_screened',
    'cancelled'
  ],
  active: ['scheduled', 'checked_in', 'in_progress', 'paused', 'waiting'],
  eligible_for_reading: ['complete', 'partially_screened']
}

/**
 * Check if a status belongs to a specific group
 *
 * @param {string} status - The status to check
 * @param {string} group - The group to check against
 * @returns {boolean} Whether the status belongs to the group
 */
const isStatusInGroup = (status, group) => {
  if (!STATUS_GROUPS[group]) return false
  return STATUS_GROUPS[group].includes(status)
}

/**
 * Get status from either a status string or appointment object
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {string|null} The status or null if invalid
 */
const getStatus = (input) => {
  if (!input) return null
  if (typeof input === 'string') return input
  return input.status || null
}

/**
 * Check if a status represents a not started appointment
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is not started
 */
const hasNotStarted = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return isStatusInGroup(status, 'not_started')
}

/**
 * Check if a status represents a completed appointment
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is completed
 */
const isCompleted = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return isStatusInGroup(status, 'completed')
}

/**
 * Check if a status represents an in-progress appointment (includes paused
 * and waiting)
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is in progress, paused or waiting
 */
const isInProgress = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return ['in_progress', 'paused', 'waiting'].includes(status)
}

/**
 * Check if a status represents a paused appointment
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is paused
 */
const isPaused = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return status === 'paused'
}

/**
 * Check if a status represents an appointment handed over and waiting for
 * the next mammographer to pick it up. Nobody owns it while it waits.
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is waiting
 */
const isWaiting = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return status === 'waiting'
}

/**
 * Check if a status represents an in-progress appointment that is not paused
 * or waiting
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is in progress but not paused or waiting
 */
const isInProgressNotPaused = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return status === 'in_progress'
}

/**
 * Check if a status represents a final state
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is final
 */
const isFinal = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return isStatusInGroup(status, 'final')
}

/**
 * Check if a status represents an active appointment
 *
 * @param {string | object} input - Status string or appointment object
 * @returns {boolean} Whether the status is active
 */
const isActive = (input) => {
  const status = getStatus(input)
  if (!status) return false
  return isStatusInGroup(status, 'active')
}

/**
 * Check if an appointment is in the appointment workflow for the current user
 *
 * @param {object} appointment - Appointment to check
 * @param {object | string} currentUser - User object with id property, or user id string directly
 * @returns {boolean} Whether the appointment is in the appointment workflow for this user
 */
const isAppointmentWorkflow = function (appointment, currentUser) {
  if (!appointment) return false

  // Get currentUser from context if not provided
  currentUser = currentUser || this?.ctx?.data?.currentUser

  const ownerId = getAppointmentOwnerId(appointment)
  if (!currentUser || !ownerId) {
    console.log(
      `User or appointment not found: currentuser: ${currentUser?.id || currentUser}, owner: ${ownerId}`
    )
    return false
  }

  // Extract user ID whether currentUser is object or string
  const currentUserId =
    typeof currentUser === 'string' ? currentUser : currentUser.id
  if (!currentUserId) return false

  // Check if appointment is in progress (not paused) and owned by current user
  const appointmentInProgressNotPaused = isInProgressNotPaused(appointment)

  return appointmentInProgressNotPaused && ownerId === currentUserId
}

const APPOINTMENT_WORKFLOW_STEPS = [
  { id: 'confirm-identity', label: 'Confirm identity' },
  { id: 'review-medical-information', label: 'Review medical information' },
  { id: 'take-images', label: 'Take mammogram images' },
  { id: 'check-information', label: 'Check information' }
]

/**
 * Get the steps of the appointment workflow, in order
 *
 * @returns {Array<object>} Steps, each with an id (its page) and a label
 * @example
 * {% for step in getAppointmentWorkflowSteps() %}
 */
const getAppointmentWorkflowSteps = () => APPOINTMENT_WORKFLOW_STEPS

/**
 * Get the first workflow step an appointment hasn't completed, which is
 * where whoever picks it up carries on
 *
 * @param {object} appointment - Appointment object
 * @returns {object} Step with an id and a label; the last step if all are complete
 * @example
 * Next step: {{ (appointment | getAppointmentNextWorkflowStep).label | lower }}
 */
const getAppointmentNextWorkflowStep = (appointment) => {
  const workflowStatus = appointment?.workflowStatus || {}
  return (
    APPOINTMENT_WORKFLOW_STEPS.find(
      (step) => workflowStatus[step.id] !== 'completed'
    ) || APPOINTMENT_WORKFLOW_STEPS.at(-1)
  )
}

/**
 * Check if a status indicates reading is eligible
 *
 * @param {string | object} appointment - Status string or appointment object
 * @returns {boolean} Whether reading is needed
 */
const eligibleForReading = (appointment) => {
  const status = getStatus(appointment)
  if (!status) return false
  const cutoffDate = dayjs().subtract(30, 'days').startOf('day')
  return (
    isStatusInGroup(status, 'eligible_for_reading') &&
    dayjs(appointment.timing.startTime).isAfter(cutoffDate)
  )
}

// How statuses are shown, one vocabulary per entity. Each entry gives the
// tag colour and (where the label differs from sentence-cased words) the
// label. Callers can name the vocabulary (toTag's vocabulary option, or the
// second argument to the getters); without one, DEFAULT_VOCABULARY_ORDER
// below decides which vocabulary wins a shared key.
//
// Keys are matched against snake_cased tag text as well as status keys -
// the toTag filter tries the raw status first, then snakeCase(status), so
// `"Not read" | toTag` reaches 'not_read' here. Check both forms before
// treating an entry as unused.
const STATUS_TAGS = {
  appointment: {
    scheduled: { label: 'Scheduled', colour: 'blue' },
    checked_in: { label: 'Checked in', colour: '' }, // no colour will get solid dark blue
    in_progress: { label: 'In progress', colour: 'aqua-green' },
    paused: { label: 'Paused', colour: 'orange' },
    waiting: { label: 'Waiting', colour: 'purple' },
    complete: { label: 'Screened', colour: 'green' },
    partially_screened: { label: 'Partially screened', colour: 'orange' },
    did_not_attend: { label: 'Did not attend', colour: 'red' },
    attended_not_screened: { label: 'Attended not screened', colour: 'red' },
    cancelled: { label: 'Cancelled', colour: 'red' },
    rescheduled: { label: 'Reschedule requested', colour: 'red' }
  },
  clinic: {
    scheduled: { colour: 'blue' },
    in_progress: { colour: 'blue' },
    closed: { colour: 'grey' }
  },
  // Image reading results and outcomes. Colour lanes: the warm clinical
  // colours (green/orange/red) belong to opinions and outcomes alone -
  // process states and flags stay out of them so a scan for colour reads
  // as a scan for clinical results.
  opinion: {
    normal: { colour: 'green' },
    recall_for_assessment: { label: 'Recall for assessment', colour: 'red' },
    technical_recall: { label: 'Technical recall', colour: 'orange' },
    clinical_recall: { label: 'Clinical recall', colour: 'yellow' },
    abnormal: { label: 'Abnormal', colour: 'red' },
    arbitration: { colour: 'purple' }
  },
  // Reading journey state - mostly derived, reached via snake-cased tag text.
  // Process lane: grey while waiting, blue while in progress, purple for
  // arbitration, white for null states, green once done.
  readingState: {
    // Reading case states (READING_CASE_STATES in reading-cases.js) - where one
    // set of images has got to. The entries below them are the older
    // appointment- and group-level vocabulary.
    awaiting_first_read: { label: 'Awaiting 1st read', colour: 'grey' },
    awaiting_second_read: { label: 'Awaiting 2nd read', colour: 'grey' },
    awaiting_finalisation: {
      label: 'Awaiting finalisation',
      colour: 'grey'
    },
    awaiting_arbitration: { label: 'Awaiting arbitration', colour: 'purple' },
    in_arbitration: { label: 'In arbitration', colour: 'purple' },
    concluded: { label: 'Concluded', colour: 'green' },
    not_started: { colour: 'grey' },
    skipped: { colour: 'grey' },
    previously_skipped: { colour: 'grey' },
    not_read: { colour: 'white' },
    not_arbitrated: { colour: 'white' },
    complete: { colour: 'green' },
    partial_first_read: { colour: 'blue' },
    first_read_complete: { colour: 'blue' },
    partial_second_read: { colour: 'blue' },
    mixed_reads: { colour: 'blue' },
    no_appointments: { colour: 'grey' },
    first_read: { colour: 'blue' },
    second_read: { colour: 'blue' }
  },
  // External prior mammogram request tracking (episode.priors)
  priorsRequest: {
    not_requested: { label: 'Not requested', colour: 'white' },
    pending: { label: 'Priors required', colour: 'yellow' },
    requested: { label: 'Requested', colour: 'yellow' },
    received: { label: 'Received', colour: 'green' },
    not_available: { label: 'Not available', colour: 'grey' },
    not_needed: { label: 'Not needed', colour: 'grey' }
  },
  // Each section on the review medical information page
  // (getMedicalInformationReviewStatus). expandable-sections.js changes the
  // tag in place when a section is reviewed, using the same words and colours
  medicalInformationReview: {
    to_review: { label: 'To review', colour: 'blue' },
    reviewed: { label: 'Reviewed', colour: 'green' },
    review_at_imaging: { label: 'Review at imaging', colour: 'green' }
  },
  // Ad-hoc case tags, reached via snake-cased tag text. Flag lane: yellow
  // means a human needs to look or unblock - the one exception is Urgent,
  // which deliberately keeps red so it shouts.
  misc: {
    has_symptoms: { colour: 'yellow' },
    highlight_to_image_readers: { colour: 'yellow' },
    imperfect: { colour: 'yellow' },
    incomplete: { colour: 'yellow' },
    urgent: { colour: 'red' },
    due_soon: { colour: 'yellow' },
    // Case-level equivalent of priorsRequest.pending - same words and colour,
    // so readers and admin staff see one status rather than two
    priors_required: { colour: 'yellow' },
    awaiting_priors: { colour: 'yellow' },
    // Any open issue (see issues.js), shown wherever the issue's episode or
    // participant is
    has_issue: { label: 'Issue raised', colour: 'yellow' }
  },
  // An issue's own status (getIssueStatus in issues.js). Open shares has_issue's
  // yellow; closed issues are done, whichever way they were closed
  issue: {
    open: { label: 'Open', colour: 'yellow' },
    resolved: { label: 'Resolved', colour: 'green' },
    raised_in_error: { label: 'Raised in error', colour: 'grey' }
  }
}

// Which vocabulary wins a shared key when the caller doesn't name one.
// Mirrors the behaviour of the old single shared map: unhinted 'in_progress'
// and 'complete' read as clinic/reading values, and appointment statuses
// resolve last - appointment call sites should pass the vocabulary.
// priorsRequest is deliberately absent: its unprefixed keys are only
// reachable with an explicit vocabulary, as they were only reachable with
// the old prior_ display prefix before.
const DEFAULT_VOCABULARY_ORDER = [
  'clinic',
  'readingState',
  'opinion',
  'misc',
  'appointment'
]

/**
 * Find a status's display entry, in one vocabulary or across the default
 * search order
 *
 * @param {string} status - The status to look up
 * @param {string} [vocabulary] - Vocabulary to look in (e.g. 'appointment')
 * @returns {object | null} { label?, colour } or null if not found
 */
const findStatusTag = (status, vocabulary = null) => {
  if (!status) return null

  const key = String(status).toLowerCase()

  if (vocabulary) {
    return STATUS_TAGS[vocabulary]?.[key] || null
  }

  for (const name of DEFAULT_VOCABULARY_ORDER) {
    if (STATUS_TAGS[name][key]) return STATUS_TAGS[name][key]
  }
  return null
}

/**
 * Map a status key to its NHS tag colour string
 *
 * @param {string} status - The status to map
 * @param {string} [vocabulary] - Vocabulary to look in (e.g. 'appointment')
 * @returns {string} NHS tag colour (e.g. 'green', 'red', 'orange') or empty string for default blue
 * @example
 * getStatusTagColour('complete', 'appointment') // 'green'
 * getStatusTagColour('did_not_attend') // 'red'
 */
const getStatusTagColour = (status, vocabulary = null) => {
  return findStatusTag(status, vocabulary)?.colour || ''
}

/**
 * Map a status key to its display text
 *
 * @param {string} status - The status to map
 * @param {string} [vocabulary] - Vocabulary to look in (e.g. 'appointment')
 * @returns {string} Human-readable status text, or empty string if unknown
 * @example
 * getStatusText('complete', 'appointment') // 'Screened'
 * getStatusText('did_not_attend') // 'Did not attend'
 */
const getStatusText = (status, vocabulary = null) => {
  return findStatusTag(status, vocabulary)?.label || ''
}

// What needs to happen next to move a reading case on, keyed by case state.
// An awaiting_arbitration case whose reads haven't finalised gets its own
// wording in describeReadingCaseStatus.
const READING_CASE_NEXT_ACTIONS = {
  awaiting_first_read: 'First read',
  awaiting_second_read: 'Second read',
  awaiting_finalisation: 'Finalisation',
  awaiting_arbitration: 'Arbitration',
  in_arbitration: 'Arbitration in progress',
  concluded: null
}

/**
 * The display facts for a reading case's status, composed from the facts
 * getReadingCaseStatus (reading-cases.js) returns. Shared by the case backlog
 * rows and the case view so the two surfaces can't drift apart.
 *
 * The state renders as a tag via the readingState vocabulary; destination is
 * the journey the state alone hides - a finalising case bound for arbitration
 * - and null everywhere else.
 *
 * @param {object} status - { state, finalised, willArbitrate, provisionalOutcome }
 * @returns {{state: string, nextAction: string | null, destination: string | null} | null}
 */
const describeReadingCaseStatus = (status) => {
  if (!status) return null

  const readsStillFinalising =
    status.state === 'awaiting_arbitration' && !status.finalised

  return {
    state: status.state,
    nextAction: readsStillFinalising
      ? 'Finalisation, then arbitration'
      : READING_CASE_NEXT_ACTIONS[status.state] || null,
    destination: readsStillFinalising ? 'then arbitration' : null
  }
}

/**
 * Filter appointments by status category; Remaining includes in-progress, paused and waiting appointments
 *
 * @param {Array} appointments - Appointments to filter
 * @param {string} filter - Category: 'scheduled', 'checked-in', 'in-progress', 'complete', or 'remaining' (scheduled, checked-in, in-progress, paused and waiting appointments)
 * @returns {Array} Filtered appointments
 */
const filterAppointmentsByStatus = (appointments, filter) => {
  switch (filter) {
    case 'scheduled':
      return appointments.filter(
        (appointment) => appointment.status === 'scheduled'
      )
    case 'checked-in':
      return appointments.filter(
        (appointment) => appointment.status === 'checked_in'
      )
    case 'in-progress':
      return appointments.filter((appointment) => isInProgress(appointment))
    case 'complete':
      return appointments.filter((appointment) => isFinal(appointment))
    case 'remaining':
      return appointments.filter(
        (appointment) => hasNotStarted(appointment) || isInProgress(appointment)
      )
    default:
      return appointments
  }
}

/**
 * Check if an appointment is a special appointment
 *
 * @param {object} appointment - Appointment object to check
 * @returns {boolean} Whether the appointment is a special appointment
 */
const isSpecialAppointment = (appointment) => {
  return appointment?.specialAppointment?.supportTypes?.length > 0
}

/**
 * Check if an appointment has an appointment note
 *
 * @param {object} appointment - Appointment object to check
 * @returns {boolean} Whether the appointment has an appointment note
 */
const hasAppointmentNote = (appointment) => {
  return (
    appointment?.appointmentNote &&
    appointment.appointmentNote.trim().length > 0
  )
}

/**
 * Check if an appointment has recorded symptoms
 *
 * @param {object} appointment - Appointment object to check
 * @returns {boolean} Whether the appointment has any symptoms
 */
const hasSymptoms = (appointment) => {
  // symptoms stored at appointment.medicalInformation.symptoms[]
  return (
    appointment?.medicalInformation?.symptoms &&
    appointment.medicalInformation.symptoms.length > 0
  )
}

/**
 * Check if an attended-not-screened appointment has its reasons recorded
 *
 * @param {object} appointment - Appointment object to check
 * @returns {boolean} Whether stopped reasons have been recorded
 */
const hasStoppedDetails = (appointment) => {
  return Boolean(appointment?.appointmentStopped?.stoppedReason?.length)
}

/**
 * When an appointment last moved to a status, taken from its status history.
 *
 * @param {object} appointment - Appointment object to check
 * @param {string} status - Status to look for, such as 'cancelled'
 * @returns {string | null} ISO timestamp of the latest change to it, or null
 * @example
 * {{ appointment | getStatusTime('cancelled') | formatTimeString }}
 */
const getStatusTime = (appointment, status) => {
  const history = appointment?.statusHistory
  if (!history) return null

  const entry = [...history].reverse().find((item) => item.status === status)
  return entry ? entry.timestamp : null
}

/**
 * The timestamp an appointment was checked in, taken from its status history.
 *
 * @param {object} appointment - Appointment object to check
 * @returns {string | null} ISO timestamp of the latest check-in, or null
 */
const getCheckInTime = (appointment) => getStatusTime(appointment, 'checked_in')

/**
 * Whether an appointment that has ended was attended: screened, attended not
 * screened, or started and then rescheduled or cancelled. Attended
 * appointments are numbered by the time they reached their outcome.
 *
 * A reschedule can also follow an attended-not-screened outcome recorded
 * before the screening started.
 *
 * @param {object} appointment - Appointment object to check
 * @returns {boolean} Whether the appointment was attended
 */
const wasAttended = (appointment) => {
  const status = appointment?.status

  if (
    ['complete', 'partially_screened', 'attended_not_screened'].includes(status)
  ) {
    return true
  }

  return (
    ['cancelled', 'rescheduled'].includes(status) &&
    Boolean(
      appointment.attribution?.startedAt ||
      (status === 'rescheduled' &&
        appointment.appointmentStopped?.stoppedReason?.length)
    )
  )
}

/**
 * When an appointment reached its outcome, for the clinic list's Time
 * completed column: when the session ended for an attended appointment (see
 * wasAttended), or when one that never started was cancelled.
 *
 * @param {object} appointment - Appointment object to check
 * @returns {string | null} ISO timestamp, or null for any other status
 */
const getCompletedTime = (appointment) => {
  if (wasAttended(appointment)) {
    return appointment.attribution?.endedAt || null
  }

  if (appointment?.status === 'cancelled') {
    return getStatusTime(appointment, 'cancelled')
  }

  return null
}

/**
 * The simulated clinic clock starts at the clinic time the seed data was
 * generated for (config.clinics.simulatedTime unless changed in /settings)
 * when the app starts or data is regenerated, and advances in real time, so
 * live durations and seed times agree.
 *
 * @returns {object} dayjs instance for the simulated current time
 */
const getSimulatedNow = () => {
  // Required here, as the data store loads after this module
  const clinicTime =
    require('../data-store').state.generationInfo?.clinicTime ||
    config.clinics.simulatedTime
  const [hours, minutes] = clinicTime.split(':')
  return dayjs(simulatedClockStartedAt)
    .hour(parseInt(hours, 10))
    .minute(parseInt(minutes, 10))
    .second(0)
    .millisecond(0)
    .add(Date.now() - simulatedClockStartedAt, 'millisecond')
}

/**
 * Reset the simulated clock when seed data is regenerated.
 *
 * @returns {void}
 */
const resetSimulatedClock = () => {
  simulatedClockStartedAt = Date.now()
}

/**
 * Whole minutes from a timestamp to the prototype's simulated clinic clock.
 *
 * @param {string} timestamp - ISO timestamp
 * @returns {number | null} Whole minutes since, or null if no timestamp
 * @example
 * {{ appointment.attribution.startedAt | getMinutesSince | formatWaitingTime }} ago
 */
const getMinutesSince = (timestamp) => {
  if (!timestamp) return null

  return Math.max(0, getSimulatedNow().diff(dayjs(timestamp), 'minute'))
}

/**
 * A real-time anchor for an elapsed time: real now minus the minutes since the
 * timestamp. The clinic page's elapsed-time script counts up from this, so the
 * "N mins ago" ticks over while the page stays open. Anchored to real now (not
 * the simulated clinic time) precisely so it advances.
 *
 * @param {string} timestamp - ISO timestamp
 * @returns {string | null} ISO timestamp to count up from, or null
 */
const getElapsedSince = (timestamp) => {
  const minutes = getMinutesSince(timestamp)
  if (minutes === null) return null

  return dayjs().subtract(minutes, 'minute').toISOString()
}

/**
 * How long a checked-in participant has been waiting, in whole minutes
 * against the simulated "now" (see getMinutesSince).
 *
 * @param {object} appointment - Appointment object to check
 * @returns {number | null} Whole minutes waited, or null if not checked in
 */
const getWaitingMinutes = (appointment) =>
  getMinutesSince(getCheckInTime(appointment))

/**
 * A real-time anchor for the waiting figure (see getElapsedSince).
 *
 * @param {object} appointment - Appointment object to check
 * @returns {string | null} ISO timestamp to count up from, or null
 */
const getWaitingSince = (appointment) =>
  getElapsedSince(getCheckInTime(appointment))

/**
 * Format an elapsed time, such as a wait or time since screening started, as
 * whole minutes, e.g. "1 min", "75 mins". Always minutes, never hours. The
 * elapsed-time client script ticks it up in the same format.
 *
 * @param {number | null} totalMinutes - Whole minutes elapsed
 * @returns {string} Human-readable duration, or empty string if not a number
 */
const formatWaitingTime = (totalMinutes) => {
  if (typeof totalMinutes !== 'number' || isNaN(totalMinutes)) return ''

  return `${totalMinutes} min${totalMinutes === 1 ? '' : 's'}`
}

module.exports = {
  hasNotStarted,
  isCompleted,
  isInProgress,
  isPaused,
  isWaiting,
  isInProgressNotPaused,
  getAppointmentWorkflowSteps,
  getAppointmentNextWorkflowStep,
  isFinal,
  isActive,
  isAppointmentWorkflow,
  eligibleForReading,
  getStatusTagColour,
  getStatusText,
  describeReadingCaseStatus,
  filterAppointmentsByStatus,
  isSpecialAppointment,
  hasAppointmentNote,
  hasSymptoms,
  hasStoppedDetails,
  getCheckInTime,
  getWaitingMinutes,
  getWaitingSince,
  getMinutesSince,
  getElapsedSince,
  getStatusTime,
  getCompletedTime,
  wasAttended,
  getSimulatedNow,
  resetSimulatedClock,
  formatWaitingTime,
  // Export groups and display vocabularies for testing/reference
  STATUS_GROUPS,
  STATUS_TAGS
}
