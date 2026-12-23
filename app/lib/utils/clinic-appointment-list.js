// app/lib/utils/clinic-appointment-list.js
//
// The filters on a clinic's appointment list, declared as filter groups for
// the generic helpers in filter-list.js. Rows are the clinic's appointments.
//
// Mirrors participant-list.js and reading-case-list.js, which do the same job
// for their lists.

const { isSpecialAppointment } = require('./status')
const { isFirstScreening, isLastScreening } = require('./episodes')
const {
  getAppointmentMammographerIds,
  getAppointmentOwnerId
} = require('./roles-and-permissions')
const { formatUserName, sortUsersByName } = require('./users')

// Who to match a row on in the mammographer filter. A claimed appointment
// hasn't started, so nobody has worked on it yet, but it is its claimant's
const getFilterMammographerIds = (appointment) =>
  appointment?.status === 'claimed'
    ? [getAppointmentOwnerId(appointment)].filter(Boolean)
    : getAppointmentMammographerIds(appointment)

/**
 * The filters offered on a clinic's appointment list.
 *
 * The mammographer options come from the clinic's own appointments, so they
 * are only the people working that clinic. Sorted by first name.
 *
 * @param {object} data - Session data
 * @param {Array} appointments - The clinic's appointments
 * @returns {Array} Filter groups
 */
const getClinicFilterGroups = (data = {}, appointments = []) => {
  const appointmentTypeMatchers = {
    special: (appointment) => isSpecialAppointment(appointment),
    new: (appointment) => isFirstScreening(appointment, data),
    final: (appointment) => isLastScreening(appointment, data)
  }

  const mammographerIds = [
    ...new Set(appointments.flatMap(getFilterMammographerIds))
  ]
  const mammographers = sortUsersByName(
    mammographerIds
      .map((userId) => (data.users || []).find((user) => user.id === userId))
      .filter(Boolean)
  )

  return [
    {
      name: 'appointmentType',
      legend: 'Appointment type',
      options: [
        { value: 'special', label: 'Special appointments' },
        { value: 'new', label: 'New to screening' },
        { value: 'final', label: 'Final screening invite' }
      ],
      matches: (appointment, values) =>
        values.some((value) => appointmentTypeMatchers[value](appointment))
    },
    {
      name: 'mammographer',
      legend: 'Mammographers',
      options: mammographers.map((user) => ({
        value: user.id,
        label: formatUserName(user)
      })),
      matches: (appointment, values) =>
        getFilterMammographerIds(appointment).some((userId) =>
          values.includes(userId)
        )
    }
  ]
}

module.exports = {
  getAppointmentMammographerIds,
  getClinicFilterGroups
}
