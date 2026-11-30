// app/lib/utils/appointment-attribution.js
//
// Who did what on an appointment. Two fields, written only by the helpers
// here, so the owner, the roles and the log can't disagree:
//
// - attribution: the current state. Who started it (never cleared), who owns
//   it now (cleared when it ends), the practitioner who authorised imaging,
//   the operator taking the images, and who ended it (cleared on an undo)
// - activityLog: the history. Entries of { type, userId, timestamp, details }
//   that only ever grow, so an undo or a change keeps the original
//
// Writes build on the saved record, not the browser's working copy, so
// recording who did something never saves unsaved edits. They update the
// working copy too, so the page agrees.

const { getAppointment, updateAppointmentData } = require('./appointment-data')
const { getSimulatedNow, isInProgress, wasAttended } = require('./status')
const {
  OWNERSHIP_ENTRY_TYPES,
  getEntriesSinceStart
} = require('./roles-and-permissions')

const buildEntry = (type, userId, details = {}) => ({
  type,
  userId: userId || null,
  timestamp: getSimulatedNow().toISOString(),
  details
})

// Save attribution changes and new log entries to the saved record
const recordAttribution = (
  data,
  appointmentId,
  { attribution = {}, entries = [], replaceAttribution = false }
) => {
  const savedAppointment = getAppointment(data, appointmentId)
  if (!savedAppointment) return null

  return updateAppointmentData(
    data,
    appointmentId,
    {
      attribution: replaceAttribution
        ? attribution
        : { ...savedAppointment.attribution, ...attribution },
      activityLog: [...(savedAppointment.activityLog || []), ...entries]
    },
    { useSavedAppointment: true }
  )
}

/**
 * Whether the operator for an appointment can be changed. Only while it is
 * in progress, not once it has ended.
 *
 * @param {object} appointment - Appointment object
 * @returns {boolean} Whether the operator can be changed
 */
const canChangeOperator = (appointment) => {
  return appointment?.status === 'in_progress'
}

/**
 * The attribution changes and log entries a status change brings, for
 * updateAppointmentStatus to save alongside the status. Covers check-in and
 * its undo, and the appointment ending (becoming attended) and its undo.
 * Undoing an end gives the appointment back to its last owner if it is in
 * progress again.
 *
 * @param {object} appointment - Appointment before the change
 * @param {string} newStatus - Status it is changing to
 * @param {string} userId - Id of the user changing it
 * @returns {object} Updates to merge into the appointment, possibly empty
 */
const getStatusChangeAttributionUpdates = (appointment, newStatus, userId) => {
  const previousStatus = appointment.status
  const attribution = appointment.attribution || {}
  const wasEnded = wasAttended(appointment)
  const isEnded = wasAttended({ ...appointment, status: newStatus })
  const entries = []
  let updatedAttribution = null

  if (previousStatus === 'scheduled' && newStatus === 'checked_in') {
    entries.push(buildEntry('checked_in', userId))
  } else if (previousStatus === 'checked_in' && newStatus === 'scheduled') {
    entries.push(buildEntry('check_in_undone', userId))
  }

  if (isEnded && !wasEnded) {
    updatedAttribution = {
      ...attribution,
      ownerId: null,
      endedAt: getSimulatedNow().toISOString(),
      endedBy: userId || null
    }
    entries.push(buildEntry('ended', userId, { status: newStatus }))
  } else if (wasEnded && !isEnded) {
    const lastOwnershipEntry = (appointment.activityLog || []).findLast(
      (entry) => OWNERSHIP_ENTRY_TYPES.includes(entry.type)
    )
    updatedAttribution = {
      ...attribution,
      ownerId: isInProgress(newStatus)
        ? lastOwnershipEntry?.userId || null
        : null,
      endedAt: null,
      endedBy: null
    }
    entries.push(buildEntry('end_undone', userId, { status: newStatus }))
  }

  return {
    ...(updatedAttribution && { attribution: updatedAttribution }),
    ...(entries.length && {
      activityLog: [...(appointment.activityLog || []), ...entries]
    })
  }
}

/**
 * Record the current user starting an appointment, making them its owner and
 * its practitioner. Starting means judging whether screening can go ahead, so
 * stopping it early is still a practitioner's decision. Starts the
 * attribution afresh, as a discarded start leaves none.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentStarted = (data, appointmentId) => {
  const userId = data.currentUser?.id
  return recordAttribution(data, appointmentId, {
    replaceAttribution: true,
    attribution: {
      startedAt: getSimulatedNow().toISOString(),
      startedBy: userId,
      ownerId: userId,
      practitionerId: userId
    },
    entries: [buildEntry('started', userId)]
  })
}

/**
 * Record the current user pausing an appointment. They stay its owner, so
 * anyone else resuming it is taking it over.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentPaused = (data, appointmentId) => {
  const userId = data.currentUser?.id
  return recordAttribution(data, appointmentId, {
    attribution: { ownerId: userId },
    entries: [buildEntry('paused', userId)]
  })
}

/**
 * Record the current user resuming an appointment, making them its owner
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentResumed = (data, appointmentId) => {
  const userId = data.currentUser?.id
  return recordAttribution(data, appointmentId, {
    attribution: { ownerId: userId },
    entries: [buildEntry('resumed', userId)]
  })
}

/**
 * Record the current user discarding an appointment. It goes back to not
 * started, so its attribution is cleared; the log keeps what happened.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentDiscarded = (data, appointmentId) => {
  return recordAttribution(data, appointmentId, {
    replaceAttribution: true,
    attribution: {},
    entries: [buildEntry('discarded', data.currentUser?.id)]
  })
}

/**
 * Record the current user confirming the participant's identity, once per
 * start of the appointment
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment, or null if not recorded
 */
const recordIdentityConfirmed = (data, appointmentId) => {
  const appointment = getAppointment(data, appointmentId)
  const isConfirmed = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'identity_confirmed'
  )
  if (appointment?.status !== 'in_progress' || isConfirmed) return null

  return recordAttribution(data, appointmentId, {
    entries: [buildEntry('identity_confirmed', data.currentUser?.id)]
  })
}

/**
 * Record the current user authorising imaging, making them the practitioner
 * in place of whoever started the appointment. Once only: a revisit or a
 * second press, by anyone, doesn't change it. The log keeps who was
 * practitioner before.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment, or null if not recorded
 */
const recordImagingAuthorised = (data, appointmentId) => {
  const appointment = getAppointment(data, appointmentId)
  if (
    appointment?.status !== 'in_progress' ||
    appointment.attribution?.authorisedAt
  ) {
    return null
  }

  const userId = data.currentUser?.id
  const previousPractitionerId = appointment.attribution?.practitionerId
  return recordAttribution(data, appointmentId, {
    attribution: {
      practitionerId: userId,
      authorisedAt: getSimulatedNow().toISOString()
    },
    entries: [
      buildEntry(
        'imaging_authorised',
        userId,
        previousPractitionerId && previousPractitionerId !== userId
          ? { previousPractitionerId }
          : {}
      )
    ]
  })
}

/**
 * Record imaging starting, when images arrive or manual images are
 * recorded. Whoever was chosen as operator stays the operator; if nobody
 * was, the current user is. Recorded once per start of the appointment.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment, or null if not recorded
 */
const recordImagingStarted = (data, appointmentId) => {
  const appointment = getAppointment(data, appointmentId)
  const hasStarted = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'imaging_started'
  )
  if (appointment?.status !== 'in_progress' || hasStarted) return null

  const { operatorId, operatorOtherName } = appointment.attribution || {}
  const operator =
    operatorId || operatorOtherName
      ? {
          operatorId: operatorId || null,
          operatorOtherName: operatorOtherName || null
        }
      : { operatorId: data.currentUser?.id, operatorOtherName: null }

  return recordAttribution(data, appointmentId, {
    attribution: operator,
    entries: [buildEntry('imaging_started', data.currentUser?.id, operator)]
  })
}

/**
 * Change the operator of an in-progress appointment, to a user or to
 * someone who isn't one. The log keeps the previous operator.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @param {object} operator - The new operator
 * @param {string} [operator.operatorId] - User id, for a user
 * @param {string} [operator.operatorOtherName] - Full name, for someone who isn't a user
 * @returns {object | null} Updated appointment, or null if not changed
 */
const changeOperator = (
  data,
  appointmentId,
  { operatorId = null, operatorOtherName = null }
) => {
  const appointment = getAppointment(data, appointmentId)
  if (!canChangeOperator(appointment)) return null

  // Before imaging starts, choosing yourself leaves the operator unchosen,
  // so whoever starts imaging still becomes the operator (say after a take
  // over)
  const hasImagingStarted = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'imaging_started'
  )
  if (!hasImagingStarted && operatorId === data.currentUser?.id) {
    operatorId = null
  }

  const attribution = appointment.attribution || {}
  const previousOperatorId = attribution.operatorId || null
  const previousOperatorOtherName = attribution.operatorOtherName || null
  if (
    previousOperatorId === operatorId &&
    previousOperatorOtherName === operatorOtherName
  ) {
    return null
  }

  return recordAttribution(data, appointmentId, {
    attribution: { operatorId, operatorOtherName },
    entries: [
      buildEntry('operator_changed', data.currentUser?.id, {
        operatorId,
        operatorOtherName,
        previousOperatorId,
        previousOperatorOtherName
      })
    ]
  })
}

module.exports = {
  canChangeOperator,
  getStatusChangeAttributionUpdates,
  recordAppointmentStarted,
  recordAppointmentPaused,
  recordAppointmentResumed,
  recordAppointmentDiscarded,
  recordIdentityConfirmed,
  recordImagingAuthorised,
  recordImagingStarted,
  changeOperator
}
