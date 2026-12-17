// app/lib/utils/episodes.js
//
// An episode is one screening round for a participant - the container its
// appointment(s) and its reading sit in. See docs/data-conventions.md.
//
// Reading lives on the episode as `episode.readingCases[]`, one case per set of
// images. The case logic itself is in reading-cases.js, which is deliberately
// pure - this file owns getting cases out of session data and writing them
// back, because that means going through the episode.

const dataStore = require('../data-store')
const { recordChange } = require('../shared-data')
const { getAppointment } = require('./appointment-data.js')
const { getClinic } = require('./clinics.js')
const { formatMonthYear } = require('./dates.js')
const { isActive } = require('./status.js')
const {
  withRealImageReads,
  withoutRealImageReads
} = require('./real-image-reads.js')
const {
  buildReadingCase,
  getReadingCases,
  getLatestReadingCase,
  getReadingCaseForAppointment,
  getReadingCaseOutcome
} = require('./reading-cases.js')

// An episode is open until it closes. While open, the stage says where in the
// process it has got to; `closed` means it has an outcome and is done.
//
// `assessment` needs no modelling of its own - it is simply an open episode
// that has not concluded.
const EPISODE_STAGES = [
  'scheduled',
  'mammograms',
  'reading',
  'assessment',
  'closed'
]

// What the round found, set only when the episode closes. This is the
// meta-level answer, not the detail of how we got there:
//
// - routine_recall        clear - reading found nothing, or assessment did not
// - refer_for_treatment   cancer or abnormality found; the round ends by
//                         referring them into treatment rather than back to
//                         routine screening
// - no_result             the round ended without a screening result. Why (did
//                         not attend, cancelled, attended but not screened) is
//                         on the appointment - it isn't stored twice
const EPISODE_OUTCOMES = ['routine_recall', 'refer_for_treatment', 'no_result']

// How stages and outcomes are shown. Kept as their own vocabularies rather
// than added to the one big shared status map - the labels users read are a
// display concern, and can differ from the stored value.
const EPISODE_STAGE_TAGS = {
  scheduled: { label: 'Scheduled', colour: 'blue' },
  mammograms: { label: 'Mammograms', colour: 'purple' },
  reading: { label: 'Waiting for reading', colour: 'yellow' },
  assessment: { label: 'At assessment', colour: 'orange' },
  closed: { label: 'Closed', colour: 'grey' }
}

const EPISODE_OUTCOME_TAGS = {
  routine_recall: { label: 'Routine recall', colour: 'green' },
  refer_for_treatment: { label: 'Referred for treatment', colour: 'red' },
  no_result: { label: 'No result', colour: 'grey' }
}

// Where an appointment's status leaves its episode. Shared by the generator (which
// settles seed episodes) and updateAppointmentStatus (which keeps them in step at
// runtime), so the two can't drift apart.
//
// rescheduled is deliberately absent: a rescheduled appointment means
// another one is coming, so the episode stays where it is.
const EPISODE_STAGE_BY_APPOINTMENT_STATUS = {
  scheduled: { stage: 'scheduled' },
  checked_in: { stage: 'mammograms' },
  in_progress: { stage: 'mammograms' },
  paused: { stage: 'mammograms' },
  waiting: { stage: 'mammograms' },
  complete: { stage: 'reading' },
  partially_screened: { stage: 'reading' },
  cancelled: { stage: 'closed', outcome: 'no_result' },
  did_not_attend: { stage: 'closed', outcome: 'no_result' },
  attended_not_screened: { stage: 'closed', outcome: 'no_result' }
}

// Where a concluded reading leaves its episode. A reading still under way has
// no outcome at all (getReadingCaseOutcome returns null), and an episode with
// no reading outcome stays in `reading`.
//
// Note a clear reading is the only one that ends the episode. Recall for
// assessment is an interim routing decision, not a result: it moves the
// episode on to assessment, which is where the result actually comes from.
const EPISODE_STAGE_BY_READING_OUTCOME = {
  normal: { stage: 'closed', outcome: 'routine_recall' },
  recall_for_assessment: { stage: 'assessment' },
  // A re-screen is owed, so the episode goes back for more mammograms
  technical_recall: { stage: 'mammograms' }
}

/**
 * Whether an appointment's status means mammograms were taken.
 *
 * Derived from the stage map rather than listed again: any status that sends
 * the episode to reading produced images, because reading without images is
 * the thing the model forbids.
 *
 * @param {object} appointment - Appointment object
 * @returns {boolean} True if this appointment produced images
 */
const appointmentProducedImages = (appointment) => {
  return (
    EPISODE_STAGE_BY_APPOINTMENT_STATUS[appointment?.status]?.stage ===
    'reading'
  )
}

/**
 * Build the episode's summary record of one set of mammograms.
 *
 * The raw image data stays on the appointment (`mammogramData`); this is the light
 * entry the episode carries so "was this round screened, when and where" is
 * answerable without walking appointments. Shared with the seed generator so
 * the two can't drift. One entry per image set is also the skeleton the
 * reading-cases model hangs off later.
 *
 * @param {object} appointment - The appointment that produced the images
 * @param {object} [clinic] - The appointment's clinic, for where they were taken
 * @returns {object} Mammogram entry
 */
const buildMammogramEntry = (appointment, clinic) => {
  const views = appointment.mammogramData?.views || {}

  return {
    takenDate:
      appointment.timing?.actualStartTime ||
      appointment.timing?.startTime ||
      null,
    appointmentId: appointment.id,
    breastScreeningUnitId: clinic?.breastScreeningUnitId || null,
    locationId: clinic?.locationId || null,
    viewCount: Object.values(views).filter(Boolean).length || null
  }
}

/**
 * Record a changed episode so it persists across requests
 *
 * Mirrors recordAppointmentChange: the episodes array attached to `data` is rebuilt
 * from the shared store every request, so only records written into
 * data._changes survive (see the attach middleware in app/routes.js).
 *
 * @param {object} data - Session data
 * @param {object} episode - Whole replacement episode record
 */
const recordEpisodeChange = (data, episode) => {
  // Seeded reads shown with real case markers are saved as they were
  recordChange(data, 'episodes', withoutRealImageReads(episode))
}

/**
 * Get an episode by ID
 *
 * Session changes first, then the shared store's id index, then a scan of
 * data.episodes for records that exist only in the passed data. While real
 * images are on, seeded reads mark the real case (see withRealImageReads).
 *
 * @param {object} data - Session data
 * @param {string} episodeId - Episode ID
 * @returns {object | null} Episode object or null if not found
 */
const getEpisode = (data, episodeId) => {
  if (!episodeId) return null

  return withRealImageReads(
    data,
    data._changes?.episodes?.[episodeId] ??
      dataStore.state.episodesById.get(episodeId) ??
      data.episodes?.find((episode) => episode.id === episodeId) ??
      null
  )
}

/**
 * Whether an appointment's episode is the participant's first screening -
 * shown as the "New" tag and "New to screening" filter on the clinic list
 *
 * @param {object} appointment - Appointment with an episodeId
 * @param {object} data - Session data
 * @returns {boolean} True if the appointment's episode is a first screening
 */
const isFirstScreening = (appointment, data) =>
  Boolean(getEpisode(data, appointment?.episodeId)?.isFirstScreening)

/**
 * Whether an appointment's episode is the participant's last routine
 * screening - shown as the "Final" tag and "Final screening invite" filter on
 * the clinic list
 *
 * @param {object} appointment - Appointment with an episodeId
 * @param {object} data - Session data
 * @returns {boolean} True if the appointment's episode is a last screening
 */
const isLastScreening = (appointment, data) =>
  Boolean(getEpisode(data, appointment?.episodeId)?.isLastScreening)

/**
 * Get a screening programme status from an episode
 *
 * @param {object} episode - Episode object
 * @returns {string | null} 'new', 'final', or null
 */
const getEpisodeScreeningProgrammeStatus = (episode) => {
  if (episode?.isFirstScreening) return 'new'
  if (episode?.isLastScreening) return 'final'

  return null
}

/**
 * Get a participant's screening programme status based on their episodes
 *
 * Returns 'new' if the participant's current or only episode is their first
 * screening, 'final' if it is their last routine screening, or null if
 * neither category applies (hidden when null)
 *
 * @param {object} data - Session data
 * @param {string} participantId - Participant ID
 * @returns {string | null} 'new', 'final', or null
 */
const getParticipantScreeningProgrammeStatus = (data, participantId) => {
  const episodes = getEpisodesForParticipant(data, participantId)
  const episode = getCurrentEpisode(data, participantId) || episodes.at(-1)
  return getEpisodeScreeningProgrammeStatus(episode)
}

/**
 * Get the display label for a participant's screening programme status
 *
 * @param {string | null} status - Screening programme status
 * @returns {string | null} Display label, or null when there is no status
 */
const getScreeningProgrammeStatusLabel = (status) => {
  const statusLabels = {
    new: 'New to screening',
    final: 'Final screening invite'
  }

  return statusLabels[status] || null
}

/**
 * Get the tag colour for a participant's screening programme status
 *
 * @param {string | null} status - Screening programme status
 * @returns {string | null} Tag colour, or null when there is no status
 */
const getScreeningProgrammeStatusTagColour = (status) => {
  const statusColours = {
    new: 'green',
    final: 'red'
  }

  return statusColours[status] || null
}

/**
 * Get all of a participant's episodes, oldest first
 *
 * @param {object} data - Session data
 * @param {string} participantId - Participant ID
 * @returns {Array} Episodes in sequence order
 */
const getEpisodesForParticipant = (data, participantId) => {
  if (!participantId) return []

  const episodeIds = new Set(
    dataStore.state.episodeIdsByParticipant.get(participantId) || []
  )

  // Anything created this session exists only in _changes, so isn't in the
  // store's index. Nothing creates episodes at runtime today, but getEpisode
  // would find such a record and this shouldn't disagree with it.
  Object.values(data._changes?.episodes || {})
    .filter((episode) => episode.participantId === participantId)
    .forEach((episode) => episodeIds.add(episode.id))

  const episodes = [...episodeIds]
    .map((episodeId) => getEpisode(data, episodeId))
    .filter(Boolean)

  return episodes.sort(
    (a, b) => new Date(a.openedDate) - new Date(b.openedDate)
  )
}

/**
 * Get a participant's current episode - their most recent one that hasn't
 * closed. Returns null if every episode is closed (nothing in progress).
 *
 * @param {object} data - Session data
 * @param {string} participantId - Participant ID
 * @returns {object | null} The open episode, or null
 */
const getCurrentEpisode = (data, participantId) => {
  const episodes = getEpisodesForParticipant(data, participantId)

  return (
    [...episodes].reverse().find((episode) => !isEpisodeClosed(episode)) ?? null
  )
}

/**
 * Get an episode's appointments, oldest first
 *
 * @param {object} data - Session data
 * @param {object} episode - Episode object
 * @returns {Array} The episode's appointments
 */
const getEpisodeAppointments = (data, episode) => {
  if (!episode?.appointmentIds?.length) return []

  return episode.appointmentIds
    .map((appointmentId) => getAppointment(data, appointmentId))
    .filter(Boolean)
}

/**
 * Get the reading case covering an appointment's images.
 *
 * The single bridge from an appointment to its case. Everything that works in
 * appointment terms - the reading session, the workflow pages, the backlog -
 * comes through here once, at the edge, and passes the case onwards.
 *
 * @param {object} data - Session data
 * @param {object} appointment - Appointment object
 * @returns {object | null} The case, or null if the appointment produced no images
 */
const getReadingCase = (data, appointment) => {
  if (!appointment?.episodeId) return null

  const episode = getEpisode(data, appointment.episodeId)
  if (!episode) return null

  return getReadingCaseForAppointment(episode, appointment.id)
}

/**
 * Find a reading case by its own id, with the episode that holds it.
 *
 * Cases live inside episodes, so a case id on its own is not enough to reach
 * one - hence the store index. Callers that have an appointment should use
 * getReadingCase instead; this is for the case views, which are reached by case
 * id and need the episode anyway (for the participant and the appointment).
 *
 * @param {object} data - Session data
 * @param {string} caseId - Reading case ID
 * @returns {{ readingCase: object, episode: object } | null} Both, or null
 */
const getReadingCaseById = (data, caseId) => {
  if (!caseId) return null

  const episodeId = dataStore.state.episodeIdByReadingCase.get(caseId)

  // A case opened this session exists only in _changes, so isn't in the index
  const episode = episodeId
    ? getEpisode(data, episodeId)
    : Object.values(data._changes?.episodes || {}).find((candidate) =>
        getReadingCases(candidate).some(
          (readingCase) => readingCase.id === caseId
        )
      )

  if (!episode) return null

  const readingCase = getReadingCases(episode).find(
    (candidate) => candidate.id === caseId
  )

  return readingCase ? { readingCase, episode } : null
}

/**
 * Get an episode's reading cases, oldest first
 *
 * @param {object} episode - Episode object
 * @returns {Array} The cases
 */
const getEpisodeReadingCases = (episode) => {
  return getReadingCases(episode)
}

/**
 * Get the case that says where an episode's reading has got to - its latest.
 *
 * @param {object} episode - Episode object
 * @returns {object | null} The latest case, or null if the round has no images
 */
const getEpisodeReadingCase = (episode) => {
  return getLatestReadingCase(episode)
}

/**
 * Get an episode's reading outcome, from its latest case.
 *
 * The *latest* case, so a technical recall's re-screen supersedes the reading
 * that asked for it rather than the episode being stuck on the older answer.
 *
 * @param {object} episode - Episode object
 * @param {object} [settings] - Site settings object (data.settings)
 * @param {Array} [issuePeriods] - When the episode had an open issue (see
 *   getOpenIssuePeriods in issues.js)
 * @returns {string | null} The outcome, or null while reading is under way
 */
const getEpisodeReadingOutcome = (
  episode,
  settings = {},
  issuePeriods = []
) => {
  const latestCase = getLatestReadingCase(episode)
  return latestCase
    ? getReadingCaseOutcome(latestCase, settings, issuePeriods)
    : null
}

/**
 * Save a changed reading case back to its episode.
 *
 * Build a whole replacement case and pass it in - the one you read came out of
 * shared read-only data (see docs/data-conventions.md). reading-cases.js has
 * `withRead` / `withoutRead` for building those replacements.
 *
 * @param {object} data - Session data
 * @param {string} episodeId - Episode ID
 * @param {object} updatedCase - Whole replacement case record
 * @returns {object | null} The updated episode, or null if not found
 */
const updateReadingCase = (data, episodeId, updatedCase) => {
  const episode = getEpisode(data, episodeId)
  if (!episode) {
    console.warn(`updateReadingCase: no episode with id ${episodeId}`)
    return null
  }

  const readingCases = getReadingCases(episode).map((existing) =>
    existing.id === updatedCase.id ? updatedCase : existing
  )

  return updateEpisode(data, episodeId, { readingCases })
}

/**
 * Keep an episode's reading cases in step with one of its appointments.
 *
 * Called alongside syncEpisodeMammogramsForAppointment, because they answer the
 * same question from two sides: a new set of images is both a mammogram entry
 * and a new case to read. Undoing a screened status removes both again.
 *
 * @param {object} data - Session data
 * @param {object} appointment - The appointment whose status just changed
 * @returns {object | null} The updated episode, or null if nothing to do
 */
const syncReadingCasesForAppointment = (data, appointment) => {
  if (!appointment?.episodeId) return null

  const episode = getEpisode(data, appointment.episodeId)
  if (!episode) return null

  const existing = getReadingCases(episode)
  const otherCases = existing.filter(
    (readingCase) => readingCase.appointmentId !== appointment.id
  )

  if (!appointmentProducedImages(appointment)) {
    // No images from this appointment any more - drop its case. Any reads on it
    // go too, which is right: they were reads of images that didn't happen.
    if (otherCases.length === existing.length) return null
    return updateEpisode(data, episode.id, { readingCases: otherCases })
  }

  // Already has a case - leave it and its reads alone
  if (otherCases.length !== existing.length) return null

  const readingCases = [...existing, buildReadingCase(appointment)].sort(
    (a, b) => new Date(a.openedDate) - new Date(b.openedDate)
  )

  return updateEpisode(data, episode.id, { readingCases })
}

/**
 * Whether an episode has closed
 *
 * @param {object} episode - Episode object
 * @returns {boolean} True if closed
 */
const isEpisodeClosed = (episode) => {
  return episode?.stage === 'closed'
}

/**
 * Whether an episode is still open - anything that hasn't closed, whatever
 * stage it has reached
 *
 * @param {object} episode - Episode object
 * @returns {boolean} True if open
 */
const isEpisodeOpen = (episode) => {
  return Boolean(episode) && !isEpisodeClosed(episode)
}

/**
 * When this round's mammograms were taken, from the episode's own record.
 *
 * Null when the round has produced no images - not yet screened, did not
 * attend, cancelled. A round with no images has no mammogram date, which is
 * what stops a missed appointment showing as someone's last mammogram.
 *
 * @param {object} episode - Episode object
 * @returns {string | null} ISO date of the latest set, or null if never screened
 */
const getEpisodeMammogramDate = (episode) => {
  const entries = episode?.mammograms || []
  return entries[entries.length - 1]?.takenDate || null
}

/**
 * The participant's last mammogram on record, before today.
 *
 * Reads the mammogram entries across their episodes, so it works whether the
 * round was screened here (entry carries the appointment and site) or is only
 * held as a summary of a past round (entry carries the unit). This is what
 * "most recent mammogram on record" means on a participant record.
 *
 * @param {object} data - Session data
 * @param {string} participantId - Participant ID
 * @returns {object | null} { date, location, type }, or null if none on record
 */
const getLastMammogram = (data, participantId) => {
  const startOfToday = new Date().setHours(0, 0, 0, 0)

  // Every image set across their episodes, oldest first
  const taken = getEpisodesForParticipant(data, participantId)
    .flatMap((episode) => episode.mammograms || [])
    .filter(
      (entry) => entry.takenDate && new Date(entry.takenDate) < startOfToday
    )
    .sort((a, b) => new Date(a.takenDate) - new Date(b.takenDate))

  const latest = taken[taken.length - 1]
  if (!latest) return null

  const unit = data.breastScreeningUnits?.find(
    (each) => each.id === latest.breastScreeningUnitId
  )
  const location = unit?.locations?.find(
    (each) => each.id === latest.locationId
  )

  return {
    date: latest.takenDate,

    // The specific site where we know it (a round screened here); a summary
    // round only knows its unit
    location: location?.name || unit?.name || 'Not known',

    // Every round we hold is a screening round. When appointments gain a
    // `type` (mammogram / technical recall / assessment - future work), read
    // it from the appointment rather than assuming
    type: 'screening'
  }
}

/**
 * The participant's next booked appointment, if they have one.
 *
 * @param {object} data - Session data
 * @param {string} participantId - Participant ID
 * @returns {object | null} The appointment, or null if nothing is booked
 */
const getNextAppointment = (data, participantId) => {
  // From the start of today, not from this moment - an appointment earlier
  // today that hasn't happened yet is still their next one. Only appointments
  // still in play count; one that concluded this morning is not "next".
  const startOfToday = new Date().setHours(0, 0, 0, 0)

  const upcoming = getEpisodesForParticipant(data, participantId)
    .filter(isEpisodeOpen)
    .flatMap((episode) => getEpisodeAppointments(data, episode))
    .filter(
      (appointment) =>
        new Date(appointment.timing?.startTime) >= startOfToday &&
        isActive(appointment.status)
    )
    .sort((a, b) => new Date(a.timing.startTime) - new Date(b.timing.startTime))

  return upcoming[0] || null
}

/**
 * Human name for an episode. Episodes are named by date, not number -
 * people say "the March 2026 episode" or "the current episode", they don't
 * count rounds. Dated by when its mammograms were taken; a round with no
 * images yet (or that never got them) dates by when it opened.
 *
 * @param {object} episode - Episode object
 * @returns {string} Label like "March 2026 episode"
 */
const getEpisodeLabel = (episode) => {
  const date = getEpisodeMammogramDate(episode) || episode?.openedDate
  if (!date) return 'Episode'

  return `${formatMonthYear(date)} episode`
}

/**
 * Display text for an episode's stage
 *
 * @param {string} stage - Episode stage
 * @returns {string} Label to show
 */
const getEpisodeStageText = (stage) => {
  return EPISODE_STAGE_TAGS[stage]?.label || 'Unknown'
}

/**
 * Tag colour for an episode's stage
 *
 * @param {string} stage - Episode stage
 * @returns {string} NHS tag colour
 */
const getEpisodeStageTagColour = (stage) => {
  return EPISODE_STAGE_TAGS[stage]?.colour || 'grey'
}

/**
 * Display text for an episode's outcome
 *
 * @param {string} outcome - Episode outcome
 * @returns {string} Label to show
 */
const getEpisodeOutcomeText = (outcome) => {
  return EPISODE_OUTCOME_TAGS[outcome]?.label || 'Unknown'
}

/**
 * Tag colour for an episode's outcome
 *
 * @param {string} outcome - Episode outcome
 * @returns {string} NHS tag colour
 */
const getEpisodeOutcomeTagColour = (outcome) => {
  return EPISODE_OUTCOME_TAGS[outcome]?.colour || 'grey'
}

/**
 * Update an episode, persisting the change across requests.
 *
 * Build a whole replacement record - never mutate the one you read, it's
 * frozen (see docs/data-conventions.md).
 *
 * @param {object} data - Session data
 * @param {string} episodeId - Episode ID
 * @param {object} updates - Fields to merge into the episode
 * @returns {object | null} The updated episode, or null if not found
 */
const updateEpisode = (data, episodeId, updates) => {
  const episode = getEpisode(data, episodeId)
  if (!episode) {
    console.warn(`updateEpisode: no episode with id ${episodeId}`)
    return null
  }

  const updatedEpisode = { ...episode, ...updates }

  // Replace in the request's episodes array so later reads in this request
  // see the change, then record it so it survives to the next request
  const index = data.episodes?.findIndex(
    (candidate) => candidate.id === episodeId
  )
  if (index >= 0) {
    data.episodes[index] = updatedEpisode
  }
  recordEpisodeChange(data, updatedEpisode)

  return updatedEpisode
}

/**
 * Advance an episode to a new stage, appending to its stageHistory.
 *
 * Stage moves are not validated: any stage can follow any other. Moving to
 * `closed` sets closedDate, and takes the final outcome if one is given.
 * Moving *off* closed reopens the episode - the outcome and closedDate are
 * cleared, because an open episode has neither (undoing a cancellation is the
 * path that gets here).
 *
 * @param {object} data - Session data
 * @param {string} episodeId - Episode ID
 * @param {string} stage - New stage
 * @param {object} [options]
 * @param {string} [options.outcome] - Final outcome, when closing
 * @returns {object | null} The updated episode, or null if not found
 */
const updateEpisodeStage = (data, episodeId, stage, options = {}) => {
  const episode = getEpisode(data, episodeId)
  if (!episode) {
    console.warn(`updateEpisodeStage: no episode with id ${episodeId}`)
    return null
  }

  if (!EPISODE_STAGES.includes(stage)) {
    console.warn(`updateEpisodeStage: unknown stage "${stage}"`)
  }

  // Already there - nothing to record
  if (episode.stage === stage) return episode

  const timestamp = new Date().toISOString()

  const updates = {
    stage,
    stageHistory: [...(episode.stageHistory || []), { stage, timestamp }]
  }

  if (stage === 'closed') {
    updates.closedDate = timestamp
    if (options.outcome) updates.outcome = options.outcome
  } else if (isEpisodeClosed(episode)) {
    // Reopening: it has no result any more, and it isn't closed
    updates.outcome = null
    updates.closedDate = null
  }

  return updateEpisode(data, episodeId, updates)
}

/**
 * Keep an episode's mammograms record in step with one of its appointments.
 *
 * Called from updateAppointmentStatus alongside advanceEpisodeForAppointmentStatus: an
 * appointment reaching a screened status writes its entry, and leaving one
 * (an undo) removes it. Recording the fact at the moment it happens is what
 * lets everything downstream trust episode.mammograms instead of re-deriving
 * "were they screened" from appointment timing.
 *
 * Unlike stage moves this applies whichever of the episode's appointments
 * changed - images from an earlier appointment still exist when a re-screen
 * supersedes it.
 *
 * @param {object} data - Session data
 * @param {object} appointment - The appointment whose status just changed
 * @returns {object | null} The updated episode, or null if nothing to do
 */
const syncEpisodeMammogramsForAppointment = (data, appointment) => {
  if (!appointment?.episodeId) return null

  const episode = getEpisode(data, appointment.episodeId)
  if (!episode) return null

  const existing = episode.mammograms || []
  const otherEntries = existing.filter(
    (entry) => entry.appointmentId !== appointment.id
  )

  if (!appointmentProducedImages(appointment)) {
    // No images from this appointment - drop its entry if it had one
    if (otherEntries.length === existing.length) return null
    return updateEpisode(data, episode.id, { mammograms: otherEntries })
  }

  const entries = [
    ...otherEntries,
    buildMammogramEntry(appointment, getClinic(data, appointment.clinicId))
  ].sort((a, b) => new Date(a.takenDate) - new Date(b.takenDate))

  return updateEpisode(data, episode.id, { mammograms: entries })
}

/**
 * Move an appointment's episode to wherever the appointment's status leaves it.
 *
 * Called from updateAppointmentStatus, so the episode keeps step with its
 * appointment without every route having to know episodes exist.
 *
 * Only the episode's *latest* appointment moves it. An episode with more than
 * one (a technical recall) is where its most recent appointment has got to -
 * changing an earlier one, or an appointment that has been superseded, must
 * not drag the whole round backwards. This matches how the generator settles
 * seed episodes, which reads the latest appointment too.
 *
 * @param {object} data - Session data
 * @param {object} appointment - The appointment whose status just changed
 * @returns {object | null} The updated episode, or null if nothing to do
 */
const advanceEpisodeForAppointmentStatus = (data, appointment) => {
  if (!appointment?.episodeId) return null

  const episode = getEpisode(data, appointment.episodeId)
  if (!episode) return null

  const latestAppointmentId =
    episode.appointmentIds?.[episode.appointmentIds.length - 1]
  if (latestAppointmentId && latestAppointmentId !== appointment.id) return null

  const destination = EPISODE_STAGE_BY_APPOINTMENT_STATUS[appointment.status]
  if (!destination) return null

  return updateEpisodeStage(data, appointment.episodeId, destination.stage, {
    outcome: destination.outcome
  })
}

/**
 * Move an appointment's episode to wherever its reading outcome leaves it.
 *
 * Deliberately NOT called when a read is saved. Two opinions and a computed
 * outcome is not a finalised result: there is no finalisation step in the
 * app yet, so writing a read leaves the episode in `reading`. This is what
 * that finalisation step should call once it exists.
 *
 * The seed generator uses the same map to settle rounds read long enough ago
 * that they would have been finalised by now.
 *
 * @param {object} data - Session data
 * @param {object} appointment - The appointment that was read
 * @param {string} readingOutcome - Outcome from getReadingCaseOutcome
 * @returns {object | null} The updated episode, or null if nothing to do
 */
const advanceEpisodeForReadingOutcome = (data, appointment, readingOutcome) => {
  if (!appointment?.episodeId) return null

  const destination = EPISODE_STAGE_BY_READING_OUTCOME[readingOutcome]
  if (!destination) return null

  return updateEpisodeStage(data, appointment.episodeId, destination.stage, {
    outcome: destination.outcome
  })
}

module.exports = {
  EPISODE_STAGES,
  EPISODE_OUTCOMES,
  EPISODE_STAGE_BY_APPOINTMENT_STATUS,
  EPISODE_STAGE_BY_READING_OUTCOME,
  appointmentProducedImages,
  buildMammogramEntry,
  getEpisode,
  isFirstScreening,
  isLastScreening,
  getEpisodeScreeningProgrammeStatus,
  getParticipantScreeningProgrammeStatus,
  getScreeningProgrammeStatusLabel,
  getScreeningProgrammeStatusTagColour,
  getEpisodesForParticipant,
  getCurrentEpisode,
  getEpisodeAppointments,
  getReadingCase,
  getReadingCaseById,
  getEpisodeReadingCases,
  getEpisodeReadingCase,
  getEpisodeReadingOutcome,
  updateReadingCase,
  syncReadingCasesForAppointment,
  getEpisodeMammogramDate,
  getLastMammogram,
  getNextAppointment,
  getEpisodeLabel,
  getEpisodeStageText,
  getEpisodeStageTagColour,
  getEpisodeOutcomeText,
  getEpisodeOutcomeTagColour,
  isEpisodeClosed,
  isEpisodeOpen,
  updateEpisode,
  updateEpisodeStage,
  syncEpisodeMammogramsForAppointment,
  advanceEpisodeForAppointmentStatus,
  advanceEpisodeForReadingOutcome
}
