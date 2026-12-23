// app/lib/utils/roles-and-permissions.js

const {
  getBreastImplantSides,
  isMedicalHistoryItemRemoved
} = require('./medical-information')
const { getUsername } = require('../../filters/nunjucks')

// Implanted devices that need a mammographer with implant imaging training.
// The prototype treats every device type as needing it - narrow this list if
// only some do.
const IMPLANT_IMAGING_DEVICE_TYPES = ['Cardiac device', 'Hickman line']

/**
 * Check if a user has a specific role
 *
 * @param {object} user - User object
 * @param {string} role - Role to check for
 * @returns {boolean} Whether user has the specified role
 */
const hasRole = (user, role) => {
  if (!user || !user.role || !Array.isArray(user.role)) return false
  return user.role.some(
    (userRole) => userRole.toLowerCase() === role.toLowerCase()
  )
}

/**
 * Check if a user has any of the specified roles
 *
 * @param {object} user - User object
 * @param {string[]} roles - Array of roles to check for
 * @returns {boolean} Whether user has any of the specified roles
 */
const hasAnyRole = (user, roles) => {
  if (!user || !user.role || !Array.isArray(user.role)) return false
  if (!Array.isArray(roles)) return hasRole(user, roles)

  return roles.some((role) => hasRole(user, role))
}

/**
 * Check if a user has all of the specified roles
 *
 * @param {object} user - User object
 * @param {string[]} roles - Array of roles to check for
 * @returns {boolean} Whether user has all of the specified roles
 */
const hasAllRoles = (user, roles) => {
  if (!user || !user.role || !Array.isArray(user.role)) return false
  if (!Array.isArray(roles)) return hasRole(user, roles)

  return roles.every((role) => hasRole(user, role))
}

/**
 * Check if a user has a specific permission
 *
 * Permissions sit alongside roles and cover specific things a user is trained
 * and signed off to do, such as imaging participants with implants.
 *
 * @param {object} user - User object
 * @param {string} permission - Permission to check for
 * @returns {boolean} Whether user has the specified permission
 */
const hasPermission = (user, permission) => {
  if (!user || !Array.isArray(user.permissions)) return false
  return user.permissions.some(
    (userPermission) =>
      userPermission.toLowerCase() === permission.toLowerCase()
  )
}

/**
 * Check if a user has any of the specified permissions
 *
 * @param {object} user - User object
 * @param {string[]} permissions - Array of permissions to check for
 * @returns {boolean} Whether user has any of the specified permissions
 */
const hasAnyPermission = (user, permissions) => {
  if (!Array.isArray(permissions)) return hasPermission(user, permissions)
  return permissions.some((permission) => hasPermission(user, permission))
}

// Breakdown of what on an appointment needs implant imaging training. Kept
// unexported so it doesn't become a Nunjucks filter.
const getImplantImagingNeeds = (appointment) => {
  const medicalHistory = appointment?.medicalInformation?.medicalHistory || {}

  const hasActiveBreastImplants = getBreastImplantSides(appointment).length > 0

  const hasActiveDevice = (medicalHistory.implantedMedicalDevice || []).some(
    (item) => {
      if (isMedicalHistoryItemRemoved(item)) return false
      const deviceType = Array.isArray(item.type) ? item.type[0] : item.type
      return IMPLANT_IMAGING_DEVICE_TYPES.includes(deviceType)
    }
  )

  return { hasActiveBreastImplants, hasActiveDevice }
}

/**
 * Check whether an appointment needs a user with implant imaging training
 *
 * Breast implants and implanted medical devices both need it, but only while
 * they are still in place - once removed, any clinician can image the
 * participant.
 *
 * @param {object} appointment - Appointment object
 * @returns {boolean} Whether implant imaging training is needed
 */
const requiresImplantImaging = (appointment) => {
  const { hasActiveBreastImplants, hasActiveDevice } =
    getImplantImagingNeeds(appointment)

  return hasActiveBreastImplants || hasActiveDevice
}

/**
 * Describe why an appointment needs a mammographer with implant imaging
 * training, for use in page content
 *
 * @param {object} appointment - Appointment object
 * @returns {string} Reason text, or '' when implant imaging is not needed
 */
const getImplantImagingReason = (appointment) => {
  const { hasActiveBreastImplants, hasActiveDevice } =
    getImplantImagingNeeds(appointment)

  if (hasActiveBreastImplants && hasActiveDevice) {
    return 'breast implants and an implanted medical device'
  }
  if (hasActiveBreastImplants) return 'breast implants'
  if (hasActiveDevice) return 'an implanted medical device'
  return ''
}

/**
 * Check whether a user is able to screen a given appointment
 *
 * Keeps the mapping from appointment needs to permissions in one place, so
 * call sites do not have to name permissions themselves.
 *
 * @param {object} user - User object
 * @param {object} appointment - Appointment object
 * @returns {boolean} Whether the user can screen this appointment
 */
const canUserScreenAppointment = (user, appointment) => {
  if (!isClinician(user)) return false
  if (requiresImplantImaging(appointment)) {
    return hasPermission(user, 'implantImaging')
  }
  return true
}

/**
 * Check if a user is a clinician
 *
 * @param {object} user - User object
 * @returns {boolean} Whether user is a clinician
 */
const isClinician = (user) => {
  return hasRole(user, 'clinician')
}

/**
 * Check if a user has an administrative role
 *
 * @param {object} user - User object
 * @returns {boolean} Whether user has administrative role
 */
const isAdministrative = (user) => {
  return hasRole(user, 'administrative')
}

/**
 * Check if a user has both clinical and administrative roles
 *
 * @param {object} user - User object
 * @returns {boolean} Whether user has both roles
 */
const isHybridUser = (user) => {
  return hasAllRoles(user, ['clinician', 'administrative'])
}

/**
 * Get all roles for a user as formatted string
 *
 * @param {object} user - User object
 * @param {string} separator - Separator between roles (default: ', ')
 * @returns {string} Formatted roles string
 */
const getRolesText = (user, separator = ', ') => {
  if (!user || !user.role || !Array.isArray(user.role)) return ''
  return user.role
    .map((role) => role.charAt(0).toUpperCase() + role.slice(1))
    .join(separator)
}

/**
 * Check if a user is the current user
 *
 * @param {object} user - User object to check
 * @returns {boolean} Whether this user is the current user
 */
const isCurrentUser = function (user) {
  const data = this.ctx.data
  if (!user || !data?.currentUser) return false
  if (typeof user === 'string') {
    return user === data.currentUser.id
  } else return user.id === data.currentUser.id
}

// Log entries that make their user the appointment's owner
const OWNERSHIP_ENTRY_TYPES = [
  'claimed',
  'started',
  'resumed',
  'paused',
  'picked_up',
  'taken_over'
]

/**
 * Get an appointment's activity log entries since it was last started, so
 * anything done before a discard doesn't count for the restart
 *
 * @param {object} appointment - Appointment object
 * @returns {Array<object>} Log entries, from the last start onwards
 */
const getEntriesSinceStart = (appointment) => {
  const activityLog = appointment?.activityLog || []
  const lastStartIndex = activityLog.findLastIndex(
    (entry) => entry.type === 'started'
  )
  return lastStartIndex === -1 ? [] : activityLog.slice(lastStartIndex)
}

const getCurrentUserId = (context) => {
  const currentUser = context?.ctx?.data?.currentUser
  return typeof currentUser === 'string' ? currentUser : currentUser?.id
}

/**
 * Get the id of the user who owns an appointment now: whoever last claimed,
 * started, resumed, paused, picked up or took it over. Nobody owns it before
 * it is claimed, while it waits after a hand over, or once it ends.
 *
 * @param {object} appointment - Appointment object
 * @returns {string | null} User id, or null if nobody owns it
 * @example
 * {{ appointment | getAppointmentOwnerId | getUsername }}
 */
const getAppointmentOwnerId = (appointment) => {
  return appointment?.attribution?.ownerId || null
}

/**
 * Check if the current user owns an appointment
 *
 * @param {object} appointment - Appointment object to check
 * @returns {boolean} Whether the current user owns the appointment
 */
const isOwnedByCurrentUser = function (appointment) {
  const currentUserId = getCurrentUserId(this)
  return Boolean(
    currentUserId && getAppointmentOwnerId(appointment) === currentUserId
  )
}

/**
 * Check if a user can hand an appointment over: only whoever is running it
 *
 * @param {object} appointment - Appointment object
 * @param {string} userId - Id of the user
 * @returns {boolean} Whether they can hand it over
 * @example
 * {% if appointment | canHandOverAppointment(currentUser.id) %}
 */
const canHandOverAppointment = (appointment, userId) => {
  return Boolean(
    userId &&
    appointment?.status === 'in_progress' &&
    getAppointmentOwnerId(appointment) === userId
  )
}

/**
 * Check if a user can release an appointment: only whoever has claimed it.
 * They are also the only one who can carry on to confirm identity, which
 * starts it.
 *
 * @param {object} appointment - Appointment object
 * @param {string} userId - Id of the user
 * @returns {boolean} Whether they hold the claim
 * @example
 * {% if appointment | canReleaseAppointment(currentUser.id) %}
 */
const canReleaseAppointment = (appointment, userId) => {
  return Boolean(
    userId &&
    appointment?.status === 'claimed' &&
    getAppointmentOwnerId(appointment) === userId
  )
}

/**
 * Check if a user can take over an appointment someone else has claimed, is
 * running or has paused. Waiting appointments are picked up instead.
 *
 * @param {object} appointment - Appointment object
 * @param {string} userId - Id of the user
 * @returns {boolean} Whether they can take it over
 * @example
 * {% if appointment | canTakeOverAppointment(currentUser.id) %}
 */
const canTakeOverAppointment = (appointment, userId) => {
  const ownerId = getAppointmentOwnerId(appointment)
  return Boolean(
    userId &&
    ['claimed', 'in_progress', 'paused'].includes(appointment?.status) &&
    ownerId &&
    ownerId !== userId
  )
}

/**
 * Get the display name of whoever is taking, or took, an appointment's
 * images: a user, or someone who isn't one. Recorded when imaging starts, or
 * earlier if someone is chosen.
 *
 * @param {object} appointment - Appointment object
 * @param {object} [options] - Display options, as accepted by getUsername
 * @returns {string} Their name, or '' if nobody is recorded yet
 * @example
 * {{ (appointment | getImagesTakenByName) or (currentUser.id | getUsername) }}
 */
const getImagesTakenByName = function (appointment, options = {}) {
  const { imagesTakenBy, imagesTakenByOtherName } =
    appointment?.attribution || {}
  if (imagesTakenBy) {
    return getUsername.call(this, imagesTakenBy, options)
  }
  return imagesTakenByOtherName || ''
}

/**
 * Get the ids of every user who worked on an appointment since it was last
 * started: who authorised imaging, who is taking the images, anyone else who
 * owned it, in the order they took it on, then whoever ended it. Under
 * IR(ME)R they are all operators, so this is also the list of operators.
 * Empty if it was never started.
 *
 * @param {object} appointment - Appointment object
 * @returns {Array<string>} User ids, without repeats
 */
const getAppointmentMammographerIds = (appointment) => {
  const attribution = appointment?.attribution || {}
  if (!attribution.startedBy) return []
  const ownerIds = getEntriesSinceStart(appointment)
    .filter((entry) => OWNERSHIP_ENTRY_TYPES.includes(entry.type))
    .map((entry) => entry.userId)
  return [
    ...new Set(
      [
        attribution.authorisedBy,
        attribution.imagesTakenBy,
        ...ownerIds,
        attribution.endedBy
      ].filter(Boolean)
    )
  ]
}

/**
 * Get the most recent hand over of an appointment since it was started
 *
 * @param {object} appointment - Appointment object
 * @returns {object | null} Log entry with userId and timestamp, or null if it hasn't been handed over
 * @example
 * {% set handOver = appointment | getLastHandOver %}
 * Handed over by {{ handOver.userId | getUsername }} at {{ handOver.timestamp | formatTimeString }}
 */
const getLastHandOver = (appointment) => {
  return (
    getEntriesSinceStart(appointment).findLast(
      (entry) => entry.type === 'handed_over'
    ) || null
  )
}

/**
 * Get the label for who gave an appointment that was never started its
 * final status, such as who cancelled it.
 *
 * @param {object} appointment - Appointment object
 * @returns {string} Label, or '' if it was started or hasn't ended
 * @example
 * {{ appointment | getEndedByLabel }} // 'Cancelled by'
 */
const getEndedByLabel = (appointment) => {
  const attribution = appointment?.attribution || {}
  if (attribution.startedBy || !attribution.endedBy) return ''
  const labels = {
    cancelled: 'Cancelled by',
    rescheduled: 'Reschedule requested by',
    did_not_attend: 'Marked as did not attend by'
  }
  return labels[appointment.status] || 'Ended by'
}

// What ending an appointment is called, by the status it ended with.
// Completing isn't listed: it's implied by the status.
const ENDED_ACTIONS = {
  cancelled: 'cancelled appointment',
  rescheduled: 'requested reschedule'
}
const COMPLETED_STATUSES = ['complete', 'partially_screened']

// Everyone who worked on an appointment with what they did, in the order of
// getAppointmentMammographerIds. Someone taking the images who isn't a user
// has a name and no id, and comes after whoever authorised imaging.
const getAppointmentPeople = function (appointment, options = {}) {
  const attribution = appointment?.attribution || {}
  const hasImagingStarted = getEntriesSinceStart(appointment).some(
    (entry) => entry.type === 'imaging_started'
  )
  const imagesAction = hasImagingStarted ? 'took images' : 'taking images'
  const endedAction = COMPLETED_STATUSES.includes(appointment?.status)
    ? null
    : ENDED_ACTIONS[appointment?.status] || 'ended appointment'

  const people = getAppointmentMammographerIds(appointment).map((id) => ({
    id,
    name: getUsername.call(this, id, options),
    hasAuthorised: id === attribution.authorisedBy,
    isTakingImages: id === attribution.imagesTakenBy,
    hasEnded: id === attribution.endedBy
  }))

  if (!attribution.imagesTakenBy && attribution.imagesTakenByOtherName) {
    const otherPerson = {
      id: null,
      name: attribution.imagesTakenByOtherName,
      hasAuthorised: false,
      isTakingImages: true,
      hasEnded: false
    }
    people.splice(attribution.authorisedBy ? 1 : 0, 0, otherPerson)
  }

  return people.map((person) => ({
    ...person,
    actions: [
      ...(person.hasAuthorised ? ['authorised imaging'] : []),
      ...(person.isTakingImages ? [imagesAction] : []),
      ...(person.hasEnded && endedAction ? [endedAction] : [])
    ]
  }))
}

/**
 * Get everyone who worked on an appointment, with what they did, for
 * showing in full: who authorised imaging, who is taking the images, anyone
 * else who owned it, then whoever ended it (with what they did, unless they
 * completed it). Someone who did more than one of these is listed once.
 *
 * @param {object} appointment - Appointment object
 * @param {object} [options] - Display options, as accepted by getUsername
 * @returns {{label: string, people: Array<{id: (string|null), name: string, actions: Array<string>}>}} Display label and people with what they did
 * @example
 * {{ appointment | getAppointmentMammographerSummary({ identifyCurrentUser: true }) }}
 */
const getAppointmentMammographerSummary = function (appointment, options = {}) {
  const people = getAppointmentPeople
    .call(this, appointment, options)
    .map(({ id, name, actions }) => ({ id, name, actions }))
  return {
    label: people.length === 1 ? 'Mammographer' : 'Mammographers',
    people
  }
}

/**
 * Get the names of everyone who worked on an appointment, most relevant
 * first, for tight spaces: who is taking the images, who authorised imaging,
 * then anyone else who owned it. Take the first for a single name.
 *
 * @param {object} appointment - Appointment object
 * @param {object} [options] - Display options, as accepted by getUsername
 * @param {boolean} [options.currentUserFirst=false] - Put the current user first if they were involved
 * @returns {Array<string>} Names in display order
 * @example
 * {{ appointment | getAppointmentMammographerNames({ identifyCurrentUser: true, currentUserFirst: true }) | join(", ") }}
 */
const getAppointmentMammographerNames = function (appointment, options = {}) {
  const people = getAppointmentPeople.call(this, appointment, options)
  const currentUserId = getCurrentUserId(this)
  const rank = (person) => {
    if (options.currentUserFirst && person.id && person.id === currentUserId) {
      return 0
    }
    if (person.isTakingImages) return 1
    if (person.hasAuthorised) return 2
    return 3
  }
  // Array sort is stable, so people of the same rank keep their order
  return [...people]
    .sort((a, b) => rank(a) - rank(b))
    .map((person) => person.name)
}

module.exports = {
  hasRole,
  hasAnyRole,
  hasAllRoles,
  hasPermission,
  hasAnyPermission,
  requiresImplantImaging,
  getImplantImagingReason,
  canUserScreenAppointment,
  isClinician,
  isAdministrative,
  isHybridUser,
  getRolesText,
  isCurrentUser,
  getAppointmentOwnerId,
  isOwnedByCurrentUser,
  canHandOverAppointment,
  canReleaseAppointment,
  canTakeOverAppointment,
  getImagesTakenByName,
  getAppointmentMammographerIds,
  getAppointmentMammographerSummary,
  getAppointmentMammographerNames,
  getEndedByLabel,
  getEntriesSinceStart,
  getLastHandOver,
  OWNERSHIP_ENTRY_TYPES
}
