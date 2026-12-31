// app/lib/generate-seed-data.js

// to run: node app/lib/generate-seed-data.js
// can also be run from ui at localhost:3000/settings

const dayjs = require('dayjs')
const fs = require('fs')
const path = require('path')
const config = require('../config')
const weighted = require('weighted')
const { faker } = require('@faker-js/faker')
const { createSeededRandom } = require('./utils/random')

const { generateParticipant } = require('./generators/participant-generator')
const { generateClinicsForBSU } = require('./generators/clinic-generator')
const { generateAppointment } = require('./generators/appointment-generator')
const {
  generateMastectomyLumpectomyItem
} = require('./generators/medical-information/medical-history-generator')
const {
  generateEpisode,
  generateHistoricEpisodes,
  syncEpisodeReadingCases,
  finaliseEpisodeStage,
  checkEpisodes
} = require('./generators/episode-generator')
const { generateIssues, checkIssues } = require('./generators/issue-generator')
const { getCurrentRiskLevel } = require('./utils/participants')
const { getAppointmentsInCompletionOrder } = require('./utils/clinics')
const {
  generateReadingData,
  generateSingleRead
} = require('./generators/reading-generator')
const { getSeedDataProfile } = require('./generators/seed-profiles')
const {
  normaliseGenerationOptions,
  applyGenerationRates,
  getTodaysClinicState,
  getClinicTimeToday
} = require('./generators/generation-options')
const {
  OTHER_REASON,
  BILATERAL_MASTECTOMY,
  PERMANENT_EXCLUSION,
  hasBilateralMastectomyWithoutImages
} = require('./utils/mastectomy')
const {
  buildRead,
  getLatestReadingCase,
  getReadingCaseOutcome
} = require('./utils/reading-cases')

const riskLevels = require('../data/risk-levels')

// Load existing data
const breastScreeningUnits = require('../data/breast-screening-units')
const ethnicities = require('../data/ethnicities')
const users = require('../data/users')

// Hardcoded scenarios for user research
const testScenarios = require('../data/test-scenarios')

// The generators use Math.random (directly and through the weighted library)
// and the shared faker instance. Seeding both at the start of each stage of
// generation makes the result repeatable, and stops a change in one stage
// reshuffling the stages after it. Seeds are built from day offsets rather
// than dates, so the same seed gives the same data on any day.
const seedRandomness = (...seedParts) => {
  Math.random = createSeededRandom(seedParts.join('-'))
  faker.seed(Math.floor(Math.random() * 4294967296))
}

// Make sure at least one appointment shows the bilateral mastectomy outcome,
// where no images were needed and the participant is permanently excluded
const ensurePermanentExclusionExample = (appointments) => {
  const alreadyHasExample = appointments.some(
    (appointment) =>
      appointment.appointmentStopped?.needsReschedule === PERMANENT_EXCLUSION &&
      hasBilateralMastectomyWithoutImages(
        appointment.medicalInformation?.medicalHistory
      )
  )
  const appointment = appointments.find(
    (candidate) => candidate.status === 'attended_not_screened'
  )

  if (alreadyHasExample || !appointment) {
    return
  }

  appointment.appointmentStopped = {
    stoppedReason: [OTHER_REASON],
    otherDetails: BILATERAL_MASTECTOMY,
    needsReschedule: PERMANENT_EXCLUSION
  }

  const medicalHistory = appointment.medicalInformation?.medicalHistory || {}
  appointment.medicalInformation = {
    ...appointment.medicalInformation,
    medicalHistory: {
      ...medicalHistory,
      mastectomyLumpectomy: [
        ...(medicalHistory.mastectomyLumpectomy || []),
        generateMastectomyLumpectomyItem({
          addedByUserId: appointment.attribution?.startedBy,
          bilateralMastectomyWithoutImages: true
        })
      ]
    }
  }
}

// Index the age-eligible participants by risk level, so filling a clinic slot
// is a lookup rather than a scan
const createParticipantIndices = (participants, clinicDate) => {
  const riskLevelIndex = {}

  participants.forEach((participant) => {
    const riskLevel = getCurrentRiskLevel(participant, clinicDate.toDate())

    const age = dayjs(clinicDate).diff(
      dayjs(participant.demographicInformation.dateOfBirth),
      'year'
    )

    const ageRange = riskLevels[riskLevel].ageRange
    if (age >= ageRange.lower && age <= ageRange.upper) {
      riskLevelIndex[riskLevel] = riskLevelIndex[riskLevel] || []
      riskLevelIndex[riskLevel].push(participant)
    }
  })

  return { riskLevelIndex }
}

// Find nearest slot at or after the target time
// Used by test scenarios so we can populate a slot at a given time
const findNearestSlot = (slots, targetTime) => {
  if (!targetTime) return null

  const [targetHour, targetMinute] = targetTime.split(':').map(Number)
  const targetMinutes = targetHour * 60 + targetMinute

  // Filter to only slots at or after target time
  const eligibleSlots = slots.filter((slot) => {
    const slotTime = dayjs(slot.dateTime)
    const slotMinutes = slotTime.hour() * 60 + slotTime.minute()
    return slotMinutes >= targetMinutes
  })

  if (eligibleSlots.length === 0) return null

  // Find the nearest from eligible slots
  return eligibleSlots.reduce((nearest, slot) => {
    const slotTime = dayjs(slot.dateTime)
    const slotMinutes = slotTime.hour() * 60 + slotTime.minute()

    if (!nearest) return slot

    const currentDiff = Math.abs(targetMinutes - slotMinutes)
    const nearestDiff = Math.abs(
      targetMinutes -
        (dayjs(nearest.dateTime).hour() * 60 + dayjs(nearest.dateTime).minute())
    )

    return currentDiff < nearestDiff ? slot : nearest
  })
}

// Share out the bookings in one of today's screening clinics, as a capacity
// for each slot. Under 100% of the slots, a random set of slots have one
// person each and the rest are empty. From 100%, every slot is booked, one
// slot takes as many of the extra bookings as it can (up to the most people
// in a slot), and the rest go one at a time to random slots that still have
// room. Capped at what fits.
const allocateTodaysBookings = (
  slots,
  { bookingPercent, maxPeoplePerSlot },
  random
) => {
  const bookings = Math.min(
    Math.round((slots.length * bookingPercent) / 100),
    slots.length * maxPeoplePerSlot
  )
  const pickSlot = (candidates) =>
    candidates[Math.floor(random() * candidates.length)]

  if (bookings < slots.length) {
    const unbooked = [...slots]
    slots.forEach((slot) => {
      slot.capacity = 0
    })
    for (let booked = 0; booked < bookings; booked++) {
      const slot = pickSlot(unbooked)
      slot.capacity = 1
      unbooked.splice(unbooked.indexOf(slot), 1)
    }
    return
  }

  slots.forEach((slot) => {
    slot.capacity = 1
  })
  let extraBookings = bookings - slots.length
  if (extraBookings > 0) {
    const fullestSlot = pickSlot(slots)
    const extraInFullestSlot = Math.min(extraBookings, maxPeoplePerSlot - 1)
    fullestSlot.capacity += extraInFullestSlot
    extraBookings -= extraInFullestSlot
  }
  for (; extraBookings > 0; extraBookings--) {
    pickSlot(slots.filter((slot) => slot.capacity < maxPeoplePerSlot))
      .capacity++
  }
}

const generateClinicsForDay = (
  date,
  allParticipants,
  unit,
  usedParticipantsInPeriod,
  indices,
  testScenarioParticipantIds = new Set(),
  seedDataProfile,
  generationOptions,
  todaysClinicOffset = 0
) => {
  const { seed, clinicTime, slotDurationMinutes, sessionTimes } =
    generationOptions
  const clinicNow = getClinicTimeToday(clinicTime)
  const clinics = []
  const appointments = []
  const episodes = []
  const participants = [...allParticipants]

  // Every appointment sits inside an episode - the screening round it belongs to.
  // Create the episode first, then the appointment, and link them both ways.
  const addAppointmentToNewEpisode = (participant, appointmentOptions) => {
    const episode = generateEpisode({
      participant,
      type: getCurrentRiskLevel(participant, dayjs(date).toDate()),
      appointmentDate: appointmentOptions.slot.dateTime
    })

    const appointment = generateAppointment({
      ...appointmentOptions,
      episodeId: episode.id,
      didNotAttendProbability: isOverbookable(appointmentOptions.clinic)
        ? generationOptions.didNotAttendProbability
        : null
    })
    episode.appointmentIds.push(appointment.id)

    episodes.push(episode)
    appointments.push(appointment)
    return appointment
  }

  // Check if this is today - we want one in-progress appointment for today only
  const isToday = dayjs(date).isSame(dayjs(), 'day')
  const dayOffset = dayjs(date)
    .startOf('day')
    .diff(dayjs().startOf('day'), 'day')

  // Today's screening clinics take the booking and did not attend settings.
  // Other clinics are booked at config.generation.bookingProbability.
  const isOverbookable = (clinic) =>
    isToday && clinic.clinicType === 'screening'

  seedRandomness(seed, unit.id, `day${dayOffset}`)

  // Participants made during booking (when the pool runs out, or for a
  // particular case) get their own seed, so they are the same whatever was
  // generated before them
  const seedForExtraParticipant = (label) =>
    seedRandomness(seed, unit.id, `day${dayOffset}`, label)

  const testScenariosForDay = testScenarios.filter((scenario) => {
    const targetDate = dayjs()
      .startOf('day')
      .add(scenario.participant.config.scheduling.whenRelativeToToday, 'day')

    return targetDate.isSame(dayjs(date).startOf('day'), 'day')
  })

  // Pre-filter eligible participants once
  const clinicDate = dayjs(date)

  // Generate clinics for this day
  const newClinics = generateClinicsForBSU({
    date: date.toDate(),
    breastScreeningUnit: unit,
    slotDurationMinutes,
    sessionTimes
  })

  // Each clinic's bookings come from its own random sequence, so they don't
  // change anything else. Decided before test participants are placed, so
  // they only go in slots with room.
  newClinics.forEach((clinic, clinicIndex) => {
    if (!isOverbookable(clinic)) {
      return
    }
    const capacityRandom = createSeededRandom(
      [
        seed,
        unit.id,
        `day${dayOffset}`,
        `clinic${clinicIndex}`,
        'capacity'
      ].join('-')
    )
    allocateTodaysBookings(clinic.slots, generationOptions, capacityRandom)
  })

  // A clinic is generated as if the clock is just after it ended when it is
  // finished
  const getJustAfterClinicEnds = (clinic) => {
    const lastSlot = clinic.slots.at(-1)
    return dayjs(lastSlot.dateTime).add(lastSlot.duration + 15, 'minute')
  }

  // Today's clinics can each be set to 'not-started', where everyone is still
  // scheduled, or 'finished', ready to close. An 'as-now' clinic that has
  // ended by the clinic time is finished too. Other days follow the clinic
  // time as usual.
  const clinicStates = newClinics.map((clinic, clinicIndex) => {
    if (!isToday) {
      return 'as-now'
    }
    const state = getTodaysClinicState(
      generationOptions,
      todaysClinicOffset + clinicIndex
    )
    return state === 'as-now' &&
      !getJustAfterClinicEnds(clinic).isAfter(clinicNow)
      ? 'finished'
      : state
  })

  // Staff each clinic with a small team of two or three mammographers, so its
  // screened list shows just a couple of names with the order numbers
  // interleaved between them, rather than a different name on every row.
  const clinicians = users.filter((user) => user.role.includes('clinician'))
  const mammographersByClinic = new Map()
  newClinics.forEach((clinic) => {
    const teamSize = Math.random() < 0.5 ? 2 : 3
    const shuffled = [...clinicians].sort(() => Math.random() - 0.5)
    const mammographers = shuffled.slice(0, teamSize)
    clinic.staffing.mammographers = mammographers.map((user) => user.id)
    mammographersByClinic.set(clinic.id, mammographers)
  })

  // Track if we've created an in-progress appointment for today
  let hasCreatedInProgressAppointment = false

  // Test scenario times are written for a clinic starting at 09:00 with the
  // clock at 10:30, so they go in the first clinic that is 'as-now' and has
  // been running at least that long, and don't fit a clinic that is still to
  // come or has ended. If there isn't one, or they are turned off, they are
  // left out.
  const minutesIntoDay = (time) => time.hour() * 60 + time.minute()
  const clockTimeToMinutes = (clockTime) => {
    const [hours, minutes] = clockTime.split(':').map(Number)
    return hours * 60 + minutes
  }
  const testScenarioClinicStartMinutes = 9 * 60
  const testScenarioClockMinutes = 10 * 60 + 30
  const testScenarioTimes = testScenariosForDay
    .flatMap(({ participant }) => {
      const { approximateTime, checkInTime, screenedAt } =
        participant.config.scheduling
      return [approximateTime, checkInTime, screenedAt]
    })
    .filter(Boolean)
    .map(clockTimeToMinutes)
  const earliestTestScenarioMinutes = Math.min(
    ...testScenarioTimes,
    testScenarioClinicStartMinutes
  )
  const latestTestScenarioMinutes = Math.max(
    ...testScenarioTimes,
    testScenarioClockMinutes
  )

  // The scenario times move with the clinic time, but no later than fits in
  // the clinic's last slot and no earlier than the clinic starts. Null if
  // they can't fit the clinic.
  const getTestScenarioTimeShift = (clinic) => {
    const latestShift = Math.min(
      minutesIntoDay(clinicNow) - testScenarioClockMinutes,
      minutesIntoDay(dayjs(clinic.slots.at(-1).dateTime)) -
        latestTestScenarioMinutes
    )
    const earliestShift =
      minutesIntoDay(dayjs(clinic.slots[0].dateTime)) -
      earliestTestScenarioMinutes
    return latestShift >= earliestShift ? latestShift : null
  }
  const testScenarioClinic = generationOptions.includeTestParticipants
    ? newClinics.find(
        (clinic, clinicIndex) =>
          clinicStates[clinicIndex] === 'as-now' &&
          clinic.slots.length > 0 &&
          getTestScenarioTimeShift(clinic) !== null
      )
    : null
  const testScenarioTimeShift = testScenarioClinic
    ? getTestScenarioTimeShift(testScenarioClinic)
    : 0
  const shiftTestScenarioTime = (clockTime) => {
    if (!clockTime) {
      return clockTime
    }
    return dayjs()
      .startOf('day')
      .add(clockTimeToMinutes(clockTime) + testScenarioTimeShift, 'minute')
      .format('H:mm')
  }

  if (testScenariosForDay.length > 0 && testScenarioClinic) {
    // Moved times can bring two test participants to the same slot, so each
    // goes in the nearest slot that still has room. A slot left empty by the
    // booking settings still has room for one, so they keep their times.
    const testBookingsBySlot = new Map()
    const slotsWithRoom = () =>
      testScenarioClinic.slots.filter(
        (slot) =>
          (testBookingsBySlot.get(slot.id) || 0) < Math.max(slot.capacity, 1)
      )
    testScenariosForDay.forEach((scenario) => {
      const participant = participants.find(
        (p) => p.id === scenario.participant.id
      )
      if (!participant) return

      const slot =
        scenario.participant.config.scheduling.slotIndex !== undefined
          ? testScenarioClinic.slots[
              scenario.participant.config.scheduling.slotIndex
            ]
          : findNearestSlot(
              slotsWithRoom(),
              shiftTestScenarioTime(
                scenario.participant.config.scheduling.approximateTime
              )
            )

      if (!slot) {
        console.log(
          `Warning: Could not find suitable slot for test participant ${participant.id}`
        )
        return
      }
      testBookingsBySlot.set(
        slot.id,
        (testBookingsBySlot.get(slot.id) || 0) + 1
      )

      const scheduling = scenario.participant.config.scheduling
      addAppointmentToNewEpisode(participant, {
        slot,
        participant,
        clinic: testScenarioClinic,
        id: scenario?.participant?.config?.appointmentId,
        outcomeWeights:
          config.screening.outcomes[testScenarioClinic.clinicType],
        forceStatus: scheduling.status,
        checkInTime: shiftTestScenarioTime(scheduling.checkInTime),
        screenedAt: shiftTestScenarioTime(scheduling.screenedAt),
        mammographers: mammographersByClinic.get(testScenarioClinic.id),
        specialAppointmentOverride:
          scenario?.participant?.config?.specialAppointment,
        seedDataProfile,
        clinicTime
      })

      usedParticipantsInPeriod.add(participant.id)
    })
  }

  // Handle regular clinic slot allocation for all clinics
  newClinics.forEach((clinic, clinicIndex) => {
    const episodesBefore = episodes.length
    const clinicState = clinicStates[clinicIndex]
    const notStarted = clinicState === 'not-started'

    const justAfterClinicEnds = getJustAfterClinicEnds(clinic)
    const thisClinicNow =
      clinicState === 'finished' && justAfterClinicEnds.isAfter(clinicNow)
        ? justAfterClinicEnds
        : clinicNow
    const thisClinicTime = thisClinicNow.format('HH:mm')

    // Book a routine participant made for this slot, with their own seed so
    // they don't change who is booked elsewhere
    const bookGeneratedParticipant = (slot, label, overrides = null) => {
      seedForExtraParticipant(`clinic${clinicIndex}-${label}`)
      const participant = generateParticipant({
        ethnicities,
        breastScreeningUnits: [unit],
        riskLevel: 'routine',
        overrides
      })
      const appointment = addAppointmentToNewEpisode(participant, {
        slot,
        participant,
        clinic,
        outcomeWeights: config.screening.outcomes[clinic.clinicType],
        mammographers: mammographersByClinic.get(clinic.id),
        seedDataProfile,
        clinicTime: thisClinicTime,
        clinicState
      })
      participants.push(participant)
      usedParticipantsInPeriod.add(participant.id)
      return appointment
    }

    // Who is booked into which slot comes from the clinic's own random
    // sequence, so settings that change statuses or other details don't
    // change the people booked or their order
    const bookingRandom = createSeededRandom(
      [
        seed,
        unit.id,
        `day${dayOffset}`,
        `clinic${clinicIndex}`,
        'booking'
      ].join('-')
    )
    seedRandomness(seed, unit.id, `day${dayOffset}`, `clinic${clinicIndex}`)

    // Test participants are already booked. They take the place of the
    // regular bookings in their slots, rather than changing which slots are
    // booked, so including or moving them changes nothing else.
    const testParticipantCountBySlot = new Map()
    appointments
      .filter((appointment) => appointment.clinicId === clinic.id)
      .forEach((appointment) => {
        testParticipantCountBySlot.set(
          appointment.slotId,
          (testParticipantCountBySlot.get(appointment.slotId) || 0) + 1
        )
      })

    // In today's screening clinics, only a slot that is meant to be booked
    // is held, so the final invite doesn't add a booking to an empty slot
    const reserveCandidates =
      clinic.clinicType === 'screening'
        ? clinic.slots
            .slice(1)
            .filter((slot) => !isOverbookable(clinic) || slot.capacity > 0)
        : []
    const reservedFinalInviteSlot = reserveCandidates.length
      ? reserveCandidates[
          Math.floor(bookingRandom() * reserveCandidates.length)
        ]
      : null

    const remainingSlots = clinic.slots
      .filter((slot) =>
        isOverbookable(clinic)
          ? slot.capacity > 0
          : bookingRandom() < config.generation.bookingProbability
      )
      .filter((slot) => slot.id !== reservedFinalInviteSlot?.id)

    // Today's screening clinics that have started each have one paused
    // appointment, to show taking over an appointment someone else paused. It's
    // one of the regular bookings with a slot that is already due, so it
    // changes a status rather than who is booked. Not the first booking, as
    // that may be the in-progress one.
    const pausedSlotCandidates =
      isToday && clinic.clinicType === 'screening' && !notStarted
        ? remainingSlots
            .slice(1)
            .filter(
              (slot) =>
                !testParticipantCountBySlot.has(slot.id) &&
                dayjs(slot.dateTime).isBefore(
                  thisClinicNow.subtract(15, 'minute')
                )
            )
        : []
    const pausedRandom = createSeededRandom(
      [seed, unit.id, `day${dayOffset}`, `clinic${clinicIndex}`, 'paused'].join(
        '-'
      )
    )
    const pausedSlot = pausedSlotCandidates.length
      ? pausedSlotCandidates[
          Math.floor(pausedRandom() * pausedSlotCandidates.length)
        ]
      : null

    // And one claimed appointment, to show someone on their way to collect a
    // participant. Picked the same way as the paused one, from its own seeded
    // stream so the other picks don't change
    const claimedSlotCandidates = pausedSlotCandidates.filter(
      (slot) => slot !== pausedSlot
    )
    const claimedRandom = createSeededRandom(
      [
        seed,
        unit.id,
        `day${dayOffset}`,
        `clinic${clinicIndex}`,
        'claimed'
      ].join('-')
    )
    const claimedSlot = claimedSlotCandidates.length
      ? claimedSlotCandidates[
          Math.floor(claimedRandom() * claimedSlotCandidates.length)
        ]
      : null

    remainingSlots.forEach((slot) => {
      // Pick risk level based on clinic's supported levels
      const availableRiskLevels = clinic.riskLevels

      const selectedRiskLevel = weighted.select(
        Object.fromEntries(
          availableRiskLevels.map((level) => [level, riskLevels[level].weight])
        ),
        { rand: bookingRandom }
      )

      // Get available participants of selected risk level, leaving out test
      // scenario participants. Today's pool is split between today's
      // clinics, so overbooking one clinic doesn't change who is booked in
      // the others.
      const availableParticipants = indices.riskLevelIndex[
        selectedRiskLevel
      ].filter(
        (participant, poolIndex) =>
          !usedParticipantsInPeriod.has(participant.id) &&
          !testScenarioParticipantIds.has(participant.id) &&
          (!isToday || poolIndex % newClinics.length === clinicIndex)
      )

      // Places in this slot already taken by test participants
      const testParticipantCount = testParticipantCountBySlot.get(slot.id) || 0

      for (let i = 0; i < slot.capacity; i++) {
        if (availableParticipants.length === 0) {
          seedForExtraParticipant(`clinic${clinicIndex}-${slot.id}-${i}`)
          availableParticipants.push(
            generateParticipant({
              ethnicities,
              breastScreeningUnits: [unit],
              riskLevel: selectedRiskLevel
            })
          )
          participants.push(availableParticipants.at(-1))
        }
        const randomIndex = Math.floor(
          bookingRandom() * availableParticipants.length
        )
        const participant = availableParticipants[randomIndex]
        usedParticipantsInPeriod.add(participant.id)
        availableParticipants.splice(randomIndex, 1)

        // Still picked, so the picks after it are the same, but a test
        // participant has this place
        if (i >= slot.capacity - testParticipantCount) continue

        // For today, create one in-progress appointment (first participant
        // in the first available slot of a clinic that has started)
        const isPaused = slot === pausedSlot && i === 0
        const isClaimed = slot === claimedSlot && i === 0
        const shouldBeInProgress =
          isToday &&
          clinicState === 'as-now' &&
          !hasCreatedInProgressAppointment &&
          !isPaused &&
          !isClaimed &&
          i === 0 &&
          dayjs(slot.dateTime).isBefore(clinicNow)

        addAppointmentToNewEpisode(participant, {
          slot,
          participant,
          clinic,
          outcomeWeights: config.screening.outcomes[clinic.clinicType],
          forceInProgress: shouldBeInProgress,
          forceStatus: isPaused ? 'paused' : isClaimed ? 'claimed' : undefined,
          mammographers: mammographersByClinic.get(clinic.id),
          seedDataProfile,
          clinicTime: thisClinicTime,
          clinicState
        })

        if (shouldBeInProgress) {
          hasCreatedInProgressAppointment = true
          console.log(
            `Created in-progress appointment for participant ${participant.demographicInformation.firstName} ${participant.demographicInformation.lastName}`
          )
        }
      }
    })

    // Flag one or two of this clinic's participants as attending screening for
    // the first time. Prefer the youngest, since first invitations land at the
    // start of the screening age range; generateHistoricEpisodesForParticipants
    // then gives them no past rounds, so the flag stays true.
    const clinicEpisodes = episodes.slice(episodesBefore)
    if (clinic.clinicType === 'screening') {
      const youngestFirst = [...clinicEpisodes].sort((a, b) => {
        const dobA = participants.find((p) => p.id === a.participantId)
          ?.demographicInformation.dateOfBirth
        const dobB = participants.find((p) => p.id === b.participantId)
          ?.demographicInformation.dateOfBirth
        return new Date(dobB) - new Date(dobA)
      })
      const firstTimeCount = Math.min(
        youngestFirst.length,
        bookingRandom() < 0.5 ? 1 : 2
      )
      youngestFirst.slice(0, firstTimeCount).forEach((episode) => {
        episode.isFirstScreening = true
      })

      // Routine invitations stop at the 71st birthday, so a participant is on
      // their last screening when the next one, 3 years on, would fall on or
      // after it. They must also be within the routine age range today.
      const isLastScreeningAge = (episode) => {
        const dateOfBirth = participants.find(
          (participant) => participant.id === episode.participantId
        ).demographicInformation.dateOfBirth
        const age = dayjs(clinic.date).diff(dayjs(dateOfBirth), 'year')

        return (
          age >= riskLevels.routine.ageRange.lower &&
          age <= riskLevels.routine.ageRange.upper &&
          !dayjs(clinic.date)
            .add(3, 'year')
            .isBefore(
              dayjs(dateOfBirth).add(
                riskLevels.routine.ageRange.upper + 1,
                'year'
              ),
              'day'
            )
        )
      }
      const lastScreeningEpisode = clinicEpisodes
        .filter((episode) => !episode.isFirstScreening)
        .filter(isLastScreeningAge)
        .at(0)

      if (lastScreeningEpisode) {
        lastScreeningEpisode.isLastScreening = true
      } else if (
        !reservedFinalInviteSlot ||
        testParticipantCountBySlot.has(reservedFinalInviteSlot.id)
      ) {
        console.warn(
          `No free slot for a final screening invite in clinic ${clinic.id}, so it has none`
        )
      } else {
        const finalInviteAppointment = bookGeneratedParticipant(
          reservedFinalInviteSlot,
          'final-invite',
          {
            demographicInformation: {
              dateOfBirth: dayjs(clinic.date).subtract(69, 'year').toISOString()
            }
          }
        )
        const finalInviteEpisode = episodes.find(
          (episode) => episode.id === finalInviteAppointment.episodeId
        )
        finalInviteEpisode.isLastScreening = true
      }

      // The slot held for a final invite is filled to its capacity, so it
      // isn't left empty when every slot should be booked
      if (isOverbookable(clinic) && reservedFinalInviteSlot) {
        const bookedInReservedSlot = appointments.filter(
          (appointment) => appointment.slotId === reservedFinalInviteSlot.id
        ).length
        for (
          let place = bookedInReservedSlot;
          place < reservedFinalInviteSlot.capacity;
          place++
        ) {
          bookGeneratedParticipant(reservedFinalInviteSlot, `reserved-${place}`)
        }
      }
    }

    const hasSlotDue = clinic.slots.some((slot) =>
      dayjs(slot.dateTime).isBefore(thisClinicNow.subtract(15, 'minute'))
    )
    if (
      isToday &&
      clinic.clinicType === 'screening' &&
      !notStarted &&
      hasSlotDue &&
      !pausedSlot
    ) {
      console.warn(
        `No booked slot due for a paused appointment in clinic ${clinic.id}, so it has none`
      )
    }

    const screenedAppointments = getAppointmentsInCompletionOrder(
      appointments.filter((appointment) => appointment.clinicId === clinic.id)
    )
    screenedAppointments.forEach((appointment, index) => {
      appointment.completionOrder = index + 1
    })

    clinics.push(clinic)
  })

  return {
    clinics,
    appointments,
    episodes,
    newParticipants: participants.slice(allParticipants.length)
  }
}
// Generate array of dates for a snapshot period
const generateSnapshotPeriod = (startDate, numberOfDays) => {
  return Array.from({ length: numberOfDays }, (_, i) =>
    dayjs(startDate).add(i, 'days')
  )
}

/**
 * Give participants who have a real episode their past screening rounds, as
 * summary-level records.
 *
 * How many they get follows from their age and screening interval, so someone
 * only just old enough has none. Only participants with appointments get history -
 * the rest are unreachable in the app, so history for them is payload nobody
 * sees.
 *
 * @param {Array} episodes - The generated (real) episodes
 * @param {Array} participants - All participants
 * @param {object} seedDataProfile - Active seed profile
 * @param {Array} readers - Users who could have read these past rounds
 * @param {Array} mammographers - Users who could have taken the images
 * @returns {Array} Historic episodes
 */
const generateHistoricEpisodesForParticipants = (
  episodes,
  participants,
  seedDataProfile,
  readers,
  mammographers
) => {
  const max = config.generation.maxHistoricEpisodesPerParticipant
  const outcomeWeights = seedDataProfile?.episodes?.historicOutcomeWeights
  const participantsById = new Map(
    participants.map((participant) => [participant.id, participant])
  )

  // The oldest real episode per participant - history is generated back from it
  const earliestEpisodes = new Map()
  episodes.forEach((episode) => {
    const earliest = earliestEpisodes.get(episode.participantId)
    if (!earliest || episode.openedDate < earliest.openedDate) {
      earliestEpisodes.set(episode.participantId, episode)
    }
  })

  const historic = []

  earliestEpisodes.forEach((earliest, participantId) => {
    const participant = participantsById.get(participantId)
    if (!participant) return

    // A first-time participant has no past screening rounds
    if (earliest.isFirstScreening) return

    historic.push(
      ...generateHistoricEpisodes({
        participant,
        type: earliest.type,
        earliestOpenedDate: earliest.openedDate,
        max,
        outcomeWeights,
        readers,
        mammographers,
        seedProfile: seedDataProfile
      })
    )
  })

  return historic
}

/**
 * Seed one multi-appointment episode, to prove the container holds more than one
 * appointment.
 *
 * A technical recall is the natural multi-appointment case: reading concludes the
 * images need retaking, so the episode goes back to mammograms and a re-screen
 * is booked - a second appointment in the same episode.
 *
 * Whether one arises naturally depends on the reading dice, and some profiles
 * (allNormals) can never produce one. So where this run didn't throw one up,
 * we make one: two readers agreeing the images need retaking is exactly what
 * sends an episode back for a re-screen.
 *
 * Either way the re-screen has to be bookable, so candidates are only
 * considered if their unit has a future clinic with a free slot.
 *
 * @param {object} options
 * @param {Array} options.episodes - All real episodes
 * @param {Array} options.appointments - All appointments, with reading data attached
 * @param {Array} options.clinics - All clinics
 * @param {Array} options.participants - All participants
 * @param {Array} options.users - Users who can read
 * @param {object} options.seedDataProfile - Active seed profile
 * @param {string} options.clinicTime - Clinic time the data is generated for
 * @returns {object | null} The re-screen appointment, or null if no case was found
 */
const seedTechnicalRecallRescreen = ({
  episodes,
  appointments,
  clinics,
  participants,
  users,
  seedDataProfile,
  clinicTime
}) => {
  const participantsById = new Map(
    participants.map((participant) => [participant.id, participant])
  )
  const appointmentsById = new Map(
    appointments.map((appointment) => [appointment.id, appointment])
  )
  const clinicsById = new Map(clinics.map((clinic) => [clinic.id, clinic]))
  const usedSlotIds = new Set(
    appointments.map((appointment) => appointment.slotId)
  )
  const today = dayjs().startOf('day')

  // Where the re-screen could be booked: a future screening clinic with a
  // free slot, by unit
  const clinicByUnit = new Map()
  clinics.forEach((clinic) => {
    if (
      clinic.clinicType !== 'screening' ||
      !dayjs(clinic.date).isAfter(today) ||
      clinicByUnit.has(clinic.breastScreeningUnitId)
    ) {
      return
    }
    const slot = clinic.slots.find(
      (candidate) => !usedSlotIds.has(candidate.id)
    )
    if (slot) clinicByUnit.set(clinic.breastScreeningUnitId, { clinic, slot })
  })

  // An episode already owed a re-screen, else one still in reading that we
  // can turn into a technical recall. Only ones we could actually book.
  const isBookable = (episode) => {
    const participant = participantsById.get(episode.participantId)
    return Boolean(participant && clinicByUnit.has(participant.assignedBSU))
  }

  // Owed a re-screen: its one appointment was read as a technical recall.
  // Asked of the reading itself, so it can't drift from the stage maps.
  const owedRescreen = (episode) => {
    if (episode.appointmentIds.length !== 1) return false

    const appointment = appointmentsById.get(episode.appointmentIds[0])
    if (!appointment) return false

    return (
      getReadingCaseOutcome(getLatestReadingCase(episode), {}) ===
      'technical_recall'
    )
  }

  const episode =
    episodes.find(
      (candidate) => owedRescreen(candidate) && isBookable(candidate)
    ) ||
    episodes.find(
      (candidate) =>
        candidate.stage === 'reading' &&
        candidate.appointmentIds.length === 1 &&
        isBookable(candidate)
    )

  if (!episode || users.length < 2) return null

  const firstAppointment = appointmentsById.get(episode.appointmentIds[0])
  if (!firstAppointment) return null

  // Force the technical recall if this one didn't already have it
  if (!owedRescreen(episode)) {
    const readAt = dayjs(
      firstAppointment.timing.actualEndTime || firstAppointment.timing.startTime
    )
    const [firstReader, secondReader] = users

    // Reads live on the episode's case for this set of images
    const readingCase = getLatestReadingCase(episode)
    if (!readingCase) return null

    const generatedRead = generateSingleRead(
      firstAppointment,
      firstReader.id,
      firstReader.role,
      readAt.add(1, 'day').toISOString(),
      { forceOpinion: 'technical_recall' }
    )
    // Built against an empty case, because this replaces whatever reads it had
    // rather than adding to them - buildRead types a read from where the case
    // had got to, and against the existing reads this would come out as an
    // arbitration read
    const firstRead = {
      ...buildRead(
        { ...readingCase, reads: [] },
        firstReader.id,
        firstReader.role,
        generatedRead,
        { timestamp: readAt.add(1, 'day').toISOString() }
      ),
      // Finalised explicitly: these reads can be dated ahead of now, so the
      // technical-recall outcome (and the re-screen owed on it) must not
      // depend on the finalisation delay having passed
      finalisedAt: readAt.add(1, 'day').toISOString(),
      finalisedBy: firstReader.id
    }

    // The second read has to agree with the first, down to which views need
    // retaking - two technical recalls flagging different views count as
    // discordant, and would go to arbitration instead of back for a re-screen
    const secondRead = {
      ...structuredClone(firstRead),
      readerId: secondReader.id,
      readerType: secondReader.role,
      readType: 'second',
      readNumber: 2,
      timestamp: readAt.add(2, 'day').toISOString(),
      finalisedAt: readAt.add(2, 'day').toISOString(),
      finalisedBy: secondReader.id
    }

    readingCase.reads = [firstRead, secondRead]
    finaliseEpisodeStage(episode, [firstAppointment], clinicsById)

    if (!owedRescreen(episode)) return null
  }

  const participant = participantsById.get(episode.participantId)
  const { clinic, slot } = clinicByUnit.get(participant.assignedBSU)

  const rescreenAppointment = generateAppointment({
    slot,
    participant,
    clinic,
    episodeId: episode.id,
    outcomeWeights: config.screening.outcomes[clinic.clinicType],
    forceStatus: 'scheduled',
    seedDataProfile,
    clinicTime
  })

  episode.appointmentIds.push(rescreenAppointment.id)

  console.log(
    `Seeded technical-recall re-screen for ${participant.demographicInformation.firstName} ` +
      `${participant.demographicInformation.lastName} (episode ${episode.id})`
  )

  return rescreenAppointment
}

const generateData = async (options = {}) => {
  // Seeding replaces Math.random and seeds faker, so put both back afterwards:
  // ids made while the prototype is used should stay random
  const originalRandom = Math.random
  try {
    return await generateSeededData(options)
  } finally {
    Math.random = originalRandom
    faker.seed()
  }
}

const generateSeededData = async (options = {}) => {
  const generationOptions = normaliseGenerationOptions(
    options.generationOptions
  )
  const { seed, clinicTime } = generationOptions
  const selectedSeedDataProfile = applyGenerationRates(
    options.seedDataProfileObject ||
      getSeedDataProfile(options.seedDataProfile),
    generationOptions
  )

  if (!fs.existsSync(config.paths.generatedData)) {
    fs.mkdirSync(config.paths.generatedData, { recursive: true })
  }

  console.log(
    `Using seed data profile: ${selectedSeedDataProfile.label.toLowerCase()}`
  )

  seedRandomness(seed, 'participants')

  // Create test participants first, using generateParticipant but with overrides
  console.log('Generating test scenario participants...')
  const testParticipants = testScenarios.map((scenario) => {
    return generateParticipant({
      ethnicities,
      breastScreeningUnits,
      overrides: scenario.participant
    })
  })

  // Create set of test scenario participant IDs
  const testScenarioParticipantIds = new Set(
    testScenarios.map((s) => s.participant.id)
  )

  console.log('Generating random participants...')
  const randomParticipants = Array.from(
    { length: config.generation.numberOfParticipants },
    () => generateParticipant({ ethnicities, breastScreeningUnits })
  )

  // Combine test and random participants
  const participants = [...testParticipants, ...randomParticipants]

  console.log(`Made ${participants.length} participants`)

  console.log('Generating clinics and appointments...')
  const today = dayjs().startOf('day')

  // Only the current period is generated in full. Past screening rounds are
  // summary-level historic episodes instead of whole clinics and appointments -
  // full fidelity for the round being worked on, a summary for the rest.
  const dates = generateSnapshotPeriod(
    today.subtract(config.clinics.daysBeforeToday, 'days'),
    config.clinics.daysToGenerate
  )

  // Today's clinics are numbered across every unit, for the per-clinic
  // settings
  let todaysClinicCount = 0

  // Generate all data in batches per BSU
  const allData = breastScreeningUnits.map((unit) => {
    console.log(`Generating data for ${unit.name}...`)

    // One appointment per participant across the period
    const usedParticipantsInPeriod = new Set()

    const indices = createParticipantIndices(participants, dates[0])

    // Today is generated last. Its settings change who is booked today, and
    // this way that can't change who is left for the other days.
    const generationOrder = [
      ...dates.filter((date) => !date.isSame(today, 'day')),
      ...dates.filter((date) => date.isSame(today, 'day'))
    ]

    const dayDataByDate = new Map()
    generationOrder.forEach((date) => {
      const dayData = generateClinicsForDay(
        date,
        participants,
        unit,
        usedParticipantsInPeriod,
        indices,
        testScenarioParticipantIds,
        selectedSeedDataProfile,
        generationOptions,
        todaysClinicCount
      )

      if (date.isSame(today, 'day')) {
        todaysClinicCount += dayData.clinics.length
      }

      dayDataByDate.set(date, dayData)
    })
    const daysData = dates.map((date) => dayDataByDate.get(date))

    return {
      clinics: [].concat(...daysData.map((day) => day.clinics)),
      appointments: [].concat(...daysData.map((day) => day.appointments)),
      episodes: [].concat(...daysData.map((day) => day.episodes)),
      newParticipants: [].concat(...daysData.map((day) => day.newParticipants))
    }
  })

  // Combine all data
  const allClinics = [].concat(...allData.map((d) => d.clinics))
  const allAppointments = [].concat(...allData.map((d) => d.appointments))
  const allEpisodes = [].concat(...allData.map((d) => d.episodes))
  const allNewParticipants = [].concat(...allData.map((d) => d.newParticipants))

  seedRandomness(seed, 'after-clinics')
  ensurePermanentExclusionExample(allAppointments)

  // Combine initial and new participants
  const finalParticipants = [...participants, ...allNewParticipants]

  // Sort appointments by start time within each clinic
  const sortedAppointments = allAppointments.sort((a, b) => {
    // First sort by clinic ID to group appointments together
    if (a.clinicId !== b.clinicId) {
      return a.clinicId.localeCompare(b.clinicId)
    }
    // Then by start time within each clinic
    return new Date(a.timing.startTime) - new Date(b.timing.startTime)
  })

  const appointmentsById = new Map(
    sortedAppointments.map((appointment) => [appointment.id, appointment])
  )
  const clinicsById = new Map(allClinics.map((clinic) => [clinic.id, clinic]))

  // Every set of images taken is a case to read, so the cases have to exist
  // before there is anywhere to write reads to
  const episodeAppointmentsFor = (episode) =>
    episode.appointmentIds
      .map((appointmentId) => appointmentsById.get(appointmentId))
      .filter(Boolean)

  allEpisodes.forEach((episode) => {
    syncEpisodeReadingCases(episode, episodeAppointmentsFor(episode))
  })

  console.log('Generating sample reading data...')
  seedRandomness(seed, 'reading')
  generateReadingData(
    sortedAppointments,
    users,
    allEpisodes,
    selectedSeedDataProfile
  )

  // Episodes: settle the stage now that reading data exists, add the seeded
  // multi-appointment (technical recall) case, then the summary-level past rounds
  console.log('Finalising episodes...')
  seedRandomness(seed, 'episodes')

  allEpisodes.forEach((episode) => {
    finaliseEpisodeStage(episode, episodeAppointmentsFor(episode), clinicsById)
  })

  const rescreenAppointment = seedTechnicalRecallRescreen({
    episodes: allEpisodes,
    appointments: sortedAppointments,
    clinics: allClinics,
    participants: finalParticipants,
    users,
    seedDataProfile: selectedSeedDataProfile,
    clinicTime
  })
  if (rescreenAppointment) {
    sortedAppointments.push(rescreenAppointment)
  }

  const historicEpisodes = generateHistoricEpisodesForParticipants(
    allEpisodes,
    finalParticipants,
    selectedSeedDataProfile,
    users,
    users.filter((user) => user.role.includes('clinician'))
  )

  const episodesWithHistory = [...allEpisodes, ...historicEpisodes]

  // Group each participant's episodes together, oldest first. Snapshots are
  // generated newest-first, so without this the store's per-participant index
  // wouldn't be in date order.
  episodesWithHistory.sort(
    (a, b) =>
      a.participantId.localeCompare(b.participantId) ||
      new Date(a.openedDate) - new Date(b.openedDate)
  )

  // The re-screen appointment was added after the appointments map was built
  sortedAppointments.forEach((appointment) =>
    appointmentsById.set(appointment.id, appointment)
  )

  const episodeProblems = checkEpisodes(episodesWithHistory, appointmentsById)
  if (episodeProblems.length) {
    console.warn(
      `\nWarning: ${episodeProblems.length} incoherent episodes were generated:`
    )
    episodeProblems
      .slice(0, 10)
      .forEach((problem) => console.warn(`  - ${problem}`))
    if (episodeProblems.length > 10) {
      console.warn(`  ...and ${episodeProblems.length - 10} more`)
    }
  }

  console.log('Generating issues...')
  seedRandomness(seed, 'issues')
  const issues = generateIssues({
    episodes: allEpisodes,
    appointments: sortedAppointments,
    clinics: allClinics,
    participants: finalParticipants,
    users,
    clinicTime
  })

  const issueProblems = checkIssues(issues, {
    episodes: episodesWithHistory,
    appointments: sortedAppointments,
    participants: finalParticipants
  })
  if (issueProblems.length) {
    console.warn(
      `\nWarning: ${issueProblems.length} issue links do not resolve:`
    )
    issueProblems.forEach((problem) => console.warn(`  - ${problem}`))
  }

  const writeData = (filename, data) => {
    fs.writeFileSync(
      path.join(config.paths.generatedData, filename),
      JSON.stringify(data, null, 2)
    )
  }

  writeData('participants.json', { participants: finalParticipants })
  writeData('clinics.json', {
    clinics: allClinics.map((clinic) => ({
      ...clinic,
      slots: clinic.slots.sort(
        (a, b) => new Date(a.dateTime) - new Date(b.dateTime)
      )
    }))
  })
  writeData('appointments.json', { appointments: sortedAppointments })
  writeData('episodes.json', { episodes: episodesWithHistory })
  // Issues carry the generation they belong to, so a store reading them
  // alongside another generation's records can tell and ignore them
  const generatedAt = new Date().toISOString()
  writeData('issues.json', { generatedAt, issues })
  writeData('generation-info.json', {
    generatedAt,
    seed,
    clinicTime,
    options: generationOptions,
    seedDataProfile: selectedSeedDataProfile.key,
    stats: {
      participants: finalParticipants.length,
      clinics: allClinics.length,
      appointments: sortedAppointments.length,
      episodes: episodesWithHistory.length,
      issues: issues.length
    }
  })

  console.log('\nData generation complete!')
  console.log('Generated:')
  console.log(`- ${finalParticipants.length} participants`)
  console.log(`- ${allClinics.length} clinics`)
  console.log(`- ${sortedAppointments.length} appointments`)
  console.log(
    `- ${episodesWithHistory.length} episodes ` +
      `(${allEpisodes.length} current, ${historicEpisodes.length} historic)`
  )
  console.log(
    `- ${issues.length} issues ` +
      `(${issues.filter((issue) => !issue.resolved).length} open)`
  )
}

// Export the function instead of running it immediately
module.exports = generateData

// Only run if this file is being run directly
if (require.main === module) {
  generateData().catch(console.error)
}
