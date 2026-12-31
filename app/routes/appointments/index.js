// app/routes/appointments/index.js
//
// Appointment routes, split by concern. The context middleware here runs
// before every appointment route (temp working copies of the appointment and
// participant, plus locals); the dynamic template fallback registers last so
// specific routes always win.

const _ = require('lodash')
const { getAppointmentData } = require('../../lib/utils/appointment-data')
const {
  createDynamicTemplateRoute
} = require('../../lib/utils/dynamic-routing')
const { isAppointmentWorkflow, isClaimed } = require('../../lib/utils/status')
const { getEpisode } = require('../../lib/utils/episodes')
const { modalBreakout } = require('../../lib/utils/referrers')

const APPOINTMENT_LIFECYCLE_FIELDS = [
  'status',
  'statusHistory',
  'attribution',
  'activityLog',
  'completionOrder'
]

// What a status change moves on the appointment's episode
const EPISODE_LIFECYCLE_FIELDS = [
  'stage',
  'stageHistory',
  'closedDate',
  'outcome',
  'mammograms',
  'readingCases'
]

// Workflow pages past confirming identity. A claimed appointment hasn't
// started, so these send its owner back to confirm identity (which starts it).
// Pages open before an appointment starts, such as medical information, stay
// open. Add any new workflow page past confirm identity here.
const POST_START_WORKFLOW_PREFIXES = [
  'review-medical-information',
  'take-images',
  'images-',
  'imaging-answer',
  'switch-to-manual-image-mode',
  'retry-worklist-connection',
  'authorise-imaging',
  'can-appointment-go-ahead',
  'change-images-taken-by',
  'hand-over',
  'check-information',
  'confirm-information',
  'complete'
]

const PAGES_AFTER_STARTING = new RegExp(
  `^/(${POST_START_WORKFLOW_PREFIXES.join('|')})`
)

// All pages that belong only to an active appointment workflow. Anyone who
// isn't running the appointment (including a previous owner after another
// user takes over) is sent to the appointment page instead.
const WORKFLOW_ONLY_PAGES = new RegExp(
  `^/(${['confirm-identity', 'exit-appointment', ...POST_START_WORKFLOW_PREFIXES].join('|')})`
)

// The fields that parts of appointment pages refresh in place for, when
// another browser moves the appointment on (see live-updates.js). Episode
// fields are listed because a status change moves them, so that change alone
// doesn't show the page updated banner.
const APPOINTMENT_LIVE_FIELDS = [
  ...APPOINTMENT_LIFECYCLE_FIELDS.map((field) => `appointments.${field}`),
  ...EPISODE_LIFECYCLE_FIELDS.map((field) => `episodes.${field}`)
].join(' ')

module.exports = (router) => {
  // Set clinics to active in nav for all urls starting with /clinics
  router.use(
    '/clinics/:clinicId/appointments/:appointmentId',
    (req, res, next) => {
      const appointmentId = req.params.appointmentId
      const clinicId = req.params.clinicId
      const originalAppointmentData = getAppointmentData(
        req.session.data,
        clinicId,
        appointmentId
      )
      const data = req.session.data

      if (!originalAppointmentData) {
        console.log(
          `No appointment ${appointmentId} found for clinic ${clinicId}`
        )
        res.redirect('/clinics/' + clinicId)
        return
      }

      // We store a temporary copy of the appointment to session for use by forms
      // If it doens't exist, create it now
      if (!data.appointment || data.appointment?.id !== appointmentId) {
        if (!data.appointment) {
          console.log('No temp appointment data found, creating new one')
        } else if (data.appointment?.id !== appointmentId) {
          console.log(
            `Temp appointment data found, but appointmentId ${data.appointment.id} does not match ${appointmentId}, creating new one`
          )
        }
        // Copy over the appointment data to the temp appointment.
        // Must be a deep clone: the temp copy gets mutated by forms, and the
        // source record is shared (read-only) data that other sessions see.
        data.appointment = structuredClone(originalAppointmentData.appointment)
      }

      // Status, attribution, the activity log and completion order only change
      // through the update helpers, never through forms, so the saved record is always
      // right about them. Keep the working copy in step: with shared data,
      // another browser may have checked in, started or paused this
      // appointment since the copy was taken.
      Object.assign(
        data.appointment,
        structuredClone(
          _.pick(
            originalAppointmentData.appointment,
            APPOINTMENT_LIFECYCLE_FIELDS
          )
        )
      )

      const participantId = originalAppointmentData.participant.id
      if (!data.participant || data.participant?.id !== participantId) {
        if (!data.participant) {
          console.log('No temp participant data found, creating new one')
        } else if (data.participant?.id !== participantId) {
          console.log(
            `Temp participant data found, but participantId ${data.participant.id} does not match ${participantId}, creating new one`
          )
        }
        // Copy over the participant data to the temp participant.
        // Deep clone - a shallow spread would leave nested objects
        // (demographicInformation etc) shared with the read-only source record.
        data.participant = structuredClone(originalAppointmentData.participant)
      }

      // Deep compare temp participant and saved participant in array
      const savedParticipant = data.participants.find(
        (p) => p.id === data.participant.id
      )
      res.locals.participantHasUnsavedChanges = !_.isEqual(
        data.participant,
        savedParticipant
      )

      // Deep compare temp appointment and saved appointment in array, excluding workflowStatus
      const savedAppointment = data.appointments.find(
        (appointment) => appointment.id === data.appointment.id
      )
      const tempAppointmentForCompare = data.appointment
        ? { ...data.appointment }
        : undefined
      const savedAppointmentForCompare = savedAppointment
        ? { ...savedAppointment }
        : undefined
      if (tempAppointmentForCompare)
        delete tempAppointmentForCompare.workflowStatus
      if (savedAppointmentForCompare)
        delete savedAppointmentForCompare.workflowStatus
      res.locals.appointmentHasUnsavedChanges = !_.isEqual(
        tempAppointmentForCompare,
        savedAppointmentForCompare
      )

      // This will now have any temp appointment data that forms have added too
      // We'll later save this back to the source data
      res.locals.appointment = data.appointment

      res.locals.appointmentData = originalAppointmentData

      // Attach location to clinic for template convenience
      const clinic = { ...originalAppointmentData.clinic }
      if (originalAppointmentData.location) {
        clinic.location = originalAppointmentData.location
      }
      res.locals.clinic = clinic

      res.locals.isAppointmentWorkflow = isAppointmentWorkflow(
        data.appointment,
        data.currentUser
      )

      res.locals.participant = data.participant
      res.locals.participantId = participantId
      res.locals.episode = getEpisode(data, data.appointment.episodeId)
      res.locals.originalParticipant = savedParticipant
      res.locals.appointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`
      res.locals.contextUrl = `/clinics/${clinicId}/appointments/${appointmentId}`
      res.locals.pageContext = 'appointment'
      res.locals.unit = originalAppointmentData.unit
      res.locals.clinicId = clinicId
      res.locals.appointmentId = appointmentId
      res.locals.appointmentLiveFields = APPOINTMENT_LIVE_FIELDS

      // Ensure latest session data is available to views
      res.locals.data = req.session.data

      if (
        !res.locals.isAppointmentWorkflow &&
        WORKFLOW_ONLY_PAGES.test(req.path)
      ) {
        if (res.locals.isRegionRefresh) {
          return res.render('_includes/appointment/workflow-ended-banner.njk')
        }
        delete data.appointment
        delete data.participant
        return res.redirect(
          modalBreakout(`${res.locals.appointmentUrl}/appointment`)
        )
      }

      if (
        isClaimed(originalAppointmentData.appointment) &&
        PAGES_AFTER_STARTING.test(req.path)
      ) {
        return res.redirect(`${res.locals.appointmentUrl}/confirm-identity`)
      }

      next()
    }
  )

  require('./lifecycle')(router)
  require('./participant-details')(router)
  require('./previous-mammograms')(router)
  require('./symptoms')(router)
  require('./medical-information')(router)
  require('./medical-history')(router)
  require('./imaging-automatic')(router)
  require('./imaging-manual')(router)
  require('./special-appointments')(router)
  require('./appointment-notes')(router)
  require('./cancel-reschedule')(router)

  // General purpose dynamic template route for appointments
  // This should come after any more specific routes
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/*subPaths',
    createDynamicTemplateRoute({
      templatePrefix: 'appointments'
    })
  )
}
