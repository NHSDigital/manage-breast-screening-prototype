// app/routes/appointments/lifecycle.js
//
// The appointment lifecycle: claiming, releasing, starting, resuming,
// pausing, handing over, picking up, taking over and exiting an appointment, checking in (and
// undoing check-in), attended-not-screened, and completion. Status changes
// here also move the appointment's episode along (see
// updateAppointmentStatus).

const {
  getParticipant,
  getShortName,
  saveTempParticipantToParticipant
} = require('../../lib/utils/participants')
const {
  getAppointment,
  saveTempAppointmentToAppointment,
  updateAppointmentData
} = require('../../lib/utils/appointment-data')
const {
  updateAppointmentStatus
} = require('../../lib/utils/appointment-status')
const {
  getReturnUrl,
  urlWithReferrer,
  modalBreakout
} = require('../../lib/utils/referrers')
const {
  OTHER_REASON,
  PERMANENT_EXCLUSION,
  getBilateralMastectomySuccessMessage
} = require('../../lib/utils/mastectomy')
const {
  changeImagesTakenBy,
  getStatusBeforeClaim,
  recordAppointmentClaimed,
  recordAppointmentDiscarded,
  recordAppointmentReleased,
  recordAppointmentHandedOver,
  recordAppointmentPaused,
  recordAppointmentPickedUp,
  recordAppointmentResumed,
  recordAppointmentStarted,
  recordAppointmentTakenOver,
  recordIdentityConfirmed,
  recordImagingAuthorised
} = require('../../lib/utils/appointment-attribution')
const {
  getAppointmentNextWorkflowStep,
  hasNotStarted
} = require('../../lib/utils/status')
const {
  canHandOverAppointment,
  canReleaseAppointment,
  canTakeOverAppointment,
  getAppointmentOwnerId
} = require('../../lib/utils/roles-and-permissions')
const { formatUserName } = require('../../lib/utils/users')
const { hasMissingExpectedViews } = require('../../lib/utils/expected-views')
const {
  MEDICAL_INFORMATION_REVIEW_SECTION_IDS,
  getMedicalInformationReviewStatus,
  recordMedicalInformationReviews
} = require('../../lib/utils/medical-information')

/**
 * Save the work done so far and pause the appointment. Whoever pauses it
 * stays its owner.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 */
const pauseAppointment = (data, appointmentId) => {
  saveTempAppointmentToAppointment(data)
  saveTempParticipantToParticipant(data)

  updateAppointmentStatus(data, appointmentId, 'paused')
  recordAppointmentPaused(data, appointmentId)

  delete data.appointment
  delete data.participant
}

/**
 * Save the work done so far and hand the appointment over for the next
 * mammographer to pick up. Nobody owns it while it waits.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 */
const handOverAppointment = (data, appointmentId) => {
  saveTempAppointmentToAppointment(data)
  saveTempParticipantToParticipant(data)

  updateAppointmentStatus(data, appointmentId, 'waiting')
  recordAppointmentHandedOver(data, appointmentId)

  delete data.appointment
  delete data.participant
}

const canHandOver = (data, appointment) =>
  canHandOverAppointment(appointment, data.currentUser?.id)

/**
 * Hand the appointment over if the current user can, and return where to go
 * next: the clinic list, as whoever handed it over is moving on, or the
 * appointment page if they can't hand it over (someone else took it over).
 *
 * @param {object} req - Express request
 * @param {string} clinicId - Clinic ID
 * @param {string} appointmentId - Appointment ID
 * @returns {string} URL to redirect to
 */
const handOverAndGetNextUrl = (req, clinicId, appointmentId) => {
  const data = req.session.data
  const appointment = getAppointment(data, appointmentId)
  const appointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`

  if (!canHandOver(data, appointment)) {
    return `${appointmentUrl}/appointment`
  }

  const participant = getParticipant(data, appointment.participantId)
  handOverAppointment(data, appointmentId)
  req.flash('success', {
    wrapWithHeading: `${getShortName(participant)}’s appointment has been handed over. <a href="${appointmentUrl}" class="app-nowrap">View their appointment</a>`
  })

  return `/clinics/${clinicId}`
}

/**
 * Claim an appointment for the current user if nobody has claimed or started
 * it yet. Claiming drops the working copies so the claim starts from the
 * saved record.
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 * @returns {boolean} Whether it was claimed
 */
const claimAppointment = (data, appointmentId) => {
  const appointment = getAppointment(data, appointmentId)
  if (!hasNotStarted(appointment)) return false

  delete data.appointment
  delete data.participant

  const previousStatus = appointment.status
  updateAppointmentStatus(data, appointmentId, 'claimed', {
    useSavedAppointment: true
  })
  recordAppointmentClaimed(data, appointmentId, previousStatus)
  return true
}

/**
 * Start a claimed appointment for its owner, as confirming identity does
 *
 * @param {object} data - Session data
 * @param {string} appointmentId - Appointment ID
 */
const startClaimedAppointment = (data, appointmentId) => {
  updateAppointmentStatus(data, appointmentId, 'in_progress', {
    useSavedAppointment: true
  })
  recordAppointmentStarted(data, appointmentId)
}

/**
 * Explain why an appointment can't be claimed, started or released by the
 * current user, such as when their page was out of date and someone else got
 * there first
 *
 * @param {object} req - Express request
 * @param {object} appointment - Appointment
 */
const flashNotYours = (req, appointment) => {
  const data = req.session.data
  const ownerId = getAppointmentOwnerId(appointment)
  const participantName = getShortName(
    getParticipant(data, appointment.participantId)
  )
  if (ownerId && ownerId !== data.currentUser?.id) {
    const ownerName = formatUserName(
      (data.users || []).find((user) => user.id === ownerId)
    )
    const action = appointment.status === 'claimed' ? 'claimed' : 'started'
    req.flash(
      'info',
      `${ownerName} has already ${action} ${participantName}’s appointment`
    )
  } else {
    req.flash(
      'info',
      `${participantName}’s appointment has changed since your page loaded`
    )
  }
}

/**
 * Release the current user's claim, returning the appointment to the status
 * it was claimed from, and return where to go next: the clinic list, or
 * returnTo (as the header logo link sends)
 *
 * @param {object} req - Express request
 * @param {string} clinicId - Clinic ID
 * @param {string} appointmentId - Appointment ID
 * @param {string} [returnTo] - Where to go instead of the clinic list
 * @returns {string} URL to redirect to
 */
const releaseAndGetNextUrl = (req, clinicId, appointmentId, returnTo) => {
  const data = req.session.data
  const appointment = getAppointment(data, appointmentId)

  if (!canReleaseAppointment(appointment, data.currentUser?.id)) {
    flashNotYours(req, appointment)
    return `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
  }

  // Edits made while claimed are dropped, like a discard
  delete data.appointment
  delete data.participant

  const status = getStatusBeforeClaim(appointment)
  updateAppointmentStatus(data, appointmentId, status, {
    useSavedAppointment: true
  })
  recordAppointmentReleased(data, appointmentId, status)

  const participant = getParticipant(data, appointment.participantId)
  req.flash('success', {
    wrapWithHeading: `${getShortName(participant)}’s appointment has been released`
  })

  return returnTo || `/clinics/${clinicId}`
}

// Where whoever picks up or takes over an appointment carries on
const getNextStepUrl = (clinicId, appointment) =>
  `/clinics/${clinicId}/appointments/${appointment.id}/${getAppointmentNextWorkflowStep(appointment).id}`

module.exports = (router) => {
  // Claim an appointment: the current user is going to see this participant.
  // It starts when they confirm identity
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/claim',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const appointment = getAppointment(data, appointmentId)
      const appointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`

      if (
        !claimAppointment(data, appointmentId) &&
        !canReleaseAppointment(appointment, data.currentUser?.id)
      ) {
        flashNotYours(req, appointment)
        return res.redirect(`${appointmentUrl}/appointment`)
      }

      res.redirect(`${appointmentUrl}/confirm-identity`)
    }
  )

  // Release a claimed appointment, such as when the participant isn't there
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/release',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      res.redirect(releaseAndGetNextUrl(req, clinicId, appointmentId))
    }
  )

  // Claim and start in one go. Not used by the interface: a shortcut for
  // the index page and tests, which can also pre-complete workflow sections
  // and go straight to a later page
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/start',
    (req, res) => {
      const data = req.session.data
      const appointment = getAppointment(data, req.params.appointmentId)
      const currentUser = data.currentUser
      const returnTo = req.query.returnTo // Used by /index so we can 'start' an appointment but then go to a different page.
      delete data.returnTo // Clean up session - we're using query string explicitly here

      console.log(
        `Starting appointment for appointment ${req.params.appointmentId} by user ${currentUser.id}`
      )

      if (
        claimAppointment(data, req.params.appointmentId) ||
        canReleaseAppointment(appointment, data.currentUser?.id)
      ) {
        startClaimedAppointment(data, req.params.appointmentId)
      }

      // Parse and apply workflow status from query parameters
      // This lets links in index.njk pre-complete certain sections
      // Look for parameters like appointment[workflowStatus][section]=completed
      if (req.query.appointment && req.query.appointment.workflowStatus) {
        const workflowUpdates = req.query.appointment.workflowStatus
        console.log('Applying workflow status updates:', workflowUpdates)

        updateAppointmentData(data, req.params.appointmentId, {
          workflowStatus: workflowUpdates
        })
      }

      // Determine redirect destination
      // This lets us deep link in to the flow whilst still going through this setup route
      const defaultDestination = `/clinics/${req.params.clinicId}/appointments/${req.params.appointmentId}/confirm-identity`
      const finalDestination = returnTo
        ? `/clinics/${req.params.clinicId}/appointments/${req.params.appointmentId}/${returnTo}`
        : defaultDestination

      // Preserve all query string parameters except the ones consumed above.
      // appointment[workflowStatus][...] arrives as a parsed object, so leaving it in
      // would re-serialise as appointment=[object Object]
      // Todo: could a library do this for us?
      const queryParams = { ...req.query }
      delete queryParams.returnTo
      delete queryParams.appointment
      const queryString = Object.keys(queryParams).length
        ? '?' +
          Object.entries(queryParams)
            .map(([key, value]) =>
              Array.isArray(value)
                ? value
                    .map(
                      (v) =>
                        `${encodeURIComponent(key)}=${encodeURIComponent(v)}`
                    )
                    .join('&')
                : `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
            )
            .join('&')
        : ''

      res.redirect(finalDestination + queryString)
    }
  )

  // Resume a paused appointment
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/resume',
    (req, res) => {
      const data = req.session.data
      const appointment = getAppointment(data, req.params.appointmentId)
      const currentUser = data.currentUser

      console.log(
        `Resuming appointment for appointment ${req.params.appointmentId} by user ${currentUser.id}`
      )

      if (appointment?.status === 'paused') {
        // Start again from the saved records. Pausing saved the work done so
        // far, possibly by another user, which this session's working copies
        // won't have
        delete data.appointment
        delete data.participant

        // Resuming makes this user the owner, taking it over if someone
        // else paused it
        updateAppointmentStatus(data, req.params.appointmentId, 'in_progress')
        recordAppointmentResumed(data, req.params.appointmentId)
      }

      // Determine redirect destination
      const defaultDestination = `/clinics/${req.params.clinicId}/appointments/${req.params.appointmentId}/confirm-identity`
      const finalDestination = req.query.returnTo
        ? `/clinics/${req.params.clinicId}/appointments/${req.params.appointmentId}/${req.query.returnTo}`
        : defaultDestination

      // Preserve all query string parameters except returnTo (already used)
      const queryParams = { ...req.query }
      delete queryParams.returnTo
      const queryString = Object.keys(queryParams).length
        ? '?' + new URLSearchParams(queryParams).toString()
        : ''

      res.redirect(finalDestination + queryString)
    }
  )

  // Pick up an appointment that was handed over, carrying on from the first
  // step it hasn't completed
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/pick-up',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const appointment = getAppointment(data, appointmentId)

      if (appointment?.status !== 'waiting') {
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
        )
      }

      // Start from the saved record, which has the handed over work
      delete data.appointment
      delete data.participant

      updateAppointmentStatus(data, appointmentId, 'in_progress')
      recordAppointmentPickedUp(data, appointmentId)

      res.redirect(getNextStepUrl(clinicId, appointment))
    }
  )

  // Take over an appointment someone else is running
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/take-over-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const appointment = getAppointment(data, appointmentId)

      if (!canTakeOverAppointment(appointment, data.currentUser?.id)) {
        return res.redirect(
          modalBreakout(
            `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
          )
        )
      }

      // Start from the saved record. Changes the previous owner hasn't saved
      // are lost, as the confirmation page warns. Pausing saved everything
      delete data.appointment
      delete data.participant

      if (appointment.status === 'paused') {
        updateAppointmentStatus(data, appointmentId, 'in_progress')
      }
      recordAppointmentTakenOver(data, appointmentId)

      // A claim taken over is still a claim, which confirming identity starts
      if (appointment.status === 'claimed') {
        return res.redirect(
          modalBreakout(
            `/clinics/${clinicId}/appointments/${appointmentId}/confirm-identity`
          )
        )
      }

      res.redirect(modalBreakout(getNextStepUrl(clinicId, appointment)))
    }
  )

  // Hand over an appointment for the next mammographer to pick up
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/hand-over-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      res.redirect(
        modalBreakout(handOverAndGetNextUrl(req, clinicId, appointmentId))
      )
    }
  )

  // Exit appointment - handles discard, save, or cannot-proceed
  // Accepts both GET (with query param) and POST (with form data)
  router.all(
    '/clinics/:clinicId/appointments/:appointmentId/exit-appointment-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const appointment = getAppointment(data, appointmentId)

      // The exit answers are one-off actions, so their field names start with
      // an underscore, which the kit doesn't store in the session, and they
      // are read from this request. The header's discard link sends a query
      const answers = { ...req.query, ...req.body }
      const imagesTaken = answers._imagesTaken
      const pauseAction = answers._pauseAction
      const exitAction = answers._exitAction

      // Nothing has started on a claimed appointment, so exiting it, including
      // through the header logo link, releases it
      // The logo link's returnTo is read from this request, as the kit also
      // keeps it in the session, where it would outlive this exit
      if (appointment?.status === 'claimed') {
        delete data.returnTo
        return res.redirect(
          modalBreakout(
            releaseAndGetNextUrl(
              req,
              clinicId,
              appointmentId,
              req.query.returnTo
            )
          )
        )
      }

      // Handle pause action from images-completed scenario
      if (pauseAction === 'yes') {
        pauseAppointment(data, appointmentId)

        // Redirect to appointment page with paused status
        return res.redirect(
          modalBreakout(
            `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
          )
        )
      }

      // Hand over is offered whether or not images have been taken
      if (pauseAction === 'hand-over' || exitAction === 'hand-over') {
        return res.redirect(
          modalBreakout(handOverAndGetNextUrl(req, clinicId, appointmentId))
        )
      }

      // Answering whether images were taken shows the exit page again with the
      // options for that answer: pause only if they were, all options if not
      if (imagesTaken === 'No' || imagesTaken === 'Yes') {
        return res.redirect(
          urlWithReferrer(
            `/clinics/${clinicId}/appointments/${appointmentId}/exit-appointment?_imagesTaken=${imagesTaken}`,
            req.query.referrerChain
          )
        )
      }

      // Only allow exiting if the appointment is currently in progress
      if (appointment?.status === 'in_progress') {
        if (exitAction === 'discard') {
          // Discard changes. Drop the working copies first: the updates below
          // build on data.appointment when it exists, which would save the
          // edits being discarded
          delete data.appointment
          delete data.participant

          // Revert to checked in, reset the workflow and clear who started it
          updateAppointmentStatus(data, appointmentId, 'checked_in')
          updateAppointmentData(data, appointmentId, {
            workflowStatus: undefined,
            medicalInformationReview: undefined
          })
          recordAppointmentDiscarded(data, appointmentId)

          // Redirect to returnTo destination or appointment page
          const returnTo = data.returnTo
          delete data.returnTo
          const destination =
            returnTo ||
            `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
          return res.redirect(modalBreakout(destination))
        } else if (exitAction === 'cannot-proceed') {
          // Cannot proceed - redirect to attended-not-screened flow
          return res.redirect(
            modalBreakout(
              `/clinics/${clinicId}/appointments/${appointmentId}/attended-not-screened-reason`
            )
          )
        } else if (exitAction === 'save') {
          pauseAppointment(data, appointmentId)

          // Redirect to appointment page with paused status
          return res.redirect(
            modalBreakout(
              `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
            )
          )
        }
      }

      // Fallback redirect
      res.redirect(
        modalBreakout(
          `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
        )
      )
    }
  )

  // Confirm the participant's identity, recording who confirmed it. This
  // starts a claimed appointment
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/confirm-identity-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const appointment = getAppointment(data, appointmentId)

      // Only whoever holds the claim, or is running the appointment, can
      // confirm identity. Anything else means the page was out of date, such
      // as the claim having been released or taken over since
      const currentUserId = data.currentUser?.id
      const isRunningIt =
        appointment?.status === 'in_progress' &&
        getAppointmentOwnerId(appointment) === currentUserId
      if (!canReleaseAppointment(appointment, currentUserId) && !isRunningIt) {
        flashNotYours(req, appointment)
        delete data.appointment
        delete data.participant
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/appointment`
        )
      }
      if (appointment.status === 'claimed') {
        startClaimedAppointment(data, appointmentId)
      }

      recordIdentityConfirmed(data, appointmentId)
      res.redirect(
        `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`
      )
    }
  )

  // Authorise imaging, recording the current user as authorising it unless
  // someone already has. The second button on the page also hands it over
  // for imaging
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/authorise-imaging-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      recordImagingAuthorised(data, appointmentId)

      // Either button completes the review page, so any section not yet
      // reviewed is reviewed now, apart from breast features left to review
      // at imaging
      recordMedicalInformationReviews(
        data,
        MEDICAL_INFORMATION_REVIEW_SECTION_IDS.filter(
          (sectionId) =>
            getMedicalInformationReviewStatus(data.appointment, sectionId) ===
            'to_review'
        )
      )

      // A one-off action, read from this request like the exit answers
      if (req.body._handOver === 'yes') {
        return res.redirect(handOverAndGetNextUrl(req, clinicId, appointmentId))
      }

      res.redirect(
        getReturnUrl(
          `/clinics/${clinicId}/appointments/${appointmentId}/take-images`,
          req.query.referrerChain
        )
      )
    }
  )

  // Change who is taking the images from the in-page modal, then return to
  // the page it was opened from with a success banner if it actually changed
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/change-images-taken-by-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const appointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`

      const imagesTakenByTemp = data.appointment?.imagesTakenByTemp || {}
      const selectedUserId = imagesTakenByTemp.userId
      const otherName = (imagesTakenByTemp.otherName || '').toString().trim()

      const errors = []
      if (!selectedUserId) {
        errors.push({
          text: 'Select who is taking the images',
          name: 'appointment[imagesTakenByTemp][userId]',
          href: '#imagesTakenByUserId'
        })
      } else if (selectedUserId === 'other' && !otherName) {
        errors.push({
          text: 'Enter their full name',
          name: 'appointment[imagesTakenByTemp][otherName]',
          href: '#imagesTakenByOtherName'
        })
      }

      if (errors.length) {
        errors.forEach((error) => req.flash('error', error))
        // Back to the modal page - _modal is threaded by the modal middleware,
        // the referrer chain has to be carried by hand
        return res.redirect(
          urlWithReferrer(
            `${appointmentUrl}/change-images-taken-by`,
            req.query.referrerChain
          )
        )
      }

      // Clear the transient modal fields so they don't leak into other forms
      delete data.appointment.imagesTakenByTemp

      // Until someone is chosen or imaging starts, the current user is shown
      // as taking the images, so choosing yourself then changes nothing on
      // screen
      const savedAppointment = getAppointment(data, appointmentId)
      const previous = savedAppointment?.attribution || {}
      const imagesTaken =
        savedAppointment?.workflowStatus?.['take-images'] === 'completed'
      const previousShownImagesTakenBy =
        previous.imagesTakenBy ||
        (previous.imagesTakenByOtherName ? null : data.currentUser?.id)
      const takingImages =
        selectedUserId === 'other'
          ? { imagesTakenBy: null, imagesTakenByOtherName: otherName }
          : { imagesTakenBy: selectedUserId, imagesTakenByOtherName: null }

      const updatedAppointment = changeImagesTakenBy(
        data,
        appointmentId,
        takingImages
      )
      const isShownImagesTakenByChanged =
        takingImages.imagesTakenBy !== (previousShownImagesTakenBy || null) ||
        takingImages.imagesTakenByOtherName !==
          (previous.imagesTakenByOtherName || null)

      if (updatedAppointment && isShownImagesTakenByChanged) {
        const selectedUser = (data.users || []).find(
          (user) => user.id === selectedUserId
        )
        const takingImagesName = selectedUser
          ? formatUserName(selectedUser)
          : otherName
        req.flash(
          'success',
          `Mammographer ${imagesTaken ? 'who took' : 'taking'} images has been changed to ${takingImagesName}`
        )
      }

      const returnUrl = getReturnUrl(
        `${appointmentUrl}/check-information`,
        req.query.referrerChain
      )
      res.redirect(modalBreakout(returnUrl))
    }
  )

  // Appointment within clinic context
  router.get('/clinics/:clinicId/appointments/:appointmentId', (req, res) => {
    const { clinicId, appointmentId } = req.params

    // Preserve query parameters when redirecting
    const queryString = Object.keys(req.query).length
      ? '?' + new URLSearchParams(req.query).toString()
      : ''

    res.redirect(
      `/clinics/${clinicId}/appointments/${appointmentId}/appointment${queryString}`
    )
  })

  // Handle screening completion
  // Todo - name this route better
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/can-appointment-go-ahead-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const canAppointmentGoAhead =
        data.appointment?.appointment?.canAppointmentGoAhead
      const appointment = getAppointment(data, appointmentId)

      // No answer, return to page
      if (!canAppointmentGoAhead) {
        res.redirect(`/clinics/${clinicId}/appointments/${appointmentId}`)
      } else if (canAppointmentGoAhead === 'yes') {
        // Check-in participant if they're not already checked in
        if (appointment?.status !== 'checked_in') {
          updateAppointmentStatus(data, appointmentId, 'checked_in')
        }
        res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/medical-information-check`
        )
      } else {
        res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/attended-not-screened-reason`
        )
      }
    }
  )

  // Handle screening completion
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/attended-not-screened-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data

      const participantName = getShortName(data.participant)
      const participantAppointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`

      const notScreenedReason =
        data.appointment.appointmentStopped.stoppedReason
      const needsReschedule =
        data.appointment.appointmentStopped.needsReschedule
      const otherDetails = data.appointment.appointmentStopped.otherDetails
      // Checkboxes post an empty array when none are ticked
      const hasNoReason = !notScreenedReason?.length
      const hasOtherReasonButNoDetails =
        notScreenedReason?.includes(OTHER_REASON) && !otherDetails

      if (hasNoReason || !needsReschedule || hasOtherReasonButNoDetails) {
        if (hasNoReason) {
          req.flash('error', {
            text: 'Select why this appointment has been stopped',
            name: 'appointment[appointmentStopped][stoppedReason]',
            href: '#stoppedReason'
          })
        }
        if (hasOtherReasonButNoDetails) {
          req.flash('error', {
            text: 'Provide details about the other reason',
            name: 'appointment[appointmentStopped][otherDetails]',
            href: '#otherDetails'
          })
        }
        if (!needsReschedule) {
          req.flash('error', {
            text: 'Select whether the appointment should be rescheduled',
            name: 'appointment[appointmentStopped][needsReschedule]',
            href: '#needsReschedule'
          })
        }
        res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/attended-not-screened-reason`
        )
        return
      }

      // If yes, redirect to reschedule page
      if (needsReschedule === 'yes') {
        // Save the appointmentStopped data before redirecting
        // Don't update status yet - keep workflow active until reschedule is complete
        saveTempAppointmentToAppointment(data)
        saveTempParticipantToParticipant(data)

        res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/cancel-or-reschedule-appointment/reschedule`
        )
      } else {
        // Get participant info BEFORE saving (which clears temp data)
        saveTempAppointmentToAppointment(data)
        saveTempParticipantToParticipant(data)
        updateAppointmentStatus(data, appointmentId, 'attended_not_screened')

        // Set success message based on choice
        let successMessage
        if (needsReschedule === 'no-invite') {
          successMessage = `
    Appointment cancelled. ${participantName} will be invited to the next routine appointment. <a href="${participantAppointmentUrl}" class="app-nowrap">View their appointment</a>`
        } else if (needsReschedule === 'no-opt-out') {
          successMessage = `
    Appointment cancelled. An opt out request has been submitted for ${participantName}. <a href="${participantAppointmentUrl}" class="app-nowrap">View their appointment</a>`
        } else if (needsReschedule === PERMANENT_EXCLUSION) {
          successMessage = getBilateralMastectomySuccessMessage(
            participantName,
            participantAppointmentUrl
          )
        }

        req.flash('success', { wrapWithHeading: successMessage })

        res.redirect(`/clinics/${clinicId}/`)
      }
    }
  )

  // Handle screening completion
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/complete',
    (req, res) => {
      const { clinicId, appointmentId } = req.params

      const data = req.session.data
      const participantName = getShortName(data.participant)
      const participantAppointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`

      // Partially screened only when an expected view has no images (check before saving clears data.appointment)
      const hasMissingViews = hasMissingExpectedViews(data.appointment)

      saveTempAppointmentToAppointment(data)
      saveTempParticipantToParticipant(data)

      updateAppointmentStatus(
        data,
        appointmentId,
        hasMissingViews ? 'partially_screened' : 'complete'
      )

      const successMessage = `
    ${participantName} has been screened. <a href="${participantAppointmentUrl}" class="app-nowrap">View their appointment</a>`

      req.flash('success', { wrapWithHeading: successMessage })

      res.redirect(`/clinics/${clinicId}`)

      // res.redirect(`/clinics/${clinicId}/appointments/${appointmentId}/appointment-complete`)
    }
  )

  // Handle undo check in
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/undo-check-in',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const appointment = getAppointment(data, appointmentId)

      if (appointment && appointment.status === 'checked_in') {
        const participantName = getShortName(data.participant)

        // Save changes
        saveTempAppointmentToAppointment(data)

        // Revert to scheduled status
        updateAppointmentStatus(data, appointmentId, 'scheduled')

        req.flash(
          'success',
          `${participantName} is no longer checked in for their appointment`
        )

        // Use referrer system to return to originating page
        const returnUrl = getReturnUrl(
          `/clinics/${clinicId}`,
          req.query.referrerChain
        )
        return res.redirect(returnUrl)
      }

      // Use referrer system for fallback too
      const returnUrl = getReturnUrl(
        `/clinics/${clinicId}/appointments/${appointmentId}/appointment`,
        req.query.referrerChain
      )
      res.redirect(returnUrl)
    }
  )
}
