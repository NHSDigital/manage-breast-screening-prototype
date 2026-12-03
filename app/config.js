// app/config.js

// Use this file to change prototype configuration.
const path = require('path')

module.exports = {
  // Service name
  serviceName: 'Run breast screening in England',

  // Port to run nodemon on locally
  port: 3000,

  // Automatically stores form data, and send to all views
  useAutoStoreData: 'true',

  // Enable or disable built-in docs and examples.
  useDocumentation: true,

  paths: {
    generatedData: path.join(__dirname, 'data/generated'),
    // A real image pack. Never commit one or put it under app/assets or
    // public. See docs/mammogram-images.md.
    realImages: path.resolve(
      process.env.REAL_IMAGES_PATH || path.join(__dirname, '../real-images')
    )
  },

  // Sharing changes between browsers, for testing with several users at once.
  // See docs/data-conventions.md.
  sharedData: {
    // 'off' (Browsers that join: a browser shares only once it starts shared
    // data, the rest keep their own changes), 'on' (every browser shares) or
    // 'room' (browsers in the same room share). Can be changed from /settings
    // until the server restarts.
    mode: (process.env.SHARED_DATA_MODE || 'off').trim().toLowerCase(),
    // Rooms browsers can join in 'room' mode. Their data resets on restart.
    rooms: ['Research 1', 'Research 2']
  },

  // Clinic settings
  clinics: {
    // Default length of a clinic slot. Can be changed from /settings
    slotDurationMinutes: 8,

    // Date range for generating data
    // Only the current period is generated in full. Past screening rounds are
    // summary-level historic episodes, not whole clinics and appointments.
    daysToGenerate: 13,
    daysBeforeToday: 11,

    simulatedTime: '10:30' // 24h format
  },
  reading: {
    blindReading: 'true', // Enable blind reading
    urgentThreshold: 10, // 10 days and over
    priorityThreshold: 7, // 7 days and over
    // Default for the "Mammogram images" setting: 'diagrams' or 'real'. Real
    // images are used for reading only, and only when a pack is present. See
    // docs/mammogram-images.md.
    mammogramImageSource: (process.env.MAMMOGRAM_IMAGE_SOURCE || 'diagrams')
      .trim()
      .toLowerCase(),
    // How long entering the real images access code unlocks them for. See
    // app/lib/real-images-access.js
    realImagesAccessHours: 4,
    // View order for mammogram display: 'cc-first' or 'mlo-first'
    // Right breast views always on left, left breast views on right
    mammogramViewOrder: 'cc-first',
    // How many earlier studies (priors) the PACS viewer offers, newest first.
    // Higher-risk participants are screened yearly, so can have many
    maxPriorStudiesInViewer: 3,
    // Distribution of image set tags (must sum to 1.0)
    // These are the base weights - they get adjusted based on appointment context
    // (symptoms, imperfect images, etc.)
    opinionBannerDurationMs: 3000,
    mammogramTagWeights: {
      normal: 0.7,
      abnormal: 0.15,
      indeterminate: 0.1,
      technical: 0.05
    }
  },
  screening: {
    outcomes: {
      screening: {
        clear: 0.95,
        needs_further_tests: 0.04,
        cancer_detected: 0.01
      },
      assessment: {
        clear: 0.4,
        needs_further_tests: 0.45,
        cancer_detected: 0.15
      }
    }
  },

  // Data generation settings
  generation: {
    // Seed for the random choices in seed data. The same seed gives the same
    // participants, clinics and bookings each time data is generated, on any
    // day. Change it to get a different set. Changes to the generators or to
    // other generation settings also change the result.
    seed: 'rubie',
    numberOfParticipants: 1000,
    // Chance of each slot being booked, except in today's screening clinics
    bookingProbability: 0.8,
    // Default bookings in today's screening clinics, as a percentage of their
    // slots. Over 100 is overbooking. Can be changed from /settings
    todaysBookingPercent: 130,
    // Default did not attend rate in today's finished screening clinics, as a
    // percentage. Can be changed from /settings
    todaysDidNotAttendPercent: 10,
    previousMammogramRate: 0.05, // Rate of completed appointments with recorded previous mammograms

    // Cap on summary-level past screening rounds per participant. How many they
    // actually get follows from their age and screening interval - this only
    // bounds how much history we hold for the longest-screened participants.
    maxHistoricEpisodesPerParticipant: 6
  }
}
