# Utils and filters reference

---
**Auto-generated** — do not edit manually.

- **Generated:** 2026-12-23 13:36 UTC
- **Source:** `app/lib/utils/` and `app/filters/`
- **Regenerate:** `npm run docs`

*All functions in `app/lib/utils/` are automatically available as Nunjucks filters and global functions in templates, and can be imported in route files. Filters in `app/filters/` are Nunjucks-only.*

---

## Table of contents

| File | Purpose | Line |
|---|---|---|
| `dates.js` | Date formatting and calculation using dayjs | 60 |
| `strings.js` | String manipulation: case conversion, formatting, NHS-specific formats (NHS number, phone), pluralisation, and HTML-wrapping helpers for use in templates. | 98 |
| `status.js` | Appointment status checks and display helpers | 133 |
| `participants.js` | Participant lookups and derived data: full/short names, age, clinic history, and risk level. | 171 |
| `users.js` | Staff user names as ‘Firstname Lastname’, and sorting lists of users by first name | 192 |
| `appointment-data.js` | Appointment lookups and mutations in session data | 203 |
| `appointment-attribution.js` | Who did what on an appointment: the only writers of `attribution` (owner, who authorised imaging, who is taking the images, start and end) and `activityLog` | 218 |
| `episodes.js` | Episode lookups and stage changes | 243 |
| `clinics.js` | Clinic filtering by time period, slot formatting, and opening hours calculation. | 283 |
| `reading-cases.js` | A reading case is one set of mammograms being read, held on the episode as episode.readingCases[] | 303 |
| `reading.js` | Image reading workflow: read state, progress tracking, batch management, per-user navigation, and filtering | 351 |
| `prior-mammograms.js` | Prior mammogram request state (awaiting, unrequested, resolved) and one-line summary helpers. | 415 |
| `issues.js` | Issues raised against a participant, episode, appointment or reading case: types, creating and resolving, and whether a record has an open issue | 437 |
| `medical-information.js` | Summarise medical history items, symptoms, breast features, and other clinical information into concise display strings. | 463 |
| `mastectomy.js` | Mastectomy imaging follow-up question, its display text, and the bilateral mastectomy outcome. | 493 |
| `expected-views.js` | Which mammogram views an appointment is expected to produce (after a mastectomy or for a technical recall), and how the views taken compare. | 511 |
| `sided-medical-history.js` | Convert medical-history forms with per-procedure side answers to and from the stored per-breast fields, and validate missing sides. | 530 |
| `annotation-summary.js` | Summarise image reading annotations (abnormality type, level of concern, location) into concise display strings. | 543 |
| `arrays.js` | Array helpers: find by key/id, filter, push (immutable), remove empty | 556 |
| `objects.js` | Object utilities for extracting and flattening values. | 575 |
| `summary-list.js` | NHS summary list helpers: replace empty row values with "Enter X" links or "Not provided" text, and remove the bottom border from the last row. | 586 |
| `random.js` | Seeded random functions for stable prototype data | 596 |
| `urls.js` | Canonical URLs for the main pages (participant, episode, clinic, appointment, reading case) | 614 |
| `breadcrumbs.js` | The participant-rooted breadcrumb trail case pages carry | 629 |
| `referrers.js` | Referrer chain navigation for multi-level back links | 639 |
| `roles-and-permissions.js` | User role checks | 652 |
| `filter-list.js` | Generic checkbox filtering for index pages: parse selected values from the query, apply filter groups, count options (faceted), and describe what is selected | 686 |
| `search.js` | Shared free-text participant search: name orderings (including “SURNAME, Firstname”) and NHS number. | 702 |
| `utility.js` | General-purpose type coercion (`falsify`) and limiting utilities. | 714 |
| | | |
| `formatting.js` | Display formatting for yes/no answers and ordinal names. (filter only) | 730 |
| `forms.js` | Injects matching flash error messages into NHS form component configs by field name. (filter only) | 743 |
| `nunjucks.js` | Nunjucks-specific helpers: joining arrays, resolving user names from IDs, template debugging, and template literal support. (filter only) | 755 |
| `tags.js` | Convert status strings to NHS `<strong class="nhsuk-tag">` HTML elements. (filter only) | 769 |
| `markdown.js` | Convert markdown strings to Nunjucks-safe HTML using markdown-it (filter only) | 779 |

---

## Utility functions

Available as Nunjucks filters/globals in templates and importable in route files.

### dates.js

`app/lib/utils/dates.js`

Date formatting and calculation using dayjs. Use these for all date work — formatting, comparison, relative display, and arithmetic. Accepts ISO strings, `[day, month, year]` arrays, and `{day, month, year}` objects throughout.

| Function | Description | Line |
|---|---|---|
| `arrayOrObjectToDateObject(input)` | Convert array [day, month, year] or object {day, month, year} to dayjs object | 26 |
| `monthYearToDateObject(input)` | Convert month/year inputs to dayjs object (defaults to 1st of month) | 64 |
| `isValidDate(dateInput)` | Check if a date input is valid | 103 |
| `formatDate(dateString, [format])` | Format a date in UK format | 145 |
| `formatDateShort(dateString)` | Format a date in UK format with special month abbreviations | 186 |
| `formatMonthYear(input, format)` | Format a month/year to a readable string | 205 |
| `formatTime(dateString, [format])` | Format a time in UK format | 262 |
| `formatTimeString(input)` | Format a time in 12-hour format with special cases for round hours, midday and midnight | 274 |
| `formatTimeSpan(startInput, endInput)` | Format a span between two times, sharing the meridiem where both sit in the | 302 |
| `formatTimeRange(times)` | Format clinic session times for display | 327 |
| `formatDateTime(dateString, [format])` | Format a date and time | 338 |
| `formatRelativeDate(dateInput, withoutSuffix)` | Format a date as a relative time | 350 |
| `relativeYear(yearInput)` | Format a year as relative to the current year — e.g. `relativeYear(2025) // 'last year' (if current year is 2026)` | 414 |
| `daysSince(dateInput, [compareDate])` | Calculate the number of days since a given date (positive = past, negative = future) — e.g. `daysSince('2026-03-05') // 7 (if today is 2026-03-12)` | 470 |
| `isToday(dateInput)` | Check if a date is today | 524 |
| `isPast(dateString)` | Check if date is in the past | 568 |
| `isFuture(dateString)` | Check if date is in the future | 578 |
| `isBeforeDate(inputDate, compareDate)` | Check if a date is before another date (at day precision) | 588 |
| `isAfterDate(inputDate, compareDate)` | Check if a date is after another date (at day precision) | 600 |
| `today()` | Get today's date at midnight | 612 |
| `now()` | Get current date and time | 621 |
| `formatDateRange(startDate, endDate)` | Format a date range, collapsing shared day/month/year as appropriate | 630 |
| `getWeekDates(dateString)` | Get calendar week dates | 662 |
| `isWithinDayRange(dateString, minDays, [maxDays], [compareDate])` | Check if a date is within specified age range | 686 |
| `calculateDurationMinutes(startTime, endTime)` | Calculate duration between two times in minutes (rounded up) — e.g. `calculateDurationMinutes("09:00", "10:30") // returns 90` | 718 |
| `formatDuration(startInput, [endInput], [options])` | Format how long something took, or has taken so far, in words — e.g. `formatDuration('2026-11-09T10:00:00', '2026-11-09T10:47:00') // '47 minutes'` | 758 |
| `add(dateInput, amount, unit)` | Add or subtract time from a date — e.g. `add('2023-01-01', 5, 'weeks') // returns '2023-02-05T00:00:00.000Z'` | 800 |
| `remove(dateInput, amount, unit)` | Remove time from a date (convenience wrapper for add with negative amount) — e.g. `remove('2023-01-01', 2, 'days') // returns '2022-12-30T00:00:00.000Z'` | 847 |
| `toSeason(dateInput)` | Get the season name and year for a given date — e.g. `toSeason('2025-12-01') // 'winter 2025'` | 862 |

### strings.js

`app/lib/utils/strings.js`

String manipulation: case conversion, formatting, NHS-specific formats (NHS number, phone), pluralisation, and HTML-wrapping helpers for use in templates.

| Function | Description | Line |
|---|---|---|
| `sentenceCase(input)` | Convert string to sentence case, removing leading/trailing whitespace — e.g. `sentenceCase('hello world') // 'Hello world'` | 6 |
| `startLowerCase(input)` | Convert string to start with lowercase | 23 |
| `camelCase(input)` | Convert string to camelCase | 35 |
| `kebabCase(input)` | Separate words with hyphens | 51 |
| `snakeCase(input)` | Convert string to snake_case — e.g. `snakeCase('Hello World') // returns 'hello_world'` | 65 |
| `slugify(input)` | Create URL-friendly slug from string | 91 |
| `split(input, separator)` | Split a string using a separator | 105 |
| `addIndefiniteArticle(input)` | Add appropriate indefinite article (a/an) before a word — e.g. `addIndefiniteArticle('apple') // 'an apple'` | 117 |
| `possessive(input)` | Make a string possessive — e.g. `possessive('Smith') // "Smith's"` | 131 |
| `padDigits(input, length)` | Pad a number with leading zeros | 154 |
| `formatCurrency(input)` | Format number as currency with thousands separators | 166 |
| `formatCurrencyForCsv(input)` | Format number as currency without separators (for CSV) | 179 |
| `startsWith(input, target)` | Check if string starts with target | 191 |
| `stringIncludes(input, target)` | Check if string contains substring | 203 |
| `isString(input)` | Check if value is a string | 215 |
| `formatWords(input, [separator])` | Format underscore/separator-separated words as readable text, preserving acronyms — e.g. `formatWords('in_progress') // 'in progress'` | 225 |
| `stringLiteral(str)` | Support for template literals in Nunjucks | 260 |
| `noWrap(input)` | Wrap string in a no-wrap span | 272 |
| `asHint(input)` | Wrap string in a no-wrap span | 283 |
| `asVisuallyHiddenText(input)` | Wrap string in a hidden text span | 296 |
| `asAriaHiddenText(input)` | Wrap string in a span, hiding it from assistive technologies | 308 |
| `formatPhoneNumber(phoneNumber)` | Format phone number for display with spaces | 320 |
| `formatNhsNumber(input)` | Format NHS number with spaces (3-3-4 format) — e.g. `formatNhsNumber('9997773456') // '999 777 3456'` | 339 |
| `formatAccessionNumber(input)` | Format an accession number for display with spaces (ABC YYYYMMDD ##### format) — e.g. `formatAccessionNumber('KOX2026052712345') // 'KOX 20260527 12345'` | 363 |
| `pluralise(word, args)` | Make a word plural based on a count — e.g. `pluralise('cat') // returns 'cats'` | 386 |
| `formatMammogramViewCode(code)` | Format mammogram view code for display | 409 |

### status.js

`app/lib/utils/status.js`

Appointment status checks and display helpers. Use these instead of comparing status strings directly — status values may change but these functions will be updated accordingly.

| Function | Description | Line |
|---|---|---|
| `hasNotStarted(input)` | Check if a status represents a not started appointment | 58 |
| `isCompleted(input)` | Check if a status represents a completed appointment | 70 |
| `isClaimed(input)` | Check if a status represents a claimed appointment: someone has chosen to | 82 |
| `isPaused(input)` | Check if a status represents a paused appointment | 95 |
| `isWaiting(input)` | Check if a status represents an appointment handed over and waiting for | 107 |
| `isInProgressNotPaused(input)` | Check if a status represents an in-progress appointment that is not paused | 120 |
| `isFinal(input)` | Check if a status represents a final state | 133 |
| `isActive(input)` | Check if a status represents an active appointment: claimed, in progress, | 145 |
| `isAppointmentWorkflow(appointment, currentUser)` | Check if an appointment is in the appointment workflow for the current user | 158 |
| `getAppointmentWorkflowSteps()` | Get the steps of the appointment workflow, in order — e.g. `{% for step in getAppointmentWorkflowSteps() %}` | 199 |
| `getAppointmentNextWorkflowStep(appointment)` | Get the first workflow step an appointment hasn't completed, which is — e.g. `Next step: {{ (appointment \| getAppointmentNextWorkflowStep).label \| lower }}` | 208 |
| `eligibleForReading(appointment)` | Check if a status indicates reading is eligible | 226 |
| `getStatusTagColour(status, [vocabulary])` | Map a status key to its NHS tag colour string — e.g. `getStatusTagColour('complete', 'appointment') // 'green'` | 396 |
| `getStatusText(status, [vocabulary])` | Map a status key to its display text — e.g. `getStatusText('complete', 'appointment') // 'Screened'` | 410 |
| `describeReadingCaseStatus(status)` | The display facts for a reading case's status, composed from the facts | 436 |
| `filterAppointmentsByStatus(appointments, filter)` | Filter appointments by status category; Active covers claimed, in-progress, paused and waiting appointments, and Remaining adds scheduled and checked-in ones | 463 |
| `isSpecialAppointment(appointment)` | Check if an appointment is a special appointment | 493 |
| `hasAppointmentNote(appointment)` | Check if an appointment has an appointment note | 503 |
| `hasSymptoms(appointment)` | Check if an appointment has recorded symptoms | 516 |
| `hasStoppedDetails(appointment)` | Check if an attended-not-screened appointment has its reasons recorded | 530 |
| `getStatusTime(appointment, status)` | When an appointment last moved to a status, taken from its status history. — e.g. `{{ appointment \| getStatusTime('cancelled') \| formatTimeString }}` | 540 |
| `getCheckInTime(appointment)` | When the participant arrived: the first check-in since the appointment was | 557 |
| `wasAttended(appointment)` | Whether an appointment that has ended was attended: screened, attended not | 579 |
| `getCompletedTime(appointment)` | When an appointment reached its outcome, for the clinic list's Time | 609 |
| `getMinutesSince(timestamp)` | Whole minutes from a timestamp to now. Seeded times are set around the — e.g. `{{ appointment.attribution.startedAt \| getMinutesSince \| formatWaitingTime }} ago` | 629 |
| `getElapsedSince(timestamp)` | An anchor for an elapsed time: now minus the whole minutes since the | 645 |
| `getWaitingMinutes(appointment)` | How long a checked-in participant has been waiting, in whole minutes | 660 |
| `getWaitingSince(appointment)` | An anchor for the waiting figure (see getElapsedSince). | 670 |
| `formatWaitingTime(totalMinutes)` | Format an elapsed time, such as a wait or time since screening started, as | 679 |

### participants.js

`app/lib/utils/participants.js`

Participant lookups and derived data: full/short names, age, clinic history, and risk level.

| Function | Description | Line |
|---|---|---|
| `getParticipant(data, participantId)` | Get a participant by ID | 8 |
| `withRealImageDateOfBirth(data, participant)` | A participant as shown while real mammogram images are on: with a date of | 33 |
| `getFullName(participant)` | Get full name (first, middle, last) of a participant as a Nunjucks-safe string | 68 |
| `getShortNameReversed(participant)` | Get short name in reversed 'LASTNAME, Firstname' format, with no middle names — e.g. `getShortNameReversed(participant) // 'SMITH, Jane'` | 82 |
| `getShortName(participant)` | Get short name (first + last only) of participant as a Nunjucks-safe string | 98 |
| `findBySXNumber(participants, sxNumber)` | Find a participant by their SX number | 110 |
| `getAge(participant, [referenceDate])` | Get participant's age | 121 |
| `sortBySurname(participants)` | Sort participants by surname | 142 |
| `getCurrentRiskLevel(participant)` | Determine a participant's current risk level based on age and risk factors | 156 |
| `getScreeningProtocolName(participant, [referenceDate])` | Get the display name of a participant's current screening protocol | 187 |
| `updateParticipant(data, participantId, updatedParticipant)` | Find and update a participant in session data | 200 |
| `saveTempParticipantToParticipant(data)` | Save temporary participant data back to the main participant | 241 |

### users.js

`app/lib/utils/users.js`

Staff user names as ‘Firstname Lastname’, and sorting lists of users by first name. For a name from a user id, use the `getUsername` filter.

| Function | Description | Line |
|---|---|---|
| `formatUserName(user)` | Format a user's name as 'Firstname Lastname' — e.g. `formatUserName(user) // 'Jane Hitchin'` | 3 |
| `sortUsersByName(users)` | Sort users alphabetically by first name, then last name — e.g. `{% for user in data.users \| sortUsersByName %}` | 18 |

### appointment-data.js

`app/lib/utils/appointment-data.js`

Appointment lookups and mutations in session data. Includes the temp appointment pattern (`data.appointment` → `data.appointments[]`).

| Function | Description | Line |
|---|---|---|
| `getAppointment(data, appointmentId)` | Get an appointment by ID | 22 |
| `getAppointmentData(data, clinicId, appointmentId)` | Get appointment data bundle for a given clinic and appointment ID | 44 |
| `updateAppointment(data, appointmentId, updatedAppointment)` | Find and update an appointment in session data | 68 |
| `updateAppointmentData(data, appointmentId, updates, [options], [options.useSavedAppointment])` | Update appointment with arbitrary data changes | 89 |
| `saveTempAppointmentToAppointment(data)` | Save temporary appointment data back to the main appointment | 135 |
| `getStoppedReasons()` | Reasons an appointment can be stopped (attended not screened), each with | 165 |

### appointment-attribution.js

`app/lib/utils/appointment-attribution.js`

Who did what on an appointment: the only writers of `attribution` (owner, who authorised imaging, who is taking the images, start and end) and `activityLog`. Writes build on the saved record, so they never save unsaved edits.

| Function | Description | Line |
|---|---|---|
| `canChangeImagesTakenBy(appointment)` | Whether who is taking the images for an appointment can be changed. Only | 54 |
| `getStatusChangeAttributionUpdates(appointment, newStatus, userId)` | The attribution changes and log entries a status change brings, for | 65 |
| `recordAppointmentClaimed(data, appointmentId, previousStatus)` | Record the current user claiming an appointment, making them its owner | 125 |
| `getStatusBeforeClaim(appointment)` | Get the status an appointment was claimed from, which releasing it goes | 149 |
| `recordAppointmentReleased(data, appointmentId, status)` | Record the current user releasing an appointment they claimed but didn't | 163 |
| `recordAppointmentStarted(data, appointmentId)` | Record the current user starting an appointment, making them its owner. | 181 |
| `recordAppointmentPaused(data, appointmentId)` | Record the current user pausing an appointment. They stay its owner, so | 201 |
| `recordAppointmentResumed(data, appointmentId)` | Record the current user resuming an appointment, making them its owner | 217 |
| `recordAppointmentHandedOver(data, appointmentId)` | Record the current user handing an appointment over for the next | 232 |
| `recordAppointmentPickedUp(data, appointmentId)` | Record the current user picking up an appointment that was handed over, | 247 |
| `recordAppointmentTakenOver(data, appointmentId)` | Record the current user taking over an appointment someone else has | 263 |
| `recordAppointmentDiscarded(data, appointmentId)` | Record the current user discarding an appointment. It goes back to not | 289 |
| `recordIdentityConfirmed(data, appointmentId)` | Record the current user confirming the participant's identity, once per | 305 |
| `recordImagingAuthorised(data, appointmentId)` | Record the current user authorising imaging. Set once: a revisit or a second press, by anyone, doesn't change it. | 325 |
| `recordImagingStarted(data, appointmentId)` | Record imaging starting, when images arrive or manual images are | 351 |
| `changeImagesTakenBy(data, appointmentId, takingImages, [takingImages.imagesTakenBy], [takingImages.imagesTakenByOtherName])` | Change who is taking the images for an in-progress appointment, to a user | 384 |

### episodes.js

`app/lib/utils/episodes.js`

Episode lookups and stage changes. An episode is one screening round - the container its appointments sit in.

| Function | Description | Line |
|---|---|---|
| `appointmentProducedImages(appointment)` | Whether an appointment's status means mammograms were taken. | 105 |
| `buildMammogramEntry(appointment, [clinic])` | Build the episode's summary record of one set of mammograms. | 122 |
| `getEpisode(data, episodeId)` | Get an episode by ID | 165 |
| `isFirstScreening(appointment, data)` | Whether an appointment's episode is the participant's first screening - | 188 |
| `isLastScreening(appointment, data)` | Whether an appointment's episode is the participant's last routine | 199 |
| `getParticipantScreeningProgrammeStatus(data, participantId)` | Get a participant's screening programme status based on their episodes | 211 |
| `getEpisodesForParticipant(data, participantId)` | Get all of a participant's episodes, oldest first | 231 |
| `getCurrentEpisode(data, participantId)` | Get a participant's current episode - their most recent one that hasn't | 261 |
| `getEpisodeAppointments(data, episode)` | Get an episode's appointments, oldest first | 277 |
| `getReadingCase(data, appointment)` | Get the reading case covering an appointment's images. | 292 |
| `getReadingCaseById(data, caseId)` | Find a reading case by its own id, with the episode that holds it. | 312 |
| `getEpisodeReadingCases(episode)` | Get an episode's reading cases, oldest first | 347 |
| `getEpisodeReadingCase(episode)` | Get the case that says where an episode's reading has got to - its latest. | 357 |
| `getEpisodeReadingOutcome(episode, [settings], [issuePeriods])` | Get an episode's reading outcome, from its latest case. | 367 |
| `updateReadingCase(data, episodeId, updatedCase)` | Save a changed reading case back to its episode. | 390 |
| `syncReadingCasesForAppointment(data, appointment)` | Keep an episode's reading cases in step with one of its appointments. | 416 |
| `isEpisodeClosed(episode)` | Whether an episode has closed | 455 |
| `isEpisodeOpen(episode)` | Whether an episode is still open - anything that hasn't closed, whatever | 465 |
| `getEpisodeMammogramDate(episode)` | When this round's mammograms were taken, from the episode's own record. | 476 |
| `getLastMammogram(data, participantId)` | The participant's last mammogram on record, before today. | 491 |
| `getNextAppointment(data, participantId)` | The participant's next booked appointment, if they have one. | 538 |
| `getEpisodeLabel(episode)` | Human name for an episode. Episodes are named by date, not number - | 564 |
| `getEpisodeStageText(stage)` | Display text for an episode's stage | 580 |
| `getEpisodeStageTagColour(stage)` | Tag colour for an episode's stage | 590 |
| `getEpisodeOutcomeText(outcome)` | Display text for an episode's outcome | 600 |
| `getEpisodeOutcomeTagColour(outcome)` | Tag colour for an episode's outcome | 610 |
| `updateEpisode(data, episodeId, updates)` | Update an episode, persisting the change across requests. | 620 |
| `updateEpisodeStage(data, episodeId, stage, [options])` | Advance an episode to a new stage, appending to its stageHistory. | 653 |
| `syncEpisodeMammogramsForAppointment(data, appointment)` | Keep an episode's mammograms record in step with one of its appointments. | 702 |
| `advanceEpisodeForAppointmentStatus(data, appointment)` | Move an appointment's episode to wherever the appointment's status leaves it. | 744 |
| `advanceEpisodeForReadingOutcome(data, appointment, readingOutcome)` | Move an appointment's episode to wherever its reading outcome leaves it. | 778 |

### clinics.js

`app/lib/utils/clinics.js`

Clinic filtering by time period, slot formatting, and opening hours calculation.

| Function | Description | Line |
|---|---|---|
| `getClinic(data, clinicId)` | Get a clinic by ID | 9 |
| `getClinicLocationName(data, clinic)` | Where a clinic was held, as one line. | 29 |
| `getBreastScreeningUnitName(data, unitId)` | Get a breast screening unit's name by id. | 58 |
| `getTodaysClinics(clinics)` | Get today's clinics | 75 |
| `getClinicAppointments(appointments, clinicId)` | Get appointments for a specific clinic | 86 |
| `getAppointmentsInCompletionOrder(appointments)` | Attended appointments in the order they reached a final outcome. | 100 |
| `getClinicTableColumns(filter)` | Which broken-out columns the clinic appointments table shows for a tab. | 117 |
| `formatTimeSlot(dateTime)` | Format clinic time slot | 141 |
| `getClinicHours(clinic)` | Get clinic opening hours | 164 |
| `getFilteredClinics(clinics, [filter])` | Get clinics filtered by time period | 182 |
| `updateClinic(data, clinicId, updates)` | Find and update a clinic in session data | 229 |

### reading-cases.js

`app/lib/utils/reading-cases.js`

A reading case is one set of mammograms being read, held on the episode as episode.readingCases[]. Pure case logic: reads, read types, case state and outcome, discordance and arbitration. Everything here takes a case — resolve one from an appointment with getReadingCase in episodes.js.

| Function | Description | Line |
|---|---|---|
| `getReadingUrgency(imagesTakenDate, [config])` | How overdue a case's images are for reading. | 65 |
| `buildReadingCase(appointment, [openedDate])` | Build a new reading case for one set of images. | 87 |
| `getReadingCases(episode)` | All of an episode's reading cases, oldest first | 110 |
| `getLatestReadingCase(episode)` | An episode's most recent reading case - the one that decides where the | 120 |
| `getReadingCaseForAppointment(episode, appointmentId)` | Find the reading case covering a given appointment's images | 135 |
| `getReadsAsArray(readingCase)` | A case's reads in order, oldest first. | 150 |
| `getReadForUser(readingCase, userId)` | Get one user's read on a case | 163 |
| `getOtherReads(readingCase, userId)` | Get the reads on a case made by anyone other than the given user | 179 |
| `getArbitrationRead(readingCase)` | Get the arbitration read on a case, if one has been made | 190 |
| `getOriginalReads(readingCase)` | A case's ordinary reads - everything except the arbitration read. | 204 |
| `userHasReadCase(readingCase, userId)` | Whether a user has read a case | 219 |
| `getReadAuthorIds(read)` | Who made a read. | 230 |
| `caseHasBeenArbitrated(readingCase)` | Whether a case has been arbitrated. | 246 |
| `caseHasReads(readingCase)` | Whether a case has any reads | 261 |
| `withArbitrationRelease(readingCase, userId)` | Record that a case has been released for arbitration, if it wasn't already. | 271 |
| `isCaseInArbitration(readingCase)` | Whether a case has been released into arbitration. | 294 |
| `areReadsDiscordant(readA, readB)` | Whether the reads on a case disagree in a clinically meaningful way. | 310 |
| `willGoToArbitration(readA, readB, [settings])` | Whether two reads mean the case needs arbitrating, taking the site's | 367 |
| `isManualFinalisation([settings])` | Whether reads only finalise by hand - the 'never' finalisation delay. Where | 399 |
| `isReadFinalised(read, [settings], [issuePeriods])` | Whether a read is finalised. — e.g. `{{ read \| isReadFinalised(data.settings, data \| getOpenIssuePeriods(episode)) }}` | 457 |
| `getAutoFinaliseTime(read, [settings], [issuePeriods])` | When a read finalises itself, or did, or null if that can't be said. | 482 |
| `getReadFinalisedTime(read, [settings], [issuePeriods])` | When a read finalised, or will: its explicit stamp, else the moment the | 504 |
| `getDecidingRead(readingCase, [settings], [issuePeriods])` | The read a case's outcome comes from: the arbitration read where there was | 518 |
| `getReadingCaseOutcomeDate(readingCase, [settings], [issuePeriods])` | When a case's outcome finalised - the deciding read's finalised time. Null | 542 |
| `areAllReadsFinalised(readingCase, [settings], [issuePeriods])` | Whether every read on a case is finalised | 564 |
| `getReadingCaseState(readingCase, [settings], [issuePeriods])` | Where a case has got to. | 582 |
| `getReadingCaseOutcome(readingCase, [settings], [issuePeriods])` | What a case found, or null while reading is still under way. | 624 |
| `getReadingCaseStatus(readingCase, [settings], [issuePeriods])` | The facts about where a case stands, for composing status displays. | 654 |
| `getReadingMetadata(readingCase, [settings], [issuePeriods])` | Summary counts and flags for a case, for lists and progress displays | 700 |
| `caseNeedsFirstRead(readingCase)` | Whether a case still needs a first read | 732 |
| `caseNeedsSecondRead(readingCase)` | Whether a case has a first read and still needs a second | 742 |
| `caseNeedsArbitration(readingCase, [settings], [issuePeriods])` | Whether a case sits in the arbitration backlog - finalised reads whose | 752 |
| `canUserReadCase(readingCase, userId, [options], [options.maxReadsPerCase], [options.panelArbitration], [options.episodeHasOpenIssue])` | Whether a user can read a case. | 780 |
| `getComparisonInfo(readingCase, secondReadData, userId, [settings])` | Work out what the second reader should be shown about the first read. | 823 |
| `shouldShowComparePage(readingCase, secondReadData, userId, [settings])` | Whether the compare page should be shown to the second reader. | 872 |
| `buildRead(readingCase, userId, readerType, reading, [options], [options.timestamp], [options.arbitratorIds])` | Build the read record for a user's opinion on a case. | 911 |
| `withRead(readingCase, read)` | Add or replace a user's read on a case, returning a new case record. | 968 |
| `withReadFinalised(readingCase, userId, [options], [options.finalisedAt], [options.finalisedBy])` | Mark a user's read on a case as finalised, returning a new case record. | 1003 |
| `withoutRead(readingCase, userId, [options], [options.arbitration])` | Remove a user's read from a case, returning a new case record. — e.g. `withoutRead(readingCase, userId, { arbitration: session.type === 'arbitration' })` | 1030 |

### reading.js

`app/lib/utils/reading.js`

Image reading workflow: read state, progress tracking, batch management, per-user navigation, and filtering. The appointment- and session-shaped layer over reading cases.

| Function | Description | Line |
|---|---|---|
| `getAppointmentReadingMetadata(data, appointment)` | Get the reading metadata for an appointment's case | 62 |
| `writeReading(data, appointment, userId, reading, [sessionId])` | Save a user's read of an appointment's images, and take the appointment off | 77 |
| `unskipAppointmentInSession(data, sessionId, appointmentId)` | Take an appointment off a session's skipped list. | 118 |
| `getUnfinalisedUserReadsForSession(data, sessionId, userId)` | The user's not-yet-finalised reads in a session, each with the appointment | 140 |
| `finaliseReadOnCase(data, appointment, readingCase, userId, [finalisedAt])` | Finalise the user's read on one case, and settle what that makes true: a case | 198 |
| `finaliseUserReadsForSession(data, sessionId, userId)` | Finalise all the user's outstanding reads from a session. | 269 |
| `getEpisodeReadingStatus(data, episode, [userId])` | Get the reading status of an episode. | 301 |
| `hasOpenIssueOnEpisode(data, appointment)` | Whether an appointment's episode has an open issue - what holds its case out | 342 |
| `getReadingCaseIssuePeriods(data, readingCase)` | The periods during which a case's episode had an open issue. — e.g. `{% set issuePeriods = data \| getReadingCaseIssuePeriods(readingCase) %}` | 355 |
| `enhanceAppointmentsWithReadingData(data, appointments, participants, userId)` | Enhance appointments with their reading case and pre-calculated metadata. | 377 |
| `getReadingStatusForAppointments(data, appointments, [userId])` | Get detailed reading status for a group of appointments | 572 |
| `getReadingProgress(data, appointments, skippedAppointments, [userId])` | Get progress through reading a set of appointments. | 623 |
| `sortAppointmentsByScreeningDate(appointments)` | Sort appointments by screening date (oldest first) | 656 |
| `getFirstAvailableClinic(data)` | Get the first clinic that still has appointments needing reads | 680 |
| `getReadingClinics(data, [options])` | Get all clinics available for reading, enriched with unit, location, and reading status | 691 |
| `getReadableAppointmentsForClinic(data, clinicId)` | Get readable appointments for a clinic with pre-calculated metadata | 729 |
| `filterAppointmentsByEligibleForReading(appointments)` | Filter appointments that are eligible for reading | 762 |
| `filterAppointmentsByNeedsAnyRead(data, appointments, maxReadsPerCase)` | Filter appointments that need any read (first or second) | 771 |
| `filterAppointmentsByNeedsFirstRead(data, appointments)` | Filter appointments that need a first read | 790 |
| `filterAppointmentsByNeedsSecondRead(data, appointments)` | Filter appointments that need a second read | 803 |
| `filterAppointmentsByNeedsArbitration(data, appointments, [userId])` | Filter appointments whose case sits in the arbitration backlog and which | 816 |
| `filterAppointmentsByFullyRead(data, appointments, requiredReads)` | Filter appointments that are fully read (have all required reads) | 843 |
| `filterAppointmentsByUserCanRead(data, appointments, userId)` | Filter appointments that a specific user can read | 862 |
| `filterAppointmentsByClinic(appointments, clinicId)` | Filter appointments for a specific clinic | 876 |
| `filterAppointmentsByDayRange(appointments, minDays, [maxDays])` | Filter appointments that are within a specific day range | 887 |
| `getFirstUserReadableAppointment(data, appointments, userId)` | Get first appointment from an array that a user can read | 915 |
| `getNextUserReadableAppointment(data, appointments, currentAppointmentId, [userId])` | Get the next appointment the user can read after the current appointment, wrapping to start if needed | 939 |
| `getNextCaseInSession(data, session, sessionAppointments, currentAppointmentId, userId)` | The next case to work on in a session, after the current one. | 973 |
| `canOpenCaseInSession(data, session, appointment, userId)` | Whether a case in a session can be opened by the reader. | 1026 |
| `getPreviousCaseInSession(data, session, sessionAppointments, currentAppointmentId, userId)` | The case before the current one in a session, if there is one to go back to. | 1053 |
| `getFollowingCaseInSession(data, session, sessionAppointments, currentAppointmentId, userId)` | The case after the current one in a session, if there is one to open. | 1087 |
| `getFirstOutstandingCaseInSession(data, session, sessionAppointments, userId)` | The first case still to work on in a session, wherever it sits. | 1121 |
| `getResumeAppointmentForUser(data, appointments, [userId], [skippedAppointments], [session])` | Get the appointment the user should resume reading from. | 1148 |
| `appointmentHasBeenArbitrated(data, appointment)` | Whether an appointment's case has been arbitrated. | 1237 |
| `canArbitrateAppointment(data, appointment)` | Whether an appointment's case can be arbitrated now. | 1251 |
| `canUserReadAppointment(data, appointment, [userId], [options])` | Check if a user can read an appointment's images. | 1285 |
| `getEligibleCandidatesForSession(data, sessionOptions)` | Get eligible appointment candidates for a session based on its type and filters | 1350 |
| `createReadingSession(data, options, options.type, [options.name], [options.clinicId], [options.sessionId], [options.limit], [options.filters])` | Create a session of appointments for reading based on specified criteria | 1438 |
| `getDefaultSessionName(type, clinicId, data)` | Generate a default name for a session based on its type | 1536 |
| `generateSessionId()` | Generate a unique ID for a session | 1573 |
| `getReadingSession(data, sessionId)` | Get a reading session by ID | 1582 |
| `getFirstReadableAppointmentInSession(data, sessionId, [userId])` | Get the first appointment in a session that a user can read | 1619 |
| `skipAppointmentInSession(data, sessionId, appointmentId)` | Mark an appointment as skipped in a session | 1652 |
| `isSessionEnded(session)` | Whether a session has been ended. | 1675 |
| `endSession(data, sessionId, userId, [endedAt])` | End a session, if it isn't ended already. | 1689 |
| `wasWorkedInSession(data, session, appointment, userId)` | Whether a case carries any of the work a session is judged by. Reading | 1713 |
| `sessionHasWork(data, session, userId)` | Whether the user has done any work in a session - skipped a case, or acted | 1744 |
| `getSessionState(data, session, [userId], [progress])` | Where a session has got to - the one answer to whether it is complete. | 1782 |
| `getSessionKind(session)` | Whether a session is reading or arbitration - what decides which other | 1822 |
| `isUsersSession(session, userId)` | Whether a session belongs to the user - they started it, or, for an | 1833 |
| `getOpenSessionForUser(data, userId, kind, [stateById])` | The user's open session of a kind, if they have one: a session that is | 1848 |
| `discardUntouchedSessions(data, userId, kind)` | Remove the user's untouched sessions of a kind - ones started and left | 1879 |
| `topUpSessionUntilWorkable(data, session, userId)` | Top a lazy session up until it has a case the user can work on, or can grow | 1903 |
| `topUpSession(data, sessionId, [currentAppointmentId])` | Add the next eligible appointment to a session if it needs one | 1940 |
| `getSessionReadingProgress(data, sessionId, currentAppointmentId, [userId])` | Get reading progress for a session | 2030 |

### prior-mammograms.js

`app/lib/utils/prior-mammograms.js`

Prior mammogram request state (awaiting, unrequested, resolved) and one-line summary helpers.

| Function | Description | Line |
|---|---|---|
| `PRIOR_REQUEST_STATUSES()` | The known requestStatus values for a prior mammogram | 9 |
| `hasRecordedMammograms(appointment)` | Returns true if the appointment has any previously recorded mammograms | 19 |
| `awaitingPriors(appointment)` | Returns true if any prior mammogram has requestStatus 'pending' or 'requested' (holds case from reading) | 28 |
| `hasUnrequestedPriors(appointment)` | Returns true if any prior mammogram has requestStatus 'not_requested' | 36 |
| `getPriorsSummary(appointment)` | Get a summary of prior mammogram statuses for display | 44 |
| `getUnrequestedPriors(appointment)` | Get priors with requestStatus 'not_requested' (for the request priors UI) | 93 |
| `getAwaitingPriors(appointment)` | Get priors with requestStatus 'pending' or 'requested' (awaiting arrival) | 101 |
| `getAwaitingPriorsStatus(appointment)` | Resolve a single awaiting-priors status for a whole case. | 109 |
| `userRequestedPriors(appointment, userId)` | Returns true if the given user has a pending prior request on this appointment. | 127 |
| `describePriorMammogramLocation(mammogram, [options], [options.unitName], [options.prefix])` | Describe where a prior mammogram was taken | 138 |
| `describePriorMammogramDate(mammogram)` | Describe when a prior mammogram was taken, using the participant's | 196 |
| `summarisePriorMammogram(mammogram, [options], [options.unitName], [options.includeAdditionalInfo], [options.includeDate], [options.prefix])` | Summarise a single prior mammogram into a one-line string for display | 221 |
| `summarisePriorMammograms(appointment, [options])` | Summarise all prior mammograms for an appointment into an array of one-line strings | 263 |

### issues.js

`app/lib/utils/issues.js`

Issues raised against a participant, episode, appointment or reading case: types, creating and resolving, and whether a record has an open issue. Issues are a top-level store collection.

| Function | Description | Line |
|---|---|---|
| `buildIssue(details, [details.type], [details.description], details.raisedBy, [details.raisedAt], details.raisedFrom, [details.breastScreeningUnitId], details.links)` | Build an issue record from its parts, without touching session data. | 98 |
| `getBreastScreeningUnitIdForEpisode(episode, lookups, lookups.findAppointment, lookups.findClinic, [lookups.participant])` | Work out which BSU an episode belongs to: where its latest images were — e.g. `getBreastScreeningUnitIdForEpisode(episode, {` | 136 |
| `createIssue(data, details, [details.type], [details.description], details.raisedBy, [details.raisedAt], details.raisedFrom, [details.readingCaseId], [details.appointmentId], [details.episodeId], [details.participantId])` | Raise an issue and save it to the session. — e.g. `createIssue(data, {` | 179 |
| `getIssue(data, issueId)` | Get an issue by ID | 288 |
| `getIssuesFor(data, record, [linkType])` | Get every issue linked to a record, open or resolved, newest first. — e.g. `getIssuesFor(data, episode)` | 309 |
| `isIssueOpen(issue)` | Whether an issue is still open - true until it has been resolved | 336 |
| `hasOpenIssue(data, record)` | Whether any open issue links to a record. — e.g. `hasOpenIssue(data, episode)` | 344 |
| `getOpenIssuesFor(data, record)` | Every open issue linked to a record, newest first — e.g. `getOpenIssuesFor(data, appointment.episodeId)` | 359 |
| `getOpenIssuePeriods(data, record)` | The periods during which a record had an open issue, oldest first. — e.g. `getOpenIssuePeriods(data, episode)` | 371 |
| `updateIssue(data, issueId, updates)` | Update an issue with the given fields and save it to the session | 411 |
| `resolveIssue(data, issueId, resolution, resolution.outcome, resolution.resolvedBy, [resolution.verifiedBy], [resolution.note], [resolution.resolvedAt])` | Close an issue, recording who closed it, when, how and why. | 428 |
| `getIssueTypes(raisedFrom)` | The issue types a journey offers, in the order the raise form lists them. — e.g. `getIssueTypes('episode') // wrong_personal_details first, then the image types, then other` | 467 |
| `getIssueTypeLabel(type)` | The display label for an issue type | 490 |
| `getIssueStatus(issue)` | An issue's status: open, or the outcome it was closed with. Renders as a tag — e.g. `{{ issue \| getIssueStatus \| toTag({ vocabulary: "issue" }) }}` | 499 |
| `isIssueHoldingReading(data, issue)` | Whether an open issue is holding up image reading at its episode's stage. — e.g. `{% if data \| isIssueHoldingReading(issue) %}` | 514 |
| `getOfferedIssueType([type], raisedFrom)` | The type to give a new issue: the one a link preselected, if the journey — e.g. `getOfferedIssueType(data.issueTemp.raise.type, 'reading') // 'missing_images' or null` | 538 |
| `getRaiseIssueErrors(answers)` | Errors for the answers to a raise an issue form. A description is required. — e.g. `const errors = getRaiseIssueErrors(data.issueTemp.raise)` | 553 |

### medical-information.js

`app/lib/utils/medical-information.js`

Summarise medical history items, symptoms, breast features, and other clinical information into concise display strings.

| Function | Description | Line |
|---|---|---|
| `isValidMedicalHistoryType(type)` | Check whether a string names a medical history type, by type or slug | 7 |
| `getMedicalHistoryType(type)` | Get a medical history type object, by type or slug | 19 |
| `getMedicalHistoryKeyFromSlug(slug)` | Get the camelCase data key for a medical history type from its slug | 32 |
| `isMedicalHistoryItemRemoved(item)` | Check whether a medical history item records something that has since been removed | 43 |
| `getBreastImplantSides(appointment)` | Get the breasts that have breast implants in place — e.g. `{% if (appointment \| getBreastImplantSides) \| length %}Has implants{% endif %}` | 63 |
| `summariseMedicalHistoryItem(item)` | Summarise a single medical history item into a concise string | 94 |
| `summariseMedicalHistory(medicalHistory)` | Summarise all medical history items into an array of summary strings | 275 |
| `getMedicalHistoryItems(medicalHistory)` | Get all medical history items as a flat array | 304 |
| `countMedicalHistoryItems(medicalHistory)` | Count total number of medical history items | 326 |
| `summariseSymptom(symptom)` | Summarise a single symptom into a concise string | 348 |
| `summariseSymptoms(symptoms)` | Summarise all symptoms into an array of summary strings | 429 |
| `summariseBreastFeature(feature)` | Summarise a single breast feature into a concise string | 443 |
| `summariseBreastFeatures(features)` | Summarise all breast features into an array of summary strings | 465 |
| `getPregnancyAndBreastfeeding(medicalInformation)` | Read the pregnancy and breastfeeding answers off an appointment's medical | 521 |
| `getHrtPregnancyAndBreastfeeding(medicalInformation)` | Read the HRT, pregnancy and breastfeeding answers off an appointment's medical information | 540 |
| `summarisePregnancyAndBreastfeeding(medicalInformation)` | Summarise the pregnancy and breastfeeding answers into an array of labels | 576 |
| `summariseHrtPregnancyAndBreastfeeding(medicalInformation)` | Summarise the HRT, pregnancy and breastfeeding answers into an array of summary strings | 598 |
| `summariseHrt(medicalInformation)` | Summarise the HRT answer, including the year if one was recorded | 612 |
| `summariseOtherMedicalInformation(medicalInformation)` | Summarise the free-text other medical information, truncating if long | 638 |
| `getMedicalInformationReviewStatus(appointment, sectionId)` | Get the review status of a section of the review medical information — e.g. `appointment \| getMedicalInformationReviewStatus("symptoms") \| toTag({ vocabulary: "medicalInformationReview" })` | 667 |
| `recordMedicalInformationReviews(data, sectionIds)` | Record the current user as reviewing sections of the review medical | 696 |

### mastectomy.js

`app/lib/utils/mastectomy.js`

Mastectomy imaging follow-up question, its display text, and the bilateral mastectomy outcome.

| Function | Description | Line |
|---|---|---|
| `getMastectomyImagingOptions(mastectomySide)` | Get the answers allowed for which breasts to image after a mastectomy | 25 |
| `getMastectomyImagingStep(formData)` | Work out whether a medical history form still needs the mastectomy imaging question | 36 |
| `tidyMastectomyImagingAnswers(formData)` | Tidy the mastectomy imaging answers on a medical history form before saving | 64 |
| `getMastectomyHeading(side)` | Get the heading for a mastectomy on one or both sides — e.g. `{{ "Right" \| getMastectomyHeading }}` | 96 |
| `describeMastectomyImaging(item)` | Describe the imaging recorded for a mastectomy in a medical history item | 109 |
| `getMastectomyImagingNotes(medicalHistory)` | Describe the mastectomies where images were taken, for readers — e.g. `{% for note in appointment.medicalInformation.medicalHistory \| getMastectomyImagingNotes %}` | 137 |
| `isBilateralMastectomyWithoutImages(item)` | Check whether a medical history item records a bilateral mastectomy with no images needed | 173 |
| `hasBilateralMastectomyWithoutImages(medicalHistory)` | Check whether an appointment's medical history has a bilateral mastectomy with no images needed | 187 |
| `getBilateralMastectomySuccessMessage(participantName, appointmentUrl)` | Build the success message for ending an appointment after bilateral mastectomy | 198 |

### expected-views.js

`app/lib/utils/expected-views.js`

Which mammogram views an appointment is expected to produce (after a mastectomy or for a technical recall), and how the views taken compare.

| Function | Description | Line |
|---|---|---|
| `describeViewCode(code)` | Describe a mammogram view code in words — e.g. `{{ "RMLO" \| describeViewCode }}` | 32 |
| `getExpectedViews(appointment)` | Work out which mammogram views an appointment is expected to produce, and why — e.g. `{% set expectedViews = appointment \| getExpectedViews %}` | 92 |
| `getImplantDisplacedViews(appointment)` | Get the implant displaced (Eklund) views an appointment takes as extras — e.g. `{% set implantDisplacedViews = appointment \| getImplantDisplacedViews %}` | 177 |
| `getTakenViews(mammogramData)` | Get the codes of the views taken in a set of mammogram data | 204 |
| `getExpectedViewStates(appointment, [mammogramData])` | Compare the views taken with the views expected, for each of the 4 standard views — e.g. `{% set viewStates = appointment \| getExpectedViewStates %}` | 216 |
| `getNotExpectedViews(appointment)` | Get the views that weren't expected and weren't taken — e.g. `{{ appointment \| getNotExpectedViews \| map("lower") \| dump }}` | 249 |
| `hasMissingExpectedViews(appointment, [mammogramData])` | Check whether any expected view has no images | 264 |
| `getImagedSides(mammogramData)` | Get the breasts that have at least one standard view taken — e.g. `{% set imagedSides = appointment.mammogramData \| getImagedSides %}` | 278 |
| `getReadableSides(mammogramData)` | Get the breasts a reader can give an opinion on and annotate — e.g. `{% set readableSides = appointment.mammogramData \| getReadableSides %}` | 294 |
| `hasIncompleteMammography(appointment)` | Check whether an appointment's mammography was incomplete — e.g. `{% if appointment \| hasIncompleteMammography %}Incomplete mammography{% endif %}` | 310 |

### sided-medical-history.js

`app/lib/utils/sided-medical-history.js`

Convert medical-history forms with per-procedure side answers to and from the stored per-breast fields, and validate missing sides.

| Function | Description | Line |
|---|---|---|
| `medicalHistoryFormToItem(formData, type)` | Convert medical history form answers into the stored per-breast fields — e.g. `{{ appointment.medicalHistoryTemp \| medicalHistoryFormToItem("breastImplantsAugmentation") }}` | 158 |
| `medicalHistoryItemToForm(item, type)` | Convert a stored medical history item into the answers its form pre-fills from | 221 |
| `getMissingMedicalHistorySides(formData, type)` | List the ticked items on a medical history form that have no side chosen | 270 |
| `getMissingOtherDetailsField(formData, type)` | Find the details field left empty when a form's "other" item is ticked | 300 |

### annotation-summary.js

`app/lib/utils/annotation-summary.js`

Summarise image reading annotations (abnormality type, level of concern, location) into concise display strings.

| Function | Description | Line |
|---|---|---|
| `levelOfConcernLabel(level)` | Map level of concern number to its label | 3 |
| `formatLevelOfConcern(level)` | Format level of concern as "Level X (label)" | 20 |
| `summariseAnnotation(annotation)` | Build a concise one-line summary for a single annotation | 34 |
| `summariseAnnotations(annotations)` | Summarise a list of annotations into one-line strings | 74 |

### arrays.js

`app/lib/utils/arrays.js`

Array helpers: find by key/id, filter, push (immutable), remove empty. Supports lodash dot notation for nested property access.

| Function | Description | Line |
|---|---|---|
| `findById(array, id)` | Find an object by ID in an array | 5 |
| `push(array, item)` | Append an item to an array, returning a new array (deep clones the item) | 17 |
| `includes(array, value)` | Check if an array includes a value | 30 |
| `find(array, key, value)` | Find first array item where the specified key matches the value — e.g. `const users = [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}]` | 42 |
| `removeEmpty(items)` | Remove empty items from arrays or strings | 58 |
| `where(array, key, compare)` | Filter array to items where the specified property matches one of the comparison values — e.g. `where([{type: 'dog'}, {type: 'cat'}], 'type', 'dog') // Returns [{type: 'dog'}]` | 93 |
| `removeWhere(array, key, compare)` | Filter array to remove items where the specified property matches one of the comparison values — e.g. `removeWhere([{type: 'dog'}, {type: 'cat'}], 'type', 'dog') // Returns [{type: 'cat'}]` | 116 |
| `map(array, filterName)` | Apply a filter to each element in an array | 139 |
| `isArray(value)` | Check if a value is an array — e.g. `isArray([1, 2, 3]) // Returns true` | 163 |
| `formatList(items)` | Join items into a list for a sentence, with "and" before the last — e.g. `formatList(['Jane', 'Priya', 'Agatha']) // 'Jane, Priya and Agatha'` | 177 |

### objects.js

`app/lib/utils/objects.js`

Object utilities for extracting and flattening values.

| Function | Description | Line |
|---|---|---|
| `getObjectValues(obj, [options], [options.recursive], [options.includeArrays], [options.removeEmpty])` | Extract all values from an object into a flat array — e.g. `getObjectValues({ name: 'Jane', age: 30 }) // Returns ['Jane', 30]` | 5 |
| `mergeObjects(target, [changes])` | Shallow-merge two objects, the second winning. — e.g. `mergeObjects({ scope: 'open', state: 'x' }, { state: 'y' })` | 55 |

### summary-list.js

`app/lib/utils/summary-list.js`

NHS summary list helpers: replace empty row values with "Enter X" links or "Not provided" text, and remove the bottom border from the last row.

| Function | Description | Line |
|---|---|---|
| `handleSummaryListMissingInformation(input, showNotProvidedText)` | Convert value object to "Enter X" link if empty, or show "Not provided" | 18 |

### random.js

`app/lib/utils/random.js`

Seeded random functions for stable prototype data. Results are stable per page URL — use the `name` param to get different values for different purposes on the same page.

| Function | Description | Line |
|---|---|---|
| `randomBool(probability, [name], [seed])` | Generate a random boolean with consistent results | 64 |
| `randomItem(array, [name], [seed])` | Select a random item from an array with consistent results | 82 |
| `randomItems(array, count, [name], [seed])` | Select multiple random items from an array with consistent results | 100 |
| `randomOneOf(valueIfTrue, valueIfFalse, probability, [name], [seed])` | Choose between two values based on probability | 134 |
| `randomInt(min, max, [name], [seed])` | Generate a random integer in a range | 162 |
| `randomWeighted(weights, [name], [seed])` | Use weighted selection with consistent results | 181 |
| `seededFaker([name], [seed])` | Create a seeded faker instance with consistent results | 224 |
| `createSeededRandom(seed)` | Make a seeded random number generator: a drop-in for Math.random that gives the same sequence for the same seed. — e.g. `const bookingRandom = createSeededRandom('rubie-day0-clinic1')` | 256 |
| `resetCallSequence()` | Reset the per-render call sequence counter — call once per page load (via middleware) | 284 |

### urls.js

`app/lib/utils/urls.js`

Canonical URLs for the main pages (participant, episode, clinic, appointment, reading case). Build links through these rather than concatenating paths.

| Function | Description | Line |
|---|---|---|
| `getParticipantUrl(participantOrId)` | Get the URL for a participant's record — e.g. `getParticipantUrl(participant) // '/participants/bc724e9f'` | 7 |
| `getEpisodeUrl(episode)` | Get the URL for an episode page — e.g. `getEpisodeUrl(episode) // '/participants/bc724e9f/episodes/ep1234'` | 20 |
| `getClinicUrl(clinicOrId)` | Get the URL for a clinic page — e.g. `getClinicUrl(clinic) // '/clinics/a9ovz0oj'` | 32 |
| `getAppointmentUrl(appointment)` | Get the URL for an appointment page — e.g. `getAppointmentUrl(appointment) // '/clinics/a9ovz0oj/appointments/9vqig4uc'` | 45 |
| `getReadingCaseUrl(readingCaseOrId)` | Get the URL for a reading case page — e.g. `getReadingCaseUrl(readingCase) // '/reading/cases/ruj64jdd'` | 57 |
| `getRaiseIssueUrl(records, [records.readingCase], [records.appointment], [records.episode], [records.participant], raisedFrom, [type])` | Get the URL for the raise an issue form, raised on the most specific record — e.g. `getRaiseIssueUrl({ readingCase, episode }, 'reading_case')` | 70 |

### breadcrumbs.js

`app/lib/utils/breadcrumbs.js`

The participant-rooted breadcrumb trail case pages carry. Pages set breadcrumbItems with getCaseBreadcrumb; layout-base renders it.

| Function | Description | Line |
|---|---|---|
| `getCaseBreadcrumb([participant], [episode])` | Build breadcrumb items for a case page, ending at the deepest ancestor — e.g. `getCaseBreadcrumb() // Participants` | 12 |

### referrers.js

`app/lib/utils/referrers.js`

Referrer chain navigation for multi-level back links. Use these instead of hardcoded back link URLs. See the module-level comment in the file for full usage examples.

| Function | Description | Line |
|---|---|---|
| `getReturnUrl(url, referrerChain, [scrollToId])` | Get destination from referrer chain, falling back to provided URL if no referrer — e.g. `<a href="{{ '/default-path' \| getReturnUrl(referrerChain) }}">Back</a>` | 27 |
| `urlWithReferrer(url, referrerChain, [scrollToId])` | Add referrer to URL as query parameter with optional scroll anchor — e.g. `<a href="{{ '/next-page' \| urlWithReferrer(referrer) }}">Continue</a>` | 112 |
| `appendReferrer(existingReferrerChain, newUrl)` | Append a URL to an existing referrer chain — e.g. `{% set updatedReferrer = referrerChain \| appendReferrer(currentUrl) %}` | 139 |
| `modalBreakout(url)` | Append `?_modal_breakout=1` (or `&_modal_breakout=1`) to a URL so that the | 163 |

### roles-and-permissions.js

`app/lib/utils/roles-and-permissions.js`

User role checks. Use these instead of comparing role strings directly.

| Function | Description | Line |
|---|---|---|
| `hasRole(user, role)` | Check if a user has a specific role | 14 |
| `hasAnyRole(user, roles)` | Check if a user has any of the specified roles | 28 |
| `hasAllRoles(user, roles)` | Check if a user has all of the specified roles | 42 |
| `hasPermission(user, permission)` | Check if a user has a specific permission | 56 |
| `hasAnyPermission(user, permissions)` | Check if a user has any of the specified permissions | 74 |
| `requiresImplantImaging(appointment)` | Check whether an appointment needs a user with implant imaging training | 104 |
| `getImplantImagingReason(appointment)` | Describe why an appointment needs a mammographer with implant imaging | 121 |
| `canUserScreenAppointment(user, appointment)` | Check whether a user is able to screen a given appointment | 140 |
| `isClinician(user)` | Check if a user is a clinician | 158 |
| `isAdministrative(user)` | Check if a user has an administrative role | 168 |
| `isHybridUser(user)` | Check if a user has both clinical and administrative roles | 178 |
| `getRolesText(user, separator)` | Get all roles for a user as formatted string | 188 |
| `isCurrentUser(user)` | Check if a user is the current user | 202 |
| `getEntriesSinceStart(appointment)` | Get an appointment's activity log entries since it was last started, so | 226 |
| `getAppointmentOwnerId(appointment)` | Get the id of the user who owns an appointment now: whoever last claimed, — e.g. `{{ appointment \| getAppointmentOwnerId \| getUsername }}` | 246 |
| `isOwnedByCurrentUser(appointment)` | Check if the current user owns an appointment | 260 |
| `canHandOverAppointment(appointment, userId)` | Check if a user can hand an appointment over: only whoever is running it — e.g. `{% if appointment \| canHandOverAppointment(currentUser.id) %}` | 273 |
| `canReleaseAppointment(appointment, userId)` | Check if a user can release an appointment: only whoever has claimed it. — e.g. `{% if appointment \| canReleaseAppointment(currentUser.id) %}` | 290 |
| `canTakeOverAppointment(appointment, userId)` | Check if a user can take over an appointment someone else has claimed, is — e.g. `{% if appointment \| canTakeOverAppointment(currentUser.id) %}` | 309 |
| `getImagesTakenByName(appointment, [options])` | Get the display name of whoever is taking, or took, an appointment's — e.g. `{{ (appointment \| getImagesTakenByName) or (currentUser.id \| getUsername) }}` | 329 |
| `getAppointmentMammographerIds(appointment)` | Get the ids of every user who worked on an appointment since it was last | 349 |
| `getLastHandOver(appointment)` | Get the most recent hand over of an appointment since it was started — e.g. `{% set handOver = appointment \| getLastHandOver %}` | 377 |
| `getEndedByLabel(appointment)` | Get the label for who gave an appointment that was never started its — e.g. `{{ appointment \| getEndedByLabel }} // 'Cancelled by'` | 394 |
| `getAppointmentMammographerSummary(appointment, [options])` | Get everyone who worked on an appointment, with what they did, for — e.g. `{{ appointment \| getAppointmentMammographerSummary({ identifyCurrentUser: true }) }}` | 464 |
| `getAppointmentMammographerNames(appointment, [options], [options.currentUserFirst])` | Get the names of everyone who worked on an appointment, most relevant — e.g. `{{ appointment \| getAppointmentMammographerNames({ identifyCurrentUser: true, currentUserFirst: true }) \| join(", ") }}` | 486 |

### filter-list.js

`app/lib/utils/filter-list.js`

Generic checkbox filtering for index pages: parse selected values from the query, apply filter groups, count options (faceted), and describe what is selected. See docs/filtering.md.

| Function | Description | Line |
|---|---|---|
| `getRevealedGroupNames(groups)` | The names of every group that another group's option reveals - the groups a | 46 |
| `parseFilterQuery(query, groups)` | Read the selected filter values out of a query string, discarding anything | 82 |
| `applyFilterGroups(rows, groups, selected)` | The rows matching every group's selection. An unselected group filters | 148 |
| `getFilterCounts(rows, groups, selected)` | How many rows each option would show. | 161 |
| `buildFilterUrl(baseUrl, [selected], [extraParams])` | Build a URL carrying a filter selection plus any params the page keeps | 202 |
| `describeSelectedFilters(groups, selected, baseUrl, [extraParams])` | The active filters as a flat list, each with the URL that removes it - the | 230 |
| `hasSelectedFilters(selected)` | Whether anything is selected at all - for showing or hiding the summary. | 279 |

### search.js

`app/lib/utils/search.js`

Shared free-text participant search: name orderings (including “SURNAME, Firstname”) and NHS number.

| Function | Description | Line |
|---|---|---|
| `normaliseSearchQuery(query)` | The forms of a search query worth matching against. | 11 |
| `getSearchableNames(participant)` | The name orderings a participant could be searched by. | 46 |
| `participantMatchesQuery(participant, query)` | Whether a participant matches a free-text search of their name or NHS | 71 |

### utility.js

`app/lib/utils/utility.js`

General-purpose type coercion (`falsify`) and limiting utilities.

| Function | Description | Line |
|---|---|---|
| `falsify(value)` | Coerces a value to boolean, handling common web cases. Useful for converting json / html attributes from strings to their appropriate boolean values. | 3 |
| `normaliseString(value, [property])` | Normalise string | 36 |
| `limitTo(input, limit)` | Limit array or string to first x items/characters with support for negative indices | 90 |

## Filters

Nunjucks filters only — not automatically available in route files.

### formatting.js

`app/filters/formatting.js`

Display formatting for yes/no answers and ordinal names.

| Function | Description | Line |
|---|---|---|
| `formatAnswer(value, [options], [options.yesValue], [options.noText], [options.notAnsweredText], [options.yesPrefix])` | Format a yes/no/not answered response with optional additional details — e.g. `formatAnswer("yes", { yesValue: "Details here" }) // Returns "Yes - Details here"` | 3 |
| `getOrdinalName(integer)` | Convert a 1-based integer to its ordinal name — e.g. `getOrdinalName(1) // 'first'` | 41 |
| `getOrdinalNameIndex0(integer)` | Convert a 0-based index to its ordinal name (0 → 'first', 1 → 'second', etc) — e.g. `getOrdinalNameIndex0(0) // 'first'` | 79 |
| `getOrdinalNumber(integer)` | Convert a 1-based integer to its ordinal number with suffix — e.g. `getOrdinalNumber(1) // '1st'` | 90 |

### forms.js

`app/filters/forms.js`

Injects matching flash error messages into NHS form component configs by field name.

| Function | Description | Line |
|---|---|---|
| `populateErrors(component)` | Add error messages to form components based on flash messages | 3 |
| `openInModal(component, modalId, [loadUrl])` | Transform a button, summary list action item, or full summary list component — e.g. `{{ button({ text: "Add", href: addUrl } \| openInModal(modalId)) }}` | 36 |
| `getFlashError(name)` | Get a flash error object for a specific field name from the template context. | 127 |

### nunjucks.js

`app/filters/nunjucks.js`

Nunjucks-specific helpers: joining arrays, resolving user names from IDs, template debugging, and template literal support.

| Function | Description | Line |
|---|---|---|
| `log(a, [description])` | Render a value to the browser console via an inline script tag (for template debugging) | 6 |
| `join(input, [delimiter], [attribute], [options], [options.filterEmpty], [options.toString])` | Safely join array elements with proper undefined/null handling — e.g. `join(['a', 'b', 'c'], ', ') // 'a, b, c'` | 23 |
| `getUsername(userId, [options], [options.identifyCurrentUser], [options.useYou])` | Get a user's name by user ID, as 'Firstname Lastname' | 99 |
| `getContext()` | Return the full Nunjucks template context — useful for debugging | 132 |
| `parseJsonString(value)` | Safely parse a JSON string and return the resulting object, or return structured data as-is | 141 |

### tags.js

`app/filters/tags.js`

Convert status strings to NHS `<strong class="nhsuk-tag">` HTML elements.

| Function | Description | Line |
|---|---|---|
| `toTag(status, [options], [options.vocabulary])` | Convert a status string into an NHS tag | 7 |

### markdown.js

`app/filters/markdown.js`

Convert markdown strings to Nunjucks-safe HTML using markdown-it. Output does not need `| safe`.

| Function | Description | Line |
|---|---|---|
| `markdown(content)` | Convert markdown to HTML — e.g. `{{ "## Heading" \| markdown }}` | 12 |

