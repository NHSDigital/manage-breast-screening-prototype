// app/data/session-data-defaults.js

const _ = require('lodash')
const users = require('./users')
// Used to simulate in prototype
const breastScreeningUnits = require('./breast-screening-units')
// All breast screening units
const allBreastScreeningUnits = require('./all-breast-screening-units')
const medicalHistoryTypes = require('./medical-history-types')
const screeningRooms = require('./screening-rooms')
const path = require('path')
const fs = require('fs')
const { needsRegeneration } = require('../lib/utils/regenerate-data')
const config = require('../config')
const repeatReasons = require('./repeat-reasons')
const symptomTypes = require('./symptom-types')
const abnormalityTypes = require('./abnormality-types')
const {
  DEFAULT_SEED_DATA_PROFILE,
  SEED_DATA_PROFILES,
  createSeedProfilesState
} = require('../lib/generators/seed-profiles')
const {
  GENERATION_SETTINGS_DEFAULTS
} = require('../lib/generators/generation-options')

// Check if generated data folder exists and create if needed
const generatedDataPath = path.join(__dirname, 'generated')
if (!fs.existsSync(generatedDataPath)) {
  fs.mkdirSync(generatedDataPath)
}

let generationInfo = {
  generatedAt: 'Never',
  seedDataProfile: DEFAULT_SEED_DATA_PROFILE,
  stats: { participants: 0, clinics: 0, appointments: 0, episodes: 0 }
}

// Load generation info
const generationInfoPath = path.join(generatedDataPath, 'generation-info.json')
if (fs.existsSync(generationInfoPath)) {
  try {
    generationInfo = JSON.parse(fs.readFileSync(generationInfoPath))
  } catch (err) {
    console.warn('Error reading generation info:', err)
  }
}

if (!generationInfo.seedDataProfile) {
  generationInfo.seedDataProfile = DEFAULT_SEED_DATA_PROFILE
}

if (!SEED_DATA_PROFILES[generationInfo.seedDataProfile]) {
  generationInfo.seedDataProfile = DEFAULT_SEED_DATA_PROFILE
}

// Generate or load data
if (needsRegeneration(generationInfo)) {
  console.log('Generating new seed data...')
  require('../lib/generate-seed-data.js')({
    seedDataProfile: generationInfo.seedDataProfile
  })

  // Reload generation info written by the generator
  if (fs.existsSync(generationInfoPath)) {
    try {
      generationInfo = JSON.parse(fs.readFileSync(generationInfoPath))
    } catch (err) {
      console.warn('Error reading generation info after regeneration:', err)
    }
  }

  if (!generationInfo.seedDataProfile) {
    generationInfo.seedDataProfile = DEFAULT_SEED_DATA_PROFILE
  }

  // The shared data store may already have loaded the stale files (require
  // order at boot), so reload it now the generator has written fresh ones
  require('../lib/data-store').reload()
}

// The generated collections (participants, clinics, appointments) are NOT loaded
// here: they live in the shared data store (app/lib/data-store.js) and are
// attached to each request by middleware in app/routes.js, so they never get
// copied into (or serialised with) sessions. Same for generationInfo.

const defaultSettings = {
  darkMode: 'false',
  compactMode: 'false',
  debugMode: 'false',
  showEnvironmentBanner: 'true',
  mammogramViewOrder: 'cc-first', // 'cc-first' | 'mlo-first'
  modalForms: 'true',
  seedProfiles: {
    ...createSeedProfilesState(),
    selectedKey: generationInfo.seedDataProfile
  },
  // Seed and clinic options for regenerating data (the Clinics section)
  generation: _.cloneDeep(GENERATION_SETTINGS_DEFAULTS),
  appointment: {
    confirmIdentityOnCheckIn: 'true',
    manualImageCollection: 'false',
    showParticipantSection: 'true',
    useCondensedReviewSummaries: 'true',
    addedToWorklist: 'true',
    // Hidden by default so research participants do not see hand over yet
    handOver: 'false',
    imageStreaming: {
      enabled: 'true',
      intervalMs: '3000'
    }
  },
  reading: {
    blindReading: config.reading.blindReading,
    mammogramImageSource: config.reading.mammogramImageSource, // 'diagrams' | 'real'
    confirmNormal: 'false',
    confirmNormalWithDetails: 'false',
    confirmTechnicalRecall: 'false',
    confirmRecallForAssessment: 'true',
    showRemaining: 'true',
    autoOpenPacsViewer: 'false',
    pacsScreens: 'two', // 'two' (a window per monitor) | 'one' (one landscape window)
    pacsPriorsLayout: 'side', // 'side' (current on screen 1, prior on screen 2) | 'top' (prior above current)
    pacsCurrentLayout: 'by-breast', // 'by-breast' (a breast per screen) | 'by-view' (CCs on one screen, MLOs on the other)
    enableOpinionDelay: 'true',
    annotationsMode: 'with-images-simple', // 'without-images' | 'with-images-simple' | 'with-images' | 'with-images-progressive'
    secondReaderComparison: 'off', // 'early' | 'late' | 'off'
    compareWhen: 'non_normal', // 'non_normal' | 'discordant_only'
    finalisationDelay: 'never', // minutes before reads auto-finalise; '0' immediate | 'never' manual only
    lazySessions: 'true',
    defaultSessionSize: '25',
    arbitration: {
      policy: 'discordant_only', // 'discordant_only' | 'all_recalls' | 'all_non_normal'
      showReads: 'on_demand', // 'blind' | 'on_demand' - when the original reads appear on the opinion page
      revealStyle: 'tabs', // 'expander' | 'card' | 'modal' | 'tabs' - how on_demand presents the reads
      confirmDecision: 'true', // show the review page before saving an arbitration decision
      hideReadsUntilArbitrated: 'true', // overview hides the original opinions until the case is arbitrated
      lazySessions: 'true'
    }
  }
}

const defaults = {
  users,
  currentUserId: users[0].id,
  currentUser: users[0],
  currentScreeningRoom: screeningRooms[0].id,
  breastScreeningUnits,
  allBreastScreeningUnits,
  screeningRooms,
  config,
  settings: defaultSettings,
  defaultSettings,
  medicalHistoryTypes,
  repeatReasons,
  symptomTypes,
  abnormalityTypes
}

// Load local overrides if they exist (gitignored, not committed)
let localOverrides = {}
try {
  localOverrides = require('./session-data-defaults.local')
} catch (err) {
  // No local overrides file - that's fine
}

module.exports = _.merge({ ...defaults }, localOverrides)
