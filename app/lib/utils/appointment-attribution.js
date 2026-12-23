// app/lib/utils/appointment-attribution.js
//
// Who did what on an appointment. Two fields, written only by the helpers
// here, so the owner, who did what and the log can't disagree:
//
// - attribution: the current state. Who claimed it and who started it
//   (cleared only by a release or discard), who owns it now (cleared when it
//   ends), who authorised imaging, who is taking the
//   images, and who gave it its final status (cleared on an undo), whether or
//   not it was started
// - activityLog: the history. Entries of { type, userId, timestamp, details }
//   that only ever grow, so an undo or a change keeps the original
//
// Writes build on the saved record, not the browser's working copy, so
// recording who did something never saves unsaved edits. They update the
// working copy too, so the page agrees.

const { getAppointment, updateAppointmentData } = require('./appointment-data')
const { isFinal, isActive } = require('./status')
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
      ownerId: isActive(newStatus) ? lastOwnershipEntry?.userId || null : null,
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
 * Record the current user claiming an appointment, making them its owner
 * before it starts. Starts the attribution afresh, as a release or discard
 * leaves none. The log keeps the status it was claimed from, which a release
 * goes back to.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @param {string} previousStatus - Status before the claim: scheduled or checked_in
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentClaimed = (data, appointmentId, previousStatus) => {
  const userId = data.currentUser?.id
  return recordAttribution(data, appointmentId, {
    replaceAttribution: true,
    attribution: {
      claimedAt: new Date().toISOString(),
      claimedBy: userId,
      ownerId: userId
    },
    entries: [buildEntry('claimed', userId, { previousStatus })]
  })
}

/**
 * Get the status an appointment was claimed from, which releasing it goes
 * back to
 *
 * @param {object} appointment - Appointment object
 * @returns {string} scheduled or checked_in
 */
const getStatusBeforeClaim = (appointment) => {
  const claim = (appointment?.activityLog || []).findLast(
    (entry) => entry.type === 'claimed'
  )
  return claim?.details?.previousStatus || 'checked_in'
}

/**
 * Record the current user releasing an appointment they claimed but didn't
 * start, such as when the participant isn't there. It goes back to not
 * claimed, so its attribution is cleared; the log keeps what happened.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @param {string} status - Status it goes back to
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentReleased = (data, appointmentId, status) => {
  return recordAttribution(data, appointmentId, {
    replaceAttribution: true,
    attribution: {},
    entries: [buildEntry('released', data.currentUser?.id, { status })]
  })
}

/**
 * Record the current user starting an appointment, making them its owner.
 * Adds to whatever the claim recorded.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentStarted = (data, appointmentId) => {
  const userId = data.currentUser?.id
  return recordAttribution(data, appointmentId, {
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
 * Record the current user taking over an appointment someone else has
 * claimed or is running, making them its owner. Taking over a claim makes
 * them the claimant too. The log keeps who had it before.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {object | null} Updated appointment or null if not found
 */
const recordAppointmentTakenOver = (data, appointmentId) => {
  const appointment = getAppointment(data, appointmentId)
  const userId = data.currentUser?.id
  const claim =
    appointment?.status === 'claimed'
      ? { claimedAt: new Date().toISOString(), claimedBy: userId }
      : {}
  return recordAttribution(data, appointmentId, {
    attribution: { ownerId: userId, ...claim },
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
const recordImagingStarted = (data, appointmentId) => {
  const appointment = getAppointment(data, appointmentId)
  const hasStarted = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'imaging_started'
  )
  if (appointment?.status !== 'in_progress' || hasStarted) return null

  const { imagesTakenBy, imagesTakenByOtherName } =
    appointment.attribution || {}
  const takingImages =
    imagesTakenBy || imagesTakenByOtherName
      ? {
          imagesTakenBy: imagesTakenBy || null,
          imagesTakenByOtherName: imagesTakenByOtherName || null
        }
      : { imagesTakenBy: data.currentUser?.id, imagesTakenByOtherName: null }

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

module.exports = {
  canChangeImagesTakenBy,
  getStatusChangeAttributionUpdates,
  getStatusBeforeClaim,
  recordAppointmentClaimed,
  recordAppointmentReleased,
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
  changeImagesTakenBy
}
