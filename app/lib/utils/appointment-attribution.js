// app/lib/utils/appointment-attribution.js
//
// Who did what on an appointment. Two fields, written only by the helpers
// here, so the owner, who did what and the log can't disagree:
//
// - attribution: the current state. Who started it (never cleared), who owns
//   it now (cleared when it ends), who authorised imaging, who is taking the
//   images, and who gave it its final status (cleared on an undo), whether or
//   not it was started
// - activityLog: the history. Entries of { type, userId, timestamp, details }
//   that only ever grow, so an undo or a change keeps the original
//
// Writes build on the saved record, not the browser's working copy, so
// recording who did something never saves unsaved edits. They update the
// working copy too, so the page agrees.

const { getAppointment, updateAppointmentData } = require('./appointment-data')
const { isFinal, isInProgress } = require('./status')
const {
  OWNERSHIP_ENTRY_TYPES,
  getEntriesSinceStart
} = require('./roles-and-permissions')

const buildEntry = (type, userId, details = {}) => ({
  type,
  userId: userId || null,
  timestamp: new Date().toISOString(),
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
 * Whether who is taking the images for an appointment can be changed. Only
 * while it is in progress, not once it has ended.
 *
 * @param {object} appointment - Appointment object
 * @returns {boolean} Whether who is taking the images can be changed
 */
const canChangeImagesTakenBy = (appointment) => {
  return appointment?.status === 'in_progress'
}

/**
 * The attribution changes and log entries a status change brings, for
 * updateAppointmentStatus to save alongside the status. Covers check-in and
 * its undo, and the appointment ending (getting a final status, such as
 * complete, cancelled or did not attend, started or not) and its undo.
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
  const wasEnded = isFinal(appointment)
  const isEnded = isFinal(newStatus)
  const entries = []
  let updatedAttribution = null

  if (previousStatus === 'scheduled' && newStatus === 'checked_in') {
    entries.push(buildEntry('checked_in', userId))
  } else if (previousStatus === 'checked_in' && newStatus === 'scheduled') {
    entries.push(buildEntry('check_in_undone', userId))
  }

  // Moving from one final status to another, such as rescheduling an
  // appointment that was attended but not screened, ends it again
  if (isEnded && (!wasEnded || newStatus !== previousStatus)) {
    updatedAttribution = {
      ...attribution,
      ownerId: null,
      endedAt: new Date().toISOString(),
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
 * Record the current user starting an appointment, making them its owner.
 * Starts the attribution afresh, as a discarded start leaves none.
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
      startedAt: new Date().toISOString(),
      startedBy: userId,
      ownerId: userId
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
 * Record the current user handing an appointment over for the next
 * mammographer. Nobody owns it until someone picks it up.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentHandedOver = (data, appointmentId) => {
  return recordAttribution(data, appointmentId, {
    attribution: { ownerId: null },
    entries: [buildEntry('handed_over', data.currentUser?.id)]
  })
}

/**
 * Record the current user picking up an appointment that was handed over,
 * making them its owner
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentPickedUp = (data, appointmentId) => {
  const userId = data.currentUser?.id
  return recordAttribution(data, appointmentId, {
    attribution: { ownerId: userId },
    entries: [buildEntry('picked_up', userId)]
  })
}

/**
 * Record the current user taking over an appointment someone else is
 * running, making them its owner. The log keeps who had it before.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentTakenOver = (data, appointmentId) => {
  const appointment = getAppointment(data, appointmentId)
  const userId = data.currentUser?.id
  return recordAttribution(data, appointmentId, {
    attribution: { ownerId: userId },
    entries: [
      buildEntry('taken_over', userId, {
        previousOwnerId: appointment?.attribution?.ownerId || null
      })
    ]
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
 * Record the current user authorising imaging. Set once: a revisit or a second press, by anyone, doesn't change it.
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
  return recordAttribution(data, appointmentId, {
    attribution: {
      authorisedBy: userId,
      authorisedAt: new Date().toISOString()
    },
    entries: [buildEntry('imaging_authorised', userId)]
  })
}

/**
 * Record imaging starting, when images arrive or manual images are
 * recorded. Whoever was chosen to take the images stays chosen; if nobody
 * was, the current user is taking them. Recorded once per start of the
 * appointment.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment, or null if not recorded
 */
const recordImagingStarted = (
  data,
  appointmentId,
  clinicDefaultImagesTaker
) => {
  const appointment = getAppointment(data, appointmentId)
  const hasStarted = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'imaging_started'
  )
  if (appointment?.status !== 'in_progress' || hasStarted) return null

  const { imagesTakenBy, imagesTakenByOtherName } =
    appointment.attribution || {}
  let takingImages
  if (imagesTakenBy || imagesTakenByOtherName) {
    // Already explicitly set on the appointment
    takingImages = {
      imagesTakenBy: imagesTakenBy || null,
      imagesTakenByOtherName: imagesTakenByOtherName || null
    }
  } else if (
    clinicDefaultImagesTaker?.imagesTakenBy ||
    clinicDefaultImagesTaker?.imagesTakenByOtherName
  ) {
    // Use clinic default if set
    takingImages = {
      imagesTakenBy: clinicDefaultImagesTaker.imagesTakenBy || null,
      imagesTakenByOtherName: clinicDefaultImagesTaker.imagesTakenByOtherName ||
        null
    }
  } else {
    // Fall back to current user
    takingImages = {
      imagesTakenBy: data.currentUser?.id,
      imagesTakenByOtherName: null
    }
  }

  return recordAttribution(data, appointmentId, {
    attribution: takingImages,
    entries: [buildEntry('imaging_started', data.currentUser?.id, takingImages)]
  })
}

/**
 * Change who is taking the images for an in-progress appointment, to a user
 * or to someone who isn't one. The log keeps who it was before.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @param {object} takingImages - Who is now taking the images
 * @param {string} [takingImages.imagesTakenBy] - User id, for a user
 * @param {string} [takingImages.imagesTakenByOtherName] - Full name, for someone who isn't a user
 * @returns {object | null} Updated appointment, or null if not changed
 */
const changeImagesTakenBy = (
  data,
  appointmentId,
  { imagesTakenBy = null, imagesTakenByOtherName = null }
) => {
  const appointment = getAppointment(data, appointmentId)
  if (!canChangeImagesTakenBy(appointment)) return null

  // Before imaging starts, choosing yourself leaves it unchosen, so whoever
  // starts imaging is recorded as taking the images (say after a take over)
  const hasImagingStarted = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'imaging_started'
  )
  if (!hasImagingStarted && imagesTakenBy === data.currentUser?.id) {
    imagesTakenBy = null
  }

  const attribution = appointment.attribution || {}
  const previousImagesTakenBy = attribution.imagesTakenBy || null
  const previousImagesTakenByOtherName =
    attribution.imagesTakenByOtherName || null
  if (
    previousImagesTakenBy === imagesTakenBy &&
    previousImagesTakenByOtherName === imagesTakenByOtherName
  ) {
    return null
  }

  return recordAttribution(data, appointmentId, {
    attribution: { imagesTakenBy, imagesTakenByOtherName },
    entries: [
      buildEntry('images_taken_by_changed', data.currentUser?.id, {
        imagesTakenBy,
        imagesTakenByOtherName,
        previousImagesTakenBy,
        previousImagesTakenByOtherName
      })
    ]
  })
}

/**
 * Apply clinic default image taker to an appointment if:
 * - The appointment hasn't started imaging yet
 * - The appointment doesn't already have an image taker set
 * - The clinic has a default set
 *
 * This allows appointments to show and use the clinic default from the
 * start of the workflow, rather than reading it at display time which
 * would cause retroactive changes if the clinic default is later updated.
 *
 * @param {object} appointment - Appointment object
 * @param {object} clinicDefault - Clinic default: {imagesTakenBy?, imagesTakenByOtherName?}
 * @returns {object|null} Updated appointment with clinic default applied, or null if no change needed
 */
const applyClinicDefaultImagesTaker = (appointment, clinicDefault) => {
  if (!appointment || !clinicDefault) return null

  // Only apply if appointment hasn't started imaging
  const hasImagingStarted = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'imaging_started'
  )
  if (hasImagingStarted) return null

  // Only apply if appointment doesn't already have an image taker set
  const { imagesTakenBy, imagesTakenByOtherName } =
    appointment.attribution || {}
  if (imagesTakenBy || imagesTakenByOtherName) return null

  // Only apply if clinic default is set
  if (!clinicDefault.imagesTakenBy && !clinicDefault.imagesTakenByOtherName) {
    return null
  }

  // Apply clinic default to appointment
  return {
    ...appointment,
    attribution: {
      ...appointment.attribution,
      imagesTakenBy: clinicDefault.imagesTakenBy || null,
      imagesTakenByOtherName: clinicDefault.imagesTakenByOtherName || null
    }
  }
}

module.exports = {
  canChangeImagesTakenBy,
  getStatusChangeAttributionUpdates,
  recordAppointmentStarted,
  recordAppointmentPaused,
  recordAppointmentResumed,
  recordAppointmentHandedOver,
  recordAppointmentPickedUp,
  recordAppointmentTakenOver,
  recordAppointmentDiscarded,
  recordIdentityConfirmed,
  recordImagingAuthorised,
  recordImagingStarted,
  changeImagesTakenBy,
  applyClinicDefaultImagesTaker
}
