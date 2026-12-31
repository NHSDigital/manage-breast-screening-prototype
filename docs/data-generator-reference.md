# Data Generator Reference

This document explains the architecture and patterns used in the seed data generation system.

## Overview

The prototype uses generators to create realistic test data for participants, episodes, appointments, and associated medical information. Data generation follows a hierarchical pattern where each generator can be configured, overridden, and tested independently.

## Architecture

### Data Flow

The main orchestrator is `generate-seed-data.js` which calls generators in sequence:

```
generate-seed-data.js (main orchestrator)
  │
  ├─> participant-generator.js
  │     Creates test participants (with overrides from test scenarios)
  │     Creates random participants
  │     Can create additional participants on-demand during clinic generation
  │
  ├─> clinic-generator.js
  │     Creates clinics with slots for each BSU
  │
  ├─> episode-generator.js + appointment-generator.js
  │     Every appointment sits inside an episode (the screening round it
  │     belongs to). For each filled slot: generateEpisode() creates the
  │     episode first, then generateAppointment() creates the appointment,
  │     and the two are linked both ways (episode.appointmentIds /
  │     appointment.episodeId)
  │     │
  │     └─> medical-information/ generators (for completed and in-progress
  │           appointments)
  │           ├─> symptoms-generator.js
  │           ├─> hrt-pregnancy-and-breastfeeding-generator.js
  │           ├─> other-medical-information-generator.js
  │           ├─> breast-features-generator.js
  │           └─> medical-history-generator.js
  │
  ├─> reading-generator.js
  │     Adds reading/outcome data to appointments
  │     finaliseEpisodeStage() then sets each episode's stage/outcome from
  │     its appointments and reads
  │
  ├─> episode-generator.js (historic episodes)
  │     generateHistoricEpisodes() adds summary-level past screening rounds
  │     per participant (outcome-first: dates, outcome and a
  │     mammogramSummary — no appointments or reads).
  │     checkEpisodes() validates the combined result
  │
  └─> issue-generator.js
        generateIssues() seeds open and resolved issues on current episodes
        (see docs/issues.md). checkIssues() confirms every link resolves
```

**Key points:**
- Generators are called sequentially by the main orchestrator
- Every appointment belongs to an episode; episodes are created first
- Medical information is generated for completed and in-progress appointments
- Participants are mostly created upfront, but can be generated on-demand
- Reading data is added after all appointments are created, then episode stages are finalised
- Issues are generated last, from the finished episodes, and written to their own `issues.json`
- Historic episodes are summary-level only — see `docs/data-conventions.md` for the episode data model

### Seeded randomness

Generation is repeatable: the same seed and generation options give the same participants, clinics, bookings and statuses every time, on any day. Both are recorded in `generation-info.json` (`seed`, `clinicTime` and the normalised `options`).

Generators use `Math.random` and faker as normal. `generate-seed-data.js` seeds both with `seedRandomness()` at the start of each stage, and again for each day, each clinic and each participant made during booking, then puts the original `Math.random` back so ids made while the prototype is used stay random. Seeds are built from day offsets (`day0` is today), not dates, so the data moves with today.

Who is booked into which slot comes from a separate sequence for each clinic (`bookingRandom`), so a setting that changes statuses, such as the clinic time or a clinic's state, does not change who is booked. Changing the generator code changes the result.

Today is generated after the other days, and today's pool of participants is split between today's clinics, so today's options can't change who is booked on other days, and overbooking one clinic doesn't change the others.

To keep this working:
- Use `Math.random` or faker, not other sources of randomness such as `crypto`
- Compare times with the clinic time (the `clinicTime` option), not the real time, so the result doesn't depend on when generation runs
- Use `bookingRandom` for anything that decides who is booked into a slot, and give anything optional its own sequence (`createSeededRandom`), as today's slot capacities (`'capacity'`) and the paused slots do
- Make participants needed during booking with their own seed (`seedForExtraParticipant`) rather than taking them from the pool, so they don't change who is booked elsewhere
- Change a status rather than add or remove a booking when something depends on the clock, as the paused appointment does

### Generation options

The Clinics section of `/settings` stores options in `settings.generation` for the researcher's session. `regenerateData` passes them to the generator, which reads them through `normaliseGenerationOptions` in `generators/generation-options.js`. Anything missing or invalid falls back to `GENERATION_SETTINGS_DEFAULTS`, so the daily and startup regeneration (and a restart on Heroku) use the defaults.

| Option | Default | What it does |
| --- | --- | --- |
| `seed` | `config.generation.seed` | The seed for all randomness |
| `clinicTime` | `config.clinics.simulatedTime` | The time of day the data is generated for. Things done in the running app are stamped with the real time, so waits and other elapsed times on seeded appointments read naturally only when this is close to the real time |
| `todaysClinicStates` | `[]` (all `as-now`) | A state for each of today's clinics, by position in generation order (the same order as `getTodaysClinics`). Clinics without one are `as-now` |
| `maxPeoplePerSlot` | `2` | The most people in one of today's screening slots, from 1 to 5. 1 is no overbooking |
| `bookingPercent` | `config.generation.todaysBookingPercent` (130) | Bookings in each of today's screening clinics as a percentage of its slots, from 0 to 500, capped at what fits with `maxPeoplePerSlot`. Under 100, a random set of slots have one person each and the rest are empty. From 100, every slot is booked, one slot takes as many of the extra bookings as it can (up to `maxPeoplePerSlot`), and the rest go one at a time to random slots that still have room. The final invite is held in a booked slot, which is filled to its share whether or not the final invite needs it. Test participants can still go in an empty slot, one to a slot. Other clinics are booked at `config.generation.bookingProbability`, one person to a slot |
| `didNotAttendPercent` | `config.generation.todaysDidNotAttendPercent` (10) | Percentage of did not attend in today's finished screening clinics, from 0 to 100. The other statuses keep their proportions in the rest |
| `slotDurationMinutes` | `config.clinics.slotDurationMinutes` (8) | The length of every clinic slot, from 4 to 30 minutes, and no longer than the morning or afternoon session. Only whole slots that end by the session end are made. Changing it changes the slots, so it changes who is booked |
| `includeTestParticipants` | `true` | Whether the test scenario participants are booked |
| `specialAppointmentPercent` | blank | Percentage of appointments with special appointment requirements, in place of the seed data profile's `specialAppointment.probability`. Blank uses the profile's rate. Test participants with a set special appointment keep it |
| `appointmentNotePercent` | blank | Percentage of appointments with an appointment note, in place of the profile's `appointmentNotes.probability`. Blank uses the profile's rate |
| `sessionTimes` | The unit's split day pattern (09:00 to 12:00 and 13:00 to 17:00) | `startTime` and `endTime` for `morning` and `afternoon` clinics, used for every clinic on every day. An all day session runs from the morning start to the afternoon end. Changing them changes the slots, so it changes who is booked |

The special appointment and note generators make the same random choices whatever the rate, and the rate only decides whether the result is kept, so changing a rate doesn't change anything else.

Clinic states:
- **As now** (“Follow the clinic time” on the page): statuses follow the clinic time. A clinic that has ended by the clinic time is treated as finished.
- **Not started:** everyone is scheduled. No in-progress, paused or claimed appointment. The final-invite participant is still booked, as scheduled.
- **Finished:** generated as if the clock is just after the clinic ended. Mostly complete, with some did not attend, attended not screened and cancelled, a few left scheduled and one paused and one claimed, for testing closing a clinic. The clinic is not closed.

Test participants are written for a clinic starting at 09:00 with the clock at 10:30. They go in the first clinic, in generation order, that is `as-now` and has been running for at least 90 minutes, with their times moved by the clinic time's difference from 10:30 (no later than fits in the clinic). Each goes in the nearest slot that still has room. They take the place of the regular bookings in their slots, so including them or moving them only changes who is booked in those slots. If there is no such clinic, for example (with the default clinic times) before 10:30 or between 12:00 and 14:30, they are left out.

### Storage Locations

**Participant level:**
- Basic demographics
- NHS number, GP details
- Persistent information

**Episode level:**
- The screening round: stage (`scheduled` | `mammograms` | `reading` | `assessment` | `closed`), stage history, final outcome
- Links to its appointments (`appointmentIds`)
- Reading cases (`readingCases`), one per set of images taken — the reads live here
- Historic episodes: summary-level record of a past round (dates, outcome, `mammogramSummary`) with no appointments

**Appointment level:**
- Medical information collected during appointments
- Session details (who, when, where)
- Mammogram images (`mammogramData`) and prior mammograms
- Appointment-specific data

**Key principle:** Medical information is stored at the **appointment level**, representing data collected during specific appointments. Round-level state (stage, outcome) and the reading of each image set live on the **episode**.

Because reads are written onto cases, generation runs in that order: episodes
open a case per image set (`syncEpisodeReadingCases`), then `generateReadingData`
writes reads into them, then `finaliseEpisodeStage` settles each episode's stage
from its latest case.

## Generator Pattern

### Standard Structure

```javascript
// app/lib/generators/[name]-generator.js

const { faker } = require('@faker-js/faker')
const weighted = require('weighted')
const generateId = require('../utils/id-generator')

/**
 * Generate a single item
 * @param {object} [options] - Generation options
 * @returns {object} Generated item
 */
const generateItem = (options = {}) => {
  return {
    id: generateId(),
    // ... fields here
    dateAdded: new Date().toISOString(),
    addedByUserId: options.addedByUserId || null
  }
}

/**
 * Generate multiple items with probability controls
 * @param {object} [options] - Generation options
 * @param {number} [options.probability] - Chance of having any items (0-1)
 * @param {number} [options.maxItems] - Maximum number of items
 * @returns {Array} Array of generated items
 */
const generateItems = (options = {}) => {
  const { probability = 0.15, maxItems = 3 } = options

  // Layer 1: Do they have any at all?
  if (Math.random() > probability) {
    return []
  }

  // Layer 2: How many?
  const numberOfItems = weighted.select({
    1: 0.7,
    2: 0.2,
    3: 0.1
  })

  // Generate items
  return Array.from({ length: Math.min(numberOfItems, maxItems) }, () =>
    generateItem(options)
  )
}

module.exports = {
  generateItem,
  generateItems
}
```

### Key Principles

1. **Export both singular and plural functions** - Flexibility for different use cases
2. **Accept options parameter** - Enables configuration and overrides
3. **Use weighted randomization** - Creates realistic distributions
4. **Use faker for realistic data** - Convincing names, dates, text
5. **Generate IDs consistently** - Use shared `generateId()` utility

## Probability Management

### Layered Probabilities

Use multiple probability layers to create realistic distributions:

```javascript
// Layer 1: Overall probability - do they have ANY medical history?
if (Math.random() > 0.20) return {}

// Layer 2: Which types do they have?
const numberOfTypes = weighted.select({
  1: 0.6,
  2: 0.3,
  3: 0.1
})

// Layer 3: How many of each type?
const numberOfItems = weighted.select({
  1: 0.8,
  2: 0.15,
  3: 0.05
})
```

### Weighted Selection

```javascript
const weighted = require('weighted')

// Select one item based on weights
const choice = weighted.select({
  'option1': 0.7,  // 70% chance
  'option2': 0.2,  // 20% chance
  'option3': 0.1   // 10% chance
})

// Select multiple items
const items = weighted.select(
  ['item1', 'item2', 'item3'],
  [0.5, 0.3, 0.2],
  2  // select 2 items
)
```

### Default Probabilities

Set default probabilities in the generator, allow overrides via options:

```javascript
const generateMedicalInformation = (options = {}) => {
  const {
    probabilityOfSymptoms = 0.85,  // Default: 85%
    probabilityOfHRT = 0.30,       // Default: 30%
    config  // May contain overrides
  } = options

  // Use defaults unless overridden
  const symptoms = generateSymptoms({
    probability: probabilityOfSymptoms,
    ...options
  })
}
```

## Configuration & Overrides

### Test Scenarios

Test scenarios live in `app/data/test-scenarios.js` and allow creating specific test cases:

```javascript
// app/data/test-scenarios.js
module.exports = [
  {
    participant: {
      id: 'test-scenario-001',
      demographicInformation: {
        firstName: 'Sarah',
        lastName: 'Test'
      },
      config: {
        // Appointment configuration (ids are opaque strings, e.g. '5gpn41oi')
        appointmentId: 'abc12345',
        scheduling: {
          whenRelativeToToday: 0,
          status: 'complete'
        },

        // Generator overrides
        forceMedicalHistoryTypes: ['breastCancer'],
        probabilityOfSymptoms: 1.0  // Force symptoms
      }
    }
  }
]
```

### Override Patterns

**Pattern 1: Complete Override** - Replace all generated data

```javascript
const generateItems = (options = {}) => {
  // Allow complete override from test scenarios
  if (options.items) {
    return options.items
  }

  // Normal generation...
}
```

**Pattern 2: Forced Inclusion** - Guarantee specific items appear

```javascript
const generateItems = (options = {}) => {
  const { forceTypes = [] } = options
  const items = []

  // First, generate forced types
  forceTypes.forEach(type => {
    items.push(generateItem({ type }))
  })

  // Then add random types if desired
  if (Math.random() < someProbability) {
    // Add additional items...
  }

  return items
}
```

**Pattern 3: Probability Override** - Control likelihood

```javascript
const generateItems = (options = {}) => {
  const {
    probability = 0.15,  // Default
    config
  } = options

  // Config can override probability
  const actualProbability = config?.probabilityOverride ?? probability

  if (Math.random() > actualProbability) {
    return []
  }

  // Generate items...
}
```

### Config Flow

Configuration flows from test scenarios through the generator hierarchy:

```javascript
// In appointment-generator.js
const appointment = generateAppointment({
  participant,  // Contains participant.config
  // ...
})

// Inside generateAppointment, for completed appointments:
const medicalInfo = generateMedicalInformation({
  addedByUserId: mammographerId,
  config: participant.config  // Pass config down
})

// In medical-information-generator.js
const symptoms = generateSymptoms({
  ...options,
  forceSymptomTypes: config?.forceSymptomTypes  // Use config
})
```

## Umbrella Generator Pattern

For complex data with multiple sub-generators, use an umbrella generator to orchestrate:

```javascript
// app/lib/generators/medical-information-generator.js

const { generateSymptoms } = require('./medical-information/symptoms-generator')
const {
  generateHrtPregnancyAndBreastfeeding
} = require('./medical-information/hrt-pregnancy-and-breastfeeding-generator')
// ... other generators

const generateMedicalInformation = (options = {}) => {
  const {
    addedByUserId,
    probabilityOfSymptoms = 0.85,
    probabilityOfHRT = 0.30,
    config
  } = options

  const medicalInfo = {}

  // Generate each component
  const symptoms = generateSymptoms({
    probability: probabilityOfSymptoms,
    addedByUserId,
    forceTypes: config?.forceSymptomTypes
  })

  if (symptoms.length > 0) {
    medicalInfo.symptoms = symptoms
  }

  // Sub-generators can return several keys at once, merged into the parent object
  const hrtPregnancyAndBreastfeeding = generateHrtPregnancyAndBreastfeeding({
    probabilityOfHrt: probabilityOfHRT
  })

  Object.assign(medicalInfo, hrtPregnancyAndBreastfeeding)

  // Only return if we generated anything
  return medicalInfo
}
```

**Benefits:**
- Single point of orchestration
- Default probabilities in one place
- Simplified integration with parent generators
- Easy to add new sub-generators

## Common Patterns

### Avoiding Duplicates

```javascript
// Track used items to avoid duplicates
const usedTypes = new Set()
const items = []

while (items.length < numberOfItems) {
  const availableTypes = allTypes.filter(type => !usedTypes.has(type))
  if (availableTypes.length === 0) break

  const type = weighted.select(weightsByType(availableTypes))
  items.push(generateItem({ type }))
  usedTypes.add(type)
}
```

### User Attribution

Medical information should be attributed to the user who collected it:

```javascript
// In appointment-generator.js
if (isCompleted(appointmentStatus)) {
  const medicalInfo = generateMedicalInformation({
    addedByUserId: mammographerId  // Who did the appointment
  })
}

// In sub-generators
const generateItem = (options = {}) => {
  return {
    id: generateId(),
    // ...
    dateAdded: new Date().toISOString(),
    addedByUserId: options.addedByUserId || null
  }
}
```

### Conditional Fields

Only include fields when relevant:

```javascript
const item = {
  id: generateId(),
  status: weighted.select({
    'yes': 0.4,
    'no-recently-stopped': 0.3,
    'no': 0.3
  })
}

// Conditional fields based on status
if (item.status === 'yes') {
  item.duration = faker.helpers.arrayElement(['6 months', '2 years', '5 years'])
} else if (item.status === 'no-recently-stopped') {
  item.durationSinceStopped = faker.helpers.arrayElement(['two weeks ago', 'one month ago'])
  item.durationBeforeStopping = faker.helpers.arrayElement(['3 years', '5 years'])
}
```

### Realistic Date Generation

```javascript
const dayjs = require('dayjs')

// Random past date
const date = faker.date.past({ years: 5 })

// Year only
const year = faker.number.int({ min: 2015, max: 2024 }).toString()

// Month and year object
const monthYear = {
  month: faker.number.int({ min: 1, max: 12 }),
  year: faker.number.int({ min: 2018, max: 2024 })
}

// Relative date
const relativeDate = faker.helpers.arrayElement([
  'about 3 months ago',
  'earlier this year',
  'last summer'
])
```

## Testing & Distributions

### Testing-Friendly vs Realistic

**For user research testing:**
- Higher probabilities to ensure features appear
- 30-40% chance of medical history (vs realistic 15-25%)
- More edge cases than would occur naturally

**For stakeholder demos:**
- Lower, more realistic probabilities
- Reflects actual NHS screening population

### Adjusting Probabilities

```javascript
// Testing mode - high probability
const TESTING_MODE = {
  probabilityOfSymptoms: 0.85,      // 85%
  probabilityOfMedicalHistory: 0.40  // 40%
}

// Realistic mode - lower probability
const REALISTIC_MODE = {
  probabilityOfSymptoms: 0.15,      // 15%
  probabilityOfMedicalHistory: 0.20  // 20%
}
```

Use test scenarios to create specific high-probability cases when needed.

## File Organization

```
app/lib/generators/
├── participant-generator.js          # Generates participant records
├── appointment-generator.js                # Generates appointment records
├── medical-information-generator.js  # Umbrella generator
├── medical-information/              # Sub-generators
│   ├── symptoms-generator.js
│   ├── hrt-pregnancy-and-breastfeeding-generator.js
│   └── medical-history-generator.js
└── [new]-generator.js                # New generators here
```

**Naming conventions:**
- `generateItem()` - Single item
- `generateItems()` - Array of items
- `generate[Type]()` - Specific type/variant

## Utilities

### ID Generation

```javascript
const generateId = require('../utils/id-generator')

const item = {
  id: generateId(),  // Generates unique ID
  // ...
}
```

### Faker

```javascript
const { faker } = require('@faker-js/faker')

// Names
faker.person.firstName()
faker.person.lastName()

// Dates
faker.date.past({ years: 5 })
faker.date.future({ years: 2 })

// Selection
faker.helpers.arrayElement(['option1', 'option2', 'option3'])
faker.helpers.arrayElements(['a', 'b', 'c'], { min: 1, max: 2 })

// Text
faker.lorem.sentence()
faker.lorem.paragraph()
```

## Running Generators

```bash
# Generate seed data
node app/lib/generate-seed-data.js

# Generated data stored in
app/data/generated/
```

Generated files are gitignored and created on-demand when the app starts.

## Integration Points

### Main Orchestrator (generate-seed-data.js)

```javascript
// 1. Create test participants with overrides
const testParticipants = testScenarios.map((scenario) => {
  return generateParticipant({
    ethnicities,
    breastScreeningUnits,
    overrides: scenario.participant  // Test scenario overrides
  })
})

// 2. Create random participants
const randomParticipants = Array.from(
  { length: config.generation.numberOfParticipants },
  () => generateParticipant({ ethnicities, breastScreeningUnits })
)

// 3. Generate clinics for each BSU and date
const clinics = generateClinicsForBSU({
  date: date.toDate(),
  breastScreeningUnit: unit
})

// 4. Generate appointments by allocating participants to slots
const appointment = generateAppointment({
  slot,
  participant,
  clinic,
  outcomeWeights: config.screening.outcomes[clinic.clinicType],
  forceStatus: scenario?.participant?.config?.scheduling?.status
})

// 5. Generate reading data after all appointments created
const appointmentsWithReadingData = generateReadingData(
  sortedAppointments,
  users
)
```

### In appointment-generator.js

Started appointments (in progress, paused, completed and attended not screened) get `attribution` and `activityLog` from `buildAttribution`, in the shape the appointment workflow writes (see "Appointment attribution" in [data-conventions.md](data-conventions.md)). One mammographer does a seeded appointment throughout: they start it, confirm identity, authorise imaging (`authorisedBy`) and take the images (`imagesTakenBy`), with those steps spread across the appointment, and end it. Completed appointments have every step; in-progress ones have the steps their `workflowStatus` says are done; attended not screened ones only start and end. In-progress appointments past authorising imaging also get a `medicalInformationReview` with every section reviewed by whoever authorised it, at the same time (completed ones don't, as only the review page shows them). Appointments with a check-in in their status history get a `checked_in` log entry by an administrative user.

Each of today's screening clinics gets one paused appointment, in a slot that is already due. Its attribution comes from `buildAttribution` too: the same mammographer (never the default signed-in user) started and paused it, so they own it, its log holds both, and its status history records the check-in, start and pause.

Each of today's screening clinics also gets one claimed appointment, in another due slot (its own seeded sequence, `'claimed'`). Another mammographer (never the default signed-in user) claimed it a few minutes ago, after it was checked in, so it has `claimedAt`, `claimedBy` and `ownerId` but no `startedAt`, and its log and status history record the check-in and the claim.

Cancelled and did not attend appointments were not started, so their `attribution` has only `endedAt` and `endedBy` (who cancelled it or marked it, an administrative user), with a matching `ended` log entry and status history entry, never after now. Cancelled appointments are cancelled after the booking and get a `cancellation` with a reason and the reschedule answer. Did not attend appointments are marked 15 to 90 minutes after their slot. The clinic list uses the cancellation time from `getStatusTime` (through `getCompletedTime`) for sorting, but does not display it in the completed column.

Attended appointments with a final outcome get a `completionOrder`, numbered 1 to N per clinic by their completion time. This includes attended not screened, and in the running app appointments cancelled or rescheduled after starting (see `wasAttended`). In-progress appointments and cancellations before starting are not numbered. If an outcome is undone, the remaining attended appointments are renumbered to close the gap. Status changes and session timestamps in the running app use the real time, not the clinic time.

Medical information is generated for completed appointments (and again, similarly, for today's in-progress appointment):

```javascript
// In appointment-generator.js
if (isCompleted(appointmentStatus)) {
  // Generate medical information (symptoms, medical history, etc.)
  const medicalInformation = generateMedicalInformation({
    addedByUserId: mammographerId,
    config: participant.config,
    // Allow config to override probabilities
    ...(participant.config?.medicalInformation || {})
  })

  if (Object.keys(medicalInformation).length > 0) {
    appointment.medicalInformation = medicalInformation
  }
}
```

### On-Demand Participant Creation

If no participants are available for a slot, a new one is created:

```javascript
// In generate-seed-data.js, inside generateClinicsForDay()
if (availableParticipants.length === 0) {
  const newParticipant = generateParticipant({
    ethnicities,
    breastScreeningUnits: [unit],
    riskLevel: selectedRiskLevel
  })
  participants.push(newParticipant)
  availableParticipants.push(newParticipant)
}
```

## Common Pitfalls

1. **Don't store appointment data on participants** - Medical information goes on appointments
2. **Check `canHaveMultiple` flags** - Some types limited to single entry
3. **Pass config through** - Test scenario config must flow to sub-generators
4. **Attribute to correct user** - Use the appointment's mammographer (`attribution.startedBy`) for medical info
5. **Layer probabilities** - Avoid too many participants with rare conditions
6. **Match form structure** - Generated data must match what forms expect

## Summary

The generator system provides:
- **Hierarchical structure** - Generators call sub-generators
- **Flexible configuration** - Defaults, overrides, test scenarios
- **Realistic distributions** - Weighted probabilities and faker data
- **Testability** - Force specific cases when needed
- **Maintainability** - Consistent patterns and file organization

When creating new generators, follow these patterns for consistency and maintainability.
