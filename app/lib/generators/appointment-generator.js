// app/lib/generators/appointment-generator.js

const generateId = require('../utils/id-generator')
const { faker } = require('@faker-js/faker')
const weighted = require('weighted')
const dayjs = require('dayjs')
const config = require('../../config')
const { STATUS_GROUPS, isCompleted } = require('../utils/status')
const { getStoppedReasons } = require('../utils/appointment-data')
const {
  MEDICAL_INFORMATION_REVIEW_SECTION_IDS
} = require('../utils/medical-information')
const { generateMammogramImages } = require('./mammogram-generator')
const {
  generateMedicalInformation
} = require('./medical-information-generator')
const {
  generateSpecialAppointment
} = require('./special-appointment-generator')
const { generateAppointmentNote } = require('./appointment-note-generator')
const { getClinicTimeToday } = require('./generation-options')
const { generatePreviousMammograms } = require('./previous-mammogram-generator')
const {
  getImageSetForAppointment,
  getMammogramImageSource
} = require('../utils/mammogram-images')
const {
  getExpectedViews,
  getImplantDisplacedViews,
  hasMissingExpectedViews
} = require('../utils/expected-views')
const users = require('../../data/users')
const screeningRooms = require('../../data/screening-rooms')

const NOT_SCREENED_REASONS = [
  'Recent mammogram at different facility',
  'Currently undergoing breast cancer treatment',
  'Breast implants requiring special imaging',
  'Acute breast symptoms requiring GP referral',
  'Currently pregnant or breastfeeding',
  'Recent breast surgery'
]

// Some of the reasons the cancel form offers
// (app/views/appointments/cancel-or-reschedule-appointment/details.html)
const CANCELLATION_REASONS = [
  'Unable to attend',
  'Moving outside England',
  'Recent mammogram',
  'Medical reasons',
  'Has a symptomatic appointment'
]

// The workflow steps an appointment goes through before it ends, in order,
// each as its activity log entry type, with how far through the appointment
// it happens
const WORKFLOW_STEPS = [
  { type: 'identity_confirmed', workflowStep: 'confirm-identity', at: 0.1 },
  {
    type: 'imaging_authorised',
    workflowStep: 'review-medical-information',
    at: 0.4
  },
  { type: 'imaging_started', workflowStep: 'take-images', at: 0.5 }
]

// The workflow steps an in-progress appointment has done, from its workflow
// status
const getCompletedWorkflowSteps = (workflowStatus = {}) =>
  WORKFLOW_STEPS.filter(
    (step) => workflowStatus[step.workflowStep] === 'completed'
  ).map((step) => step.type)

// Attribution and activity log in the shape the appointment workflow records
// them (see app/lib/utils/appointment-attribution.js). One mammographer does
// everything: starts it, does each step given (spread between the start and
// the end, pause or `untilAt`), and pauses or ends it. They authorise imaging
// and take the images when it gets that far.
const buildAttribution = ({
  mammographerId,
  startedAt,
  untilAt = null,
  steps = [],
  pausedAt = null,
  endedAt = null,
  endedStatus = null
}) => {
  const entry = (type, timestamp, details = {}) => ({
    type,
    userId: mammographerId,
    timestamp: timestamp.toISOString(),
    details
  })
  const attribution = {
    startedAt: startedAt.toISOString(),
    startedBy: mammographerId,
    ownerId: endedAt ? null : mammographerId
  }
  const activityLog = [entry('started', startedAt)]

  const lastAt = endedAt || pausedAt || untilAt || startedAt
  const durationSeconds = Math.max(lastAt.diff(startedAt, 'second'), 0)
  WORKFLOW_STEPS.filter((step) => steps.includes(step.type)).forEach((step) => {
    const stepAt = startedAt.add(
      Math.round(durationSeconds * step.at),
      'second'
    )
    if (step.type === 'imaging_authorised') {
      attribution.authorisedBy = mammographerId
      attribution.authorisedAt = stepAt.toISOString()
      activityLog.push(entry(step.type, stepAt))
    } else if (step.type === 'imaging_started') {
      const takingImages = {
        imagesTakenBy: mammographerId,
        imagesTakenByOtherName: null
      }
      Object.assign(attribution, takingImages)
      activityLog.push(entry(step.type, stepAt, takingImages))
    } else {
      activityLog.push(entry(step.type, stepAt))
    }
  })

  if (pausedAt) {
    activityLog.push(entry('paused', pausedAt))
  }
  if (endedAt) {
    attribution.endedAt = endedAt.toISOString()
    attribution.endedBy = mammographerId
    activityLog.push(entry('ended', endedAt, { status: endedStatus }))
  }

  return { attribution, activityLog }
}

// Who checked the participant in, for each check-in in its status history.
// Usually reception staff, so an administrative user where there is one
const addCheckInsToActivityLog = (appointment) => {
  const checkIns = appointment.statusHistory.filter(
    (entry) => entry.status === 'checked_in'
  )
  if (!checkIns.length) return

  const adminUsers = users.filter((user) =>
    user.role.includes('administrative')
  )
  const checkInEntries = checkIns.map((checkIn) => ({
    type: 'checked_in',
    userId: faker.helpers.arrayElement(adminUsers.length ? adminUsers : users)
      .id,
    timestamp: checkIn.timestamp,
    details: {}
  }))
  appointment.activityLog = [
    ...(appointment.activityLog || []),
    ...checkInEntries
  ].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
}

const determineAppointmentStatus = (
  slotDateTime,
  currentDateTime,
  attendanceWeights
) => {
  slotDateTime = dayjs(slotDateTime)

  const simulatedTime = dayjs(currentDateTime)
  const slotDate = slotDateTime.startOf('day')
  const currentDate = simulatedTime.startOf('day')

  // For future dates or slots today from now on, always return scheduled
  if (!slotDateTime.isBefore(simulatedTime)) {
    return weighted.select({
      scheduled: 0.95,
      cancelled: 0.05
    })
  }

  // For past dates, select from final statuses
  // Note: partially_screened is excluded - determined by mammogram completeness instead
  if (slotDate.isBefore(currentDate)) {
    const weights = attendanceWeights
    return weighted.select({
      complete: weights.complete,
      did_not_attend: weights.didNotAttend,
      attended_not_screened: weights.attendedNotScreened,
      cancelled: weights.cancelled
    })
  }

  // For past slots, generate a status based on how long ago the slot was
  const minutesPassed = simulatedTime.diff(slotDateTime, 'minute')

  // Define probability weights for different statuses based on time passed
  if (minutesPassed <= 60) {
    // Within 30 mins of appointment
    return weighted.select({
      checked_in: 0.3,
      complete: 0.2,
      attended_not_screened: 0.1,
      scheduled: 0.4
    })
  } else {
    // More than 30 mins after appointment
    return weighted.select({
      complete: 0.6,
      attended_not_screened: 0.1,
      scheduled: 0.2
    })
  }
}

const generateAppointment = ({
  slot,
  participant,
  clinic,
  episodeId,
  outcomeWeights,
  forceStatus = null,
  id = null,
  specialAppointmentOverride = null,
  forceInProgress = false,
  seedDataProfile = null,
  checkInTime = null,
  mammographers = null,
  screenedAt = null,
  clinicTime = config.clinics.simulatedTime,
  clinicState = 'as-now',
  didNotAttendProbability = null
}) => {
  const notStarted = clinicState === 'not-started'
  // Parse dates once
  const simulatedDateTime = getClinicTimeToday(clinicTime)
  const slotDateTime = dayjs(slot.dateTime)
  const isPast = slotDateTime.isBefore(simulatedDateTime)

  // The mammographer running the appointment is picked from the clinic's small
  // team, so its screened list shows just two or three names; falls back to any
  // clinician if no team was passed.
  const pickMammographerId = () => {
    const pool = mammographers?.length
      ? mammographers
      : users.filter((user) => user.role.includes('clinician'))
    return faker.helpers.arrayElement(pool).id
  }

  // An owner who isn't the default signed-in user, so the appointment page
  // offers "Take over" rather than the owner's own actions
  const pickOtherMammographerId = () => {
    const defaultUserId = users[0].id
    const otherMammographers = (mammographers || []).filter(
      (user) => user.id !== defaultUserId
    )
    return otherMammographers.length
      ? faker.helpers.arrayElement(otherMammographers).id
      : pickMammographerId()
  }

  // A clock time (e.g. "9:05") as a dayjs on the clinic day
  const onClinicDay = (clockTime) => {
    const [clockHours, clockMinutes] = clockTime.split(':')
    return slotDateTime
      .hour(parseInt(clockHours, 10))
      .minute(parseInt(clockMinutes, 10))
      .second(0)
      .millisecond(0)
  }

  // Generate special appointment requirements for this appointment
  const specialAppointment =
    specialAppointmentOverride ||
    generateSpecialAppointment({
      probability: seedDataProfile?.specialAppointment?.probability
    })
  const hasSpecialAppointment = Boolean(
    specialAppointment?.supportTypes?.length
  )

  // Double the duration for special appointments
  const duration = hasSpecialAppointment ? slot.duration * 2 : slot.duration
  const endDateTime = dayjs(slot.dateTime).add(duration, 'minute')

  // Attendance weights for seed data generation
  // Note: partially_screened is determined by mammogram completeness, not selected here
  const attendanceWeights =
    clinic.clinicType === 'assessment'
      ? {
          complete: 0.9,
          didNotAttend: 0.05,
          attendedNotScreened: 0,
          cancelled: 0.05
        }
      : {
          complete: 0.8,
          didNotAttend: 0.1,
          attendedNotScreened: 0.05,
          cancelled: 0.05
        }

  // We'll use forceStatus if provided, otherwise calculate based on timing.
  // In a clinic that hasn't started, everyone is still scheduled. A finished
  // clinic has final outcomes, with a few left scheduled for whoever closes it.
  let appointmentStatus = forceStatus
  if (!appointmentStatus && notStarted) {
    appointmentStatus = 'scheduled'
  } else if (!appointmentStatus && clinicState === 'finished') {
    const finishedWeights = {
      complete: attendanceWeights.complete,
      did_not_attend: attendanceWeights.didNotAttend,
      attended_not_screened: attendanceWeights.attendedNotScreened,
      cancelled: attendanceWeights.cancelled,
      scheduled: 0.08
    }
    // A set did not attend rate is that share of everyone, with the other
    // statuses keeping their proportions in the rest
    if (didNotAttendProbability !== null) {
      const otherStatuses = Object.keys(finishedWeights).filter(
        (status) => status !== 'did_not_attend'
      )
      const otherTotal = otherStatuses.reduce(
        (total, status) => total + finishedWeights[status],
        0
      )
      otherStatuses.forEach((status) => {
        finishedWeights[status] =
          (finishedWeights[status] / otherTotal) * (1 - didNotAttendProbability)
      })
      finishedWeights.did_not_attend = didNotAttendProbability
    }
    appointmentStatus = weighted.select(finishedWeights)
  } else if (!appointmentStatus) {
    appointmentStatus = determineAppointmentStatus(
      slotDateTime,
      simulatedDateTime,
      attendanceWeights
    )
  }

  // Override to in_progress if requested
  if (forceInProgress) {
    appointmentStatus = 'in_progress'
  }

  // Generate accession number for this appointment - format: ABCYYYYMMDD#####
  // ABC = BSU abbreviation, YYYYMMDD = clinic date, ##### = random 5-digit sequence
  const accessionNumber = [
    clinic.bsuAbbreviation || 'BSU',
    dayjs(clinic.date).format('YYYYMMDD'),
    faker.number.int({ min: 10000, max: 99999 })
  ].join('')

  const appointmentBase = {
    id: id || generateId(),
    episodeId,
    participantId: participant.id,
    clinicId: clinic.id,
    accessionNumber,
    slotId: slot.id,
    type: clinic.clinicType,
    timing: {
      startTime: slot.dateTime,
      endTime: endDateTime.toISOString(),
      duration
    },
    status: appointmentStatus,
    details: {
      screeningType: 'mammogram',
      machineId: generateId()
    },
    statusHistory: [
      {
        status: 'scheduled',
        timestamp: dayjs(slot.dateTime).subtract(1, 'day').toISOString()
      }
    ]
  }

  // Add special appointment data if present
  if (specialAppointment) {
    appointmentBase.specialAppointment = specialAppointment
  }

  // An appointment that was never started but got a final status records who
  // gave it that status and when, as the workflow does (see
  // getStatusChangeAttributionUpdates). Usually admin staff
  const recordEndedBeforeStarting = (status, endedAt) => {
    const adminUsers = users.filter((user) =>
      user.role.includes('administrative')
    )
    const endedBy = adminUsers.length
      ? faker.helpers.arrayElement(adminUsers).id
      : pickMammographerId()
    appointmentBase.statusHistory.push({
      status,
      timestamp: endedAt.toISOString()
    })
    appointmentBase.attribution = {
      endedAt: endedAt.toISOString(),
      endedBy
    }
    appointmentBase.activityLog = [
      {
        type: 'ended',
        userId: endedBy,
        timestamp: endedAt.toISOString(),
        details: { status }
      }
    ]
  }

  // A cancelled appointment also records why. Cancelled after it was booked
  // (a day before the slot, see statusHistory above) and never after now
  if (appointmentStatus === 'cancelled') {
    let cancelledAt = slotDateTime.subtract(
      faker.number.int({ min: 60, max: 23 * 60 }),
      'minute'
    )
    if (cancelledAt.isAfter(simulatedDateTime)) {
      cancelledAt = simulatedDateTime.subtract(
        faker.number.int({ min: 5, max: 120 }),
        'minute'
      )
    }
    recordEndedBeforeStarting('cancelled', cancelledAt)
    appointmentBase.cancellation = {
      reason: [faker.helpers.arrayElement(CANCELLATION_REASONS)],
      reschedule: weighted.select({ 'no-invite': 0.9, 'no-opt-out': 0.1 })
    }
  }

  // Marked as did not attend a little after their slot, never after now
  if (appointmentStatus === 'did_not_attend') {
    let markedAt = slotDateTime.add(
      faker.number.int({ min: 15, max: 90 }),
      'minute'
    )
    if (markedAt.isAfter(simulatedDateTime)) {
      markedAt = simulatedDateTime
    }
    recordEndedBeforeStarting('did_not_attend', markedAt)
  }

  // For in-progress appointments, add session details. Started a few minutes
  // before the simulated "now" so they sit on the clinic's timeline, after the
  // morning's completed appointments - an in-progress participant is the one
  // being screened right now, so they have no completion order yet.
  if (appointmentStatus === 'in_progress') {
    const startedAt = screenedAt
      ? onClinicDay(screenedAt)
      : simulatedDateTime.subtract(
          faker.number.int({ min: 5, max: 45 }),
          'minutes'
        )

    // Add workflow status from participant config if provided
    if (participant.config?.workflowStatus) {
      appointmentBase.workflowStatus = participant.config.workflowStatus
    }

    Object.assign(
      appointmentBase,
      buildAttribution({
        mammographerId: pickMammographerId(),
        startedAt,
        untilAt: simulatedDateTime,
        steps: getCompletedWorkflowSteps(appointmentBase.workflowStatus)
      })
    )

    // Authorising imaging completes the review page, so each section was
    // reviewed by whoever authorised it
    const { authorisedBy, authorisedAt } = appointmentBase.attribution
    if (authorisedAt) {
      appointmentBase.medicalInformationReview = Object.fromEntries(
        MEDICAL_INFORMATION_REVIEW_SECTION_IDS.map((sectionId) => [
          sectionId,
          { reviewedBy: authorisedBy, reviewedAt: authorisedAt }
        ])
      )
    }
  }

  // For paused appointments, the same person started and paused it, as only
  // an appointment's owner can pause it. Started around its slot
  // and paused a few minutes later, both before now.
  if (appointmentStatus === 'paused') {
    const latestStart = simulatedDateTime.subtract(15, 'minute')
    let startedAt = screenedAt
      ? onClinicDay(screenedAt)
      : slotDateTime.add(faker.number.int({ min: 0, max: 5 }), 'minute')
    if (startedAt.isAfter(latestStart)) {
      startedAt = latestStart
    }
    const pausedAt = startedAt.add(
      faker.number.int({
        min: 5,
        max: Math.min(30, simulatedDateTime.diff(startedAt, 'minute') - 1)
      }),
      'minute'
    )
    const ownerId = pickOtherMammographerId()
    Object.assign(
      appointmentBase,
      buildAttribution({
        mammographerId: ownerId,
        startedAt,
        pausedAt
      })
    )
    appointmentBase.statusHistory.push(
      {
        status: 'checked_in',
        timestamp: startedAt
          .subtract(faker.number.int({ min: 2, max: 10 }), 'minute')
          .toISOString()
      },
      {
        status: 'in_progress',
        timestamp: startedAt.toISOString()
      },
      {
        status: 'paused',
        timestamp: pausedAt.toISOString()
      }
    )
  }

  // For claimed appointments, another mammographer has just claimed a checked
  // in participant and not yet confirmed their identity, so it hasn't started
  if (appointmentStatus === 'claimed') {
    const claimedAt = simulatedDateTime.subtract(
      faker.number.int({ min: 1, max: 8 }),
      'minute'
    )
    const ownerId = pickOtherMammographerId()
    appointmentBase.attribution = {
      claimedAt: claimedAt.toISOString(),
      claimedBy: ownerId,
      ownerId
    }
    appointmentBase.activityLog = [
      {
        type: 'claimed',
        userId: ownerId,
        timestamp: claimedAt.toISOString(),
        details: { previousStatus: 'checked_in' }
      }
    ]
    appointmentBase.statusHistory.push(
      {
        status: 'checked_in',
        timestamp: claimedAt
          .subtract(faker.number.int({ min: 2, max: 15 }), 'minute')
          .toISOString()
      },
      {
        status: 'claimed',
        timestamp: claimedAt.toISOString()
      }
    )
  }

  if (
    (!isPast || notStarted) &&
    !forceInProgress &&
    forceStatus !== 'in_progress' &&
    forceStatus !== 'paused' &&
    forceStatus !== 'claimed' &&
    appointmentStatus !== 'checked_in'
  ) {
    const appointmentNote = generateAppointmentNote({
      probability: seedDataProfile?.appointmentNotes?.probability
    })
    if (appointmentNote) {
      appointmentBase.appointmentNote = appointmentNote
    }

    return appointmentBase
  }

  // For past or forced statuses, add appropriate extra details
  if (isPast || forceStatus || forceInProgress) {
    const appointment = {
      ...appointmentBase,
      details: {
        ...appointmentBase.details,
        notScreenedReason:
          appointmentStatus === 'attended_not_screened'
            ? faker.helpers.arrayElement(NOT_SCREENED_REASONS)
            : null
      }
    }

    // Add special appointment data if present
    if (specialAppointment) {
      appointment.specialAppointment = specialAppointment
    }

    const appointmentNote = generateAppointmentNote({
      probability: seedDataProfile?.appointmentNotes?.probability
    })
    if (appointmentNote) {
      appointment.appointmentNote = appointmentNote
    }

    // Add timing details for completed appointments
    if (isCompleted(appointmentStatus)) {
      const actualStartOffset = faker.number.int({ min: -5, max: 5 })
      const durationOffset = hasSpecialAppointment
        ? faker.number.int({ min: -3, max: 10 })
        : faker.number.int({ min: -3, max: 5 })

      // A scenario can pin when screening started, so the completion order
      // can be made to differ from the scheduled time and check-in order
      const actualStartTime = screenedAt
        ? onClinicDay(screenedAt)
        : slotDateTime.add(actualStartOffset, 'minute')
      const actualEndTime = actualStartTime.add(
        slot.duration + durationOffset,
        'minute'
      )

      appointment.timing = {
        ...appointment.timing,
        actualStartTime: actualStartTime.toISOString(),
        actualEndTime: actualEndTime.toISOString(),
        actualDuration: actualEndTime.diff(actualStartTime, 'minute')
      }

      // One mammographer does the whole appointment
      const mammographerId = pickMammographerId()

      // Generate medical information (symptoms, medical history, etc.)
      // All attributed to the mammographer. Done before images, as a
      // mastectomy changes which views are expected
      const medicalInformation = generateMedicalInformation({
        addedByUserId: mammographerId,
        config: participant.config,
        ...(seedDataProfile?.medicalInformation || {}),
        // Allow config to override probabilities for test scenarios
        ...(participant.config?.medicalInformation || {})
      })

      // Store medical information if any was generated
      if (Object.keys(medicalInformation).length > 0) {
        appointment.medicalInformation = medicalInformation
      }

      // Add mammogram images for completed appointments
      appointment.mammogramData = generateMammogramImages({
        startTime: actualStartTime,
        accessionNumber: appointmentBase.accessionNumber,
        isSeedData: true,
        config: participant.config,
        expectedViews: getExpectedViews(appointment).views,
        implantDisplacedViews: getImplantDisplacedViews(appointment),
        scenarioWeights: seedDataProfile?.mammogram?.scenarioWeights,
        imperfectChanceForTechnicalOrIncomplete:
          seedDataProfile?.mammogram?.imperfectChanceForTechnicalOrIncomplete,
        notesForReaderChanceWithoutImperfect:
          seedDataProfile?.mammogram?.notesForReaderChanceWithoutImperfect
      })

      // Sync appointment status with mammogram completeness
      // If an expected view is missing, status should be partially_screened
      // If mammogram is complete but status was partially_screened, change to complete
      const isIncomplete = hasMissingExpectedViews(appointment)
      if (isIncomplete && appointment.status !== 'partially_screened') {
        appointment.status = 'partially_screened'
      } else if (!isIncomplete && appointment.status === 'partially_screened') {
        appointment.status = 'complete'
      }

      Object.assign(
        appointment,
        buildAttribution({
          mammographerId,
          startedAt: actualStartTime,
          steps: WORKFLOW_STEPS.map((step) => step.type),
          endedAt: actualEndTime,
          endedStatus: appointment.status
        })
      )

      // Add machine room for hospital locations
      if (clinic.location?.id) {
        const availableRooms = screeningRooms.filter(
          (room) => room.locationId === clinic.location.id
        )
        if (availableRooms.length > 0) {
          const randomRoom = faker.helpers.arrayElement(availableRooms)
          appointment.mammogramData.machineRoom = randomRoom.displayName
        }
      }

      // Generate previous mammograms (recorded mammograms from other facilities)
      const previousMammograms = generatePreviousMammograms({
        appointmentDate:
          appointment.timing.actualEndTime ||
          appointment.timing.actualStartTime,
        addedByUserId: mammographerId,
        rate: seedDataProfile?.previousMammograms?.rate
      })
      if (previousMammograms) {
        appointment.previousMammograms = previousMammograms
      }
    }

    // Generate medical information for in-progress appointments too
    // (they would have collected this during check-in/pre-screening)
    if (appointmentStatus === 'in_progress' && appointment.attribution) {
      const medicalInformation = generateMedicalInformation({
        addedByUserId: appointment.attribution.startedBy,
        config: participant.config,
        ...(seedDataProfile?.medicalInformation || {}),
        // Allow config to override probabilities for test scenarios
        ...(participant.config?.medicalInformation || {})
      })

      // Store medical information if any was generated
      if (Object.keys(medicalInformation).length > 0) {
        appointment.medicalInformation = medicalInformation
      }

      // Generate mammogram images if workflow indicates images have been taken
      if (appointment.workflowStatus?.['take-images'] === 'completed') {
        appointment.mammogramData = generateMammogramImages({
          startTime: dayjs(appointment.attribution.startedAt),
          accessionNumber: appointment.accessionNumber,
          isSeedData: true,
          config: participant.config,
          expectedViews: getExpectedViews(appointment).views,
          implantDisplacedViews: getImplantDisplacedViews(appointment),
          scenarioWeights: seedDataProfile?.mammogram?.scenarioWeights,
          imperfectChanceForTechnicalOrIncomplete:
            seedDataProfile?.mammogram?.imperfectChanceForTechnicalOrIncomplete,
          notesForReaderChanceWithoutImperfect:
            seedDataProfile?.mammogram?.notesForReaderChanceWithoutImperfect
        })
      }
    }

    // Add session details for attended-not-screened appointments
    if (appointmentStatus === 'attended_not_screened') {
      // They would have started the appointment process
      const actualStartTime = slotDateTime.add(
        faker.number.int({ min: -5, max: 5 }),
        'minute'
      )
      // But ended it early when determining screening couldn't proceed
      const actualEndTime = actualStartTime.add(
        faker.number.int({ min: 5, max: 15 }),
        'minute'
      )

      Object.assign(
        appointment,
        buildAttribution({
          mammographerId: pickMammographerId(),
          startedAt: actualStartTime,
          endedAt: actualEndTime,
          endedStatus: 'attended_not_screened'
        })
      )

      // Stopping an appointment in the appointment flow requires reasons, so
      // seeded attended-not-screened appointments always have them
      appointment.appointmentStopped = {
        stoppedReason: [faker.helpers.arrayElement(getStoppedReasons()).value],
        needsReschedule: faker.helpers.arrayElement([
          'no-invite',
          'no-invite',
          'yes'
        ])
      }
    }

    // Record the check-in on checked-in appointments so the clinic list can
    // show the check-in time and how long the participant has been waiting.
    // A test scenario can pin the check-in to a clock time; otherwise arrival
    // is a few minutes either side of their slot. Never after now.
    if (appointmentStatus === 'checked_in') {
      let checkInDateTime = checkInTime
        ? onClinicDay(checkInTime)
        : slotDateTime.add(faker.number.int({ min: -5, max: 10 }), 'minute')
      if (checkInDateTime.isAfter(simulatedDateTime)) {
        checkInDateTime = simulatedDateTime.subtract(
          faker.number.int({ min: 1, max: 5 }),
          'minute'
        )
      }
      appointment.statusHistory = [
        ...appointment.statusHistory,
        {
          status: 'checked_in',
          timestamp: checkInDateTime.toISOString()
        }
      ]
    } else if (
      checkInTime &&
      (isCompleted(appointmentStatus) || appointmentStatus === 'in_progress')
    ) {
      // A screened participant was checked in before screening. A scenario can
      // pin that time so the check-in order can be made to differ from the
      // completion order.
      appointment.statusHistory = [
        ...appointment.statusHistory,
        {
          status: 'checked_in',
          timestamp: onClinicDay(checkInTime).toISOString()
        }
      ]
    }

    addCheckInsToActivityLog(appointment)

    // Select image set for appointments with mammogram data
    // Done at the end so full appointment context (symptoms, implants, etc.) is available
    if (appointment.mammogramData) {
      const selectedSet = getImageSetForAppointment(
        appointment.id,
        getMammogramImageSource('screening'),
        {
          appointment,
          contextualWeights:
            seedDataProfile?.imageSetSelection?.contextualTagWeights
        }
      )
      if (selectedSet) {
        appointment.mammogramData.selectedSetId = selectedSet.id
      }
    }

    return appointment
  }

  return appointmentBase
}

module.exports = {
  generateAppointment
}
