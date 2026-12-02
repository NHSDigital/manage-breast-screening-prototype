// app/lib/generators/appointment-note-generator.js

const { faker } = require('@faker-js/faker')
const weighted = require('weighted')

// Categories of appointment notes with realistic examples
const NOTE_CATEGORIES = {
  medical: {
    weight: 0.1,
    notes: [
      `Pain in left breast, GP thinks it's blocked ducts and has given antibiotics`,
      'Aching on left side',
      'Shoulder pain'
    ]
  },

  familyHistory: {
    weight: 0.15,
    notes: [
      'Family history of breast cancer (both sisters)',
      'Maternal cousin breast cancer at 46 years',
      'Sister breast cancer at 50 years',
      'Family history of cancer - grandma at 40 years old'
    ]
  },

  mammogramProcedure: {
    weight: 0.25,
    notes: [
      'Very nervous',
      'Unable to tolerate full compression',
      'Difficulty with compression, consent given to complete',
      'Difficult, kept moving, pulled out of machine, compression sensitive'
    ]
  },

  communication: {
    weight: 0.2,
    notes: [
      'No English spoken, very basic English',
      'No English, speaks Hindi',
      'No English, speaks Punjabi',
      'Learning difficulties, refused to come into the room'
    ]
  },

  personal: {
    weight: 0.3,
    notes: [
      'Husband has stage 4 cancer, feeling sad',
      'Going on holiday next week, may be difficult to contact',
      'Away for 3 weeks from next Monday, use mobile number only',
      'Prefers appointment letters sent to work address',
      'Recently bereaved, may need extra support',
      'Caring for elderly parent, limited availability for follow-up'
    ]
  }
}

/**
 * Generate an appointment note for an appointment
 *
 * The note is chosen whether or not it is kept, so changing the rate doesn't
 * change the random choices made after it.
 *
 * @param {object} options - Generation options
 * @param {boolean} options.isScheduled - Whether the appointment is scheduled (not yet happened)
 * @param {boolean} options.isCompleted - Whether the appointment is completed
 * @param {number} [options.probability] - Probability of a note for scheduled or completed appointments
 * @returns {string | null} Appointment note or null if no note should be generated
 */
const generateAppointmentNote = (options = {}) => {
  const {
    isScheduled = false,
    isCompleted = false,
    probability: noteProbability = 0.2
  } = options

  // Only scheduled and completed appointments have notes
  const probability = isScheduled || isCompleted ? noteProbability : 0

  const hasNote = Math.random() < probability

  // Build weights object for category selection
  const categoryWeights = {}
  Object.entries(NOTE_CATEGORIES).forEach(([categoryName, config]) => {
    categoryWeights[categoryName] = config.weight
  })

  // Select a category
  const selectedCategory = weighted.select(categoryWeights)
  const categoryConfig = NOTE_CATEGORIES[selectedCategory]

  // Select a random note from that category
  const note = faker.helpers.arrayElement(categoryConfig.notes)

  return hasNote ? note : null
}

module.exports = {
  generateAppointmentNote,
  // Export for testing
  NOTE_CATEGORIES
}
