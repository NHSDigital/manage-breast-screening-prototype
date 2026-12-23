# Data conventions: reading and updating seed data

How participant, clinic, appointment, episode and issue data works in this prototype, and the rules to follow when changing it.

## How it works

The generated seed data (`data.participants`, `data.clinics`, `data.appointments`, `data.episodes`, `data.issues`)
is **shared and read-only**. It is loaded once at boot into a shared store
([app/lib/data-store.js](../app/lib/data-store.js)) and attached to every
request by middleware in [app/routes.js](../app/routes.js) - it is not copied
into each session.

A user's session only stores **changed records** in `data._changes` (whole
replacement records, keyed by id). The attach middleware overlays those onto
the shared arrays on each request, so `data.appointments` etc always look exactly
like a plain per-session copy - reading them needs no special knowledge.

## Reading data

No change from what you'd expect. In views and routes, read `data.appointments`,
`data.participants`, `data.clinics` as normal. Lookups, filters, maps and the
Nunjucks `sort` filter are all fine.

## Updating data

Never assign to properties of a record you got from one of these collections -
in development they are frozen, and the assignment will be **silently
ignored** (this codebase runs in sloppy mode, so frozen objects don't throw).
If a change you made mysteriously doesn't stick, this is almost certainly why.
This silence is a deliberate trade-off: making mutations throw would need
`'use strict'` everywhere or Proxy-wrapped records, and neither is worth the
complexity here. The freeze's main job - stopping one session's changes
leaking into every other session - holds either way.

Instead, do one of:

- **Use the update helpers** - `updateAppointment`, `updateAppointmentData`
  ([app/lib/utils/appointment-data.js](../app/lib/utils/appointment-data.js)),
  `updateAppointmentStatus`
  ([app/lib/utils/appointment-status.js](../app/lib/utils/appointment-status.js)),
  `updateParticipant` ([app/lib/utils/participants.js](../app/lib/utils/participants.js))
  and `updateEpisode` / `updateEpisodeStage` ([app/lib/utils/episodes.js](../app/lib/utils/episodes.js)).
  Build a whole replacement record (spread the old one, change what you need)
  and pass it in. The helpers write it to the session's `_changes` for you.

- **Use the temp working copy** - the appointment flow checks out
  `data.appointment` / `data.participant` (deep clones) for multi-page forms, and
  `saveTempAppointmentToAppointment` / `saveTempParticipantToParticipant` commit them
  back. Mutating the temp copies is fine - they're session-local clones.

```js
// Wrong - mutates a shared record, silently dropped in dev
const appointment = data.appointments.find((e) => e.id === appointmentId)
appointment.status = 'complete'

// Right - build a replacement and save through a helper
updateAppointmentData(data, appointmentId, { status: 'complete' })
```

Arrays and nested objects inside records are shared too: don't `push` to
them - copy first (`[...appointment.things, newThing]`).

## Regeneration and profile swaps

Regenerating data (daily, or via `/settings`) reloads the shared store and
changes its `generationId`. Session changes are stamped with the generation
they were made against, and stale changes are discarded automatically - so a
profile swap resets everyone's data. This is intentional demo behaviour.

## Sharing changes between browsers

Several browsers can work on the same data, so reception can check someone in
and the mammography room sees them arrive. [app/lib/shared-data.js](../app/lib/shared-data.js)
owns it. Normally each session keeps its own `_changes`; when sharing, the
attach middleware points `data._changes` at a changes object held in server
memory instead, and keeps it out of the saved session.

There are three modes, server-wide:

- **Browsers that join** (`off`) - a session shares only once it has joined,
  with “Start shared data” on the index or “This browser: Sharing” in
  `/settings`, which set `data.settings.sharedData.joined`. Sessions that joined share one set of
  changes; the rest keep their own. The default, so nobody's data changes
  under them unless they ask.
- **Every browser** (`on`) - every session shares one set of changes, the same
  set joined browsers use.
- **By room** (`room`) - sessions in the same named room share changes. A
  session in no room keeps its own.

The mode starts from the `SHARED_DATA_MODE` environment variable (`off`, `on`
or `room`; set it on the Heroku app for user research), and `/settings` can
change it until the server restarts. Room names are fixed in `sharedData.rooms`
in [app/config.js](../app/config.js). A browser joins a room from `/settings`,
or by adding `?room=` and the room name to any address (`?room=research-1`;
`?room=none` leaves). The room is stored per session in
`data.settings.sharedData.room`.

When this browser is sharing, or the mode is By room, the footer says so
(“Shared data: on”, the room's name, or “not in a room”), linking to the
setting.

Starting to share is like a reset for that browser: changes it made on its own
are dropped, not merged into the shared ones. Leaving a room, stopping
sharing, or the mode changing so it no longer shares, starts it afresh too.

Change `data.settings.sharedData` with `setSharedDataSetting`, which copies
rather than writing in place: a new session's `settings` is the session
defaults' own object, so a write on its first request would change the
defaults for every session after.

What stays per session: the current user, settings, filters and every temp
working copy (`data.appointment`, `data.participant`, `imageReadingTemp`,
`issueTemp`).

The current user, the room and whether the browser has joined are also kept
in a long-lived cookie
([app/lib/middleware/remembered-sign-in.js](../app/lib/middleware/remembered-sign-in.js)),
so a browser keeps them through a server restart or a data reset. Nothing else
in the session is kept.

Every browser starts signed in as the same user, so two browsers sharing data
are easily the same person. The server notes which user each sharing browser is
signed in as (`recordPresence`), and the choose user page tags users signed in
on other browsers on the same channel. Choosing one of them shows a warning
first, with the option to continue anyway. Each tag is a live region: joining,
switching user, leaving and resetting send a notice for `users.signedIn`, so it
updates in place. A browser counts until 30 minutes after its last request,
kept fresh by the live update heartbeat while a page is open, and is forgotten
straight away when it resets its data. Like the shared changes, this is in
memory only.

“Start shared data” on the index joins this browser (when the mode is Browsers
that join) and goes to the choose user page, so the person starting picks who
they are. “Stop sharing” on the index, or “Not sharing” in `/settings`, leaves.

Shared changes live in memory only. They reset on restart, and on regenerate.
"Reset data" in the footer clears the shared changes for everyone sharing them
(the whole server in On mode, the room in By room mode), and brings a browser in
a room back to the same room. With JavaScript, `main.js` does this without a
page. Without, the link goes to `/shared-data/reset`, a confirmation page like
the kit's own, whose form clears the shared changes and then hands on to the
kit's reset.

**Writes must go through the update helpers.** They all record changes with
`recordChange`, which is also the one place that tells other browsers something
changed. A write into `data._changes` directly would be shared but nobody would
hear about it.

**Live updates.** Pages listen on `/shared-data/events` (server-sent events,
loaded only when the browser is sharing). Each notice names the changed record
and the ids it links to (`clinicId`, `participantId` and so on, or an issue's
`links`), plus the record's top-level fields that changed. It is not sent back
to the session that made it. On the page:

- an element with `data-live-region`, an `id`, and `data-live-ids` listing the
  ids it shows is refreshed in place when one of them changes. The clinic list
  (`#clinic-appointments` in [clinics/show.html](../app/views/clinics/show.html))
  is one
- a live region can also list the fields it shows in `data-live-fields`, as
  `collection.field` (for example `appointments.status`). It then refreshes
  only when one of those fields changed. The appointment header (with its tabs)
  and the appointment tab's details card do this with `appointmentLiveFields`
  (`APPOINTMENT_LIVE_FIELDS` in
  [app/routes/appointments/index.js](../app/routes/appointments/index.js)), so
  a check-in, start or pause elsewhere shows straight away. That list also
  names the episode fields a status change moves, so the change to the episode
  doesn't show the banner. The workflow status bar uses the same list plus
  `issues.status`, so an issue raised elsewhere shows its tag. The clinic
  header and the clinics list refresh for `clinics.status`, when a clinic is
  closed
- if the page shows the changed record, and no refreshed region shows
  everything that changed, a banner says the page has been updated, with a link
  to refresh. It never reloads by itself, so nothing typed is lost. The records
  a page shows are its appointment, participant and episode, or its clinic when
  it isn't an appointment page, so a change to another appointment in the same
  clinic doesn't show the banner on an appointment page
- screen reader users hear what changed, through a status element in the page.
  A region can give its message in `data-live-announcement`, worded for the new
  state (the appointment header says “Appointment status: Checked in”).
  Otherwise the message is generic

To make another page update live, mark the part that changes as a live region.
No server change is needed. Keep form inputs out of live regions: a refresh
resets any input that isn't being typed in.

Regions are refreshed by fetching the current page again with an
`X-Region-Refresh` header (`refreshRegionsFromPage` in
[lib/regions.js](../app/assets/javascript/lib/regions.js), which a page's own
script can also use, as the close clinic page does). That request does not use
up flash messages, and a route can check `res.locals.isRegionRefresh` to skip
anything that should only happen on a real visit.

Each open tab holds one connection to the stream, and browsers allow about six
connections to one address. With six or more prototype tabs open while sharing,
pages can stall until a tab is closed. Keep to a few tabs per browser.

Pages reconnect by themselves when the server restarts. Locally, the kit's
proxy never answers a request it can't pass on to the app, so a reconnect made
mid-restart would hang and use up a connection. The server asks browsers to
wait 10 seconds before reconnecting, and a page replaces any connection that
has gone 40 seconds without a heartbeat.

**Working copies go stale.** A browser's working copy of an appointment
(`data.appointment`) is taken when it first opens that appointment. The
appointment context middleware in
[app/routes/appointments/index.js](../app/routes/appointments/index.js) keeps
its status, status history, attribution, activity log and completion order in
step with the saved record, since only the update helpers change those. Anything else
another browser saves, such as medical information, is not picked up until
the working copy is taken again. Last save wins.

## Appointment attribution

Who did what on an appointment is stored on it, not worked out from other
fields. Two fields hold it, and only the helpers in
[app/lib/utils/appointment-attribution.js](../app/lib/utils/appointment-attribution.js)
write them, so the owner, who did what and the history can't disagree:

```js
appointment.attribution: {      // current state
  claimedAt, claimedBy          // who claimed it; cleared if released
  startedAt, startedBy          // never cleared, except by a discard
  ownerId                       // who has it now; cleared when it ends
  authorisedBy, authorisedAt    // who authorised imaging, and when
  imagesTakenBy,                // who is taking, or took, the images: a user id,
  imagesTakenByOtherName        //   or the name of someone who isn't a user
  endedAt, endedBy              // who gave it its final status; cleared if undone
}
appointment.activityLog: [      // history; only grows
  { type, userId, timestamp, details }
]
```

- **Claim.** A mammographer claims a scheduled or checked in appointment
  before collecting the participant (`claimed`, details: the status before).
  Its status becomes `claimed` (counted as active) and they own it, but it
  hasn't started: confirming identity starts it, so `startedAt` is when
  identity was confirmed. Until then only confirm identity and the pages it
  links to are open; later workflow pages redirect there
  (`PAGES_AFTER_STARTING` in the appointment middleware). The owner can
  release it (`released`), from confirm identity, the appointment page or
  exit appointment, which puts back the status it had before the claim
  (`getStatusBeforeClaim`) and clears `claimedAt`, `claimedBy` and the
  owner. Anyone else can take over a claim; it stays claimed, with them as
  the claimant. A claim never expires. Claiming something someone else has
  just claimed or started shows a message instead.
- **Owner.** Starting, resuming or pausing an appointment makes that person
  the owner, so a paused appointment keeps whoever paused it. Anyone else
  takes it over (`taken_over`, with `previousOwnerId`), after confirming.
  Ending it clears the owner; undoing the end gives
  it back to the last owner in the log if it is in progress again.
- **Hand over.** The owner can hand an in-progress appointment over at any
  step. Its status becomes `waiting` (counted as in progress, like `paused`)
  and nobody owns it until someone picks it up, carrying on from the first
  workflow step it hasn't completed (`getAppointmentNextWorkflowStep`).
  Another mammographer can also take over an appointment someone else is
  running; changes the previous owner hasn't saved are lost.
  `getLastHandOver` gives who handed it over and when. The ways to hand
  over only show when `settings.appointment.handOver` is `'true'` (off by
  default, turned on from `/settings`). It only hides them: the hand over
  routes still work with it off.
- **Ended by.** Whoever gives the appointment a final status (complete,
  partially screened, attended not screened, did not attend, cancelled or
  rescheduled), whether or not it was started. So it is also who cancelled
  it or requested the reschedule. Moving to a different final status, such
  as rescheduling an appointment attended but not screened, records whoever
  did that. An appointment that was never started has
  only `endedAt` and `endedBy`; `startedBy` is what shows it was started.
  `getEndedByLabel` gives its label, such as "Cancelled by".
- **Authorised by.** Set once, by whoever first presses "Complete all and
  authorise imaging" (`authorise-imaging-answer`). Pressing it again, or
  revisiting the page, by anyone, doesn't change it. An appointment stopped
  before then has no `authorisedBy`; who stopped it is `endedBy`.
- **Images taken by.** Recorded when imaging starts (images arrive, or manual
  images are recorded), even when it is the current user. Choosing someone in
  "Change who is taking the images" sets it straight away, to a user
  (`imagesTakenBy`) or someone who isn't one (`imagesTakenByOtherName`);
  imaging starting then keeps them. Choosing yourself before imaging starts
  leaves it unchosen, so a take over still records whoever takes the images.
  It can only be changed while the appointment is in progress
  (`canChangeImagesTakenBy`). Until it is recorded, pages show the current
  user.
- **IR(ME)R roles.** Everyone who works on an appointment (confirming
  identity, authorising, taking the images) is an IR(ME)R operator, so roles
  aren't stored or shown: the attribution records what each person did.
  Authorising is usually an operator acting under guidelines written by the
  IR(ME)R practitioner, who isn't at the appointment.
  `getAppointmentMammographerIds` lists everyone who worked on it, so it is
  also the list of operators.
- **Log entry types:** `checked_in`, `check_in_undone`, `claimed`
  (details: the status before), `released` (details: the status it went
  back to), `started`,
  `identity_confirmed`, `imaging_authorised`, `imaging_started`
  (details: who is taking the images), `images_taken_by_changed` (details:
  who is taking them now and who was before), `paused`, `resumed`,
  `handed_over`, `picked_up`, `taken_over` (details: who had it before),
  `discarded`, `ended` and `end_undone`
  (details: the status). Status changes write check-in and ending entries
  through `updateAppointmentStatus`; the workflow routes call the other
  helpers.

Attribution writes build on the saved record (`useSavedAppointment: true`),
never the working copy, so recording who did something doesn't also save
unsaved edits. They update the working copy too, so the page agrees.

Read them through the display helpers in
[app/lib/utils/roles-and-permissions.js](../app/lib/utils/roles-and-permissions.js):
`getAppointmentOwnerId` and `isOwnedByCurrentUser`, `getImagesTakenByName`,
`getAppointmentMammographerSummary` (everyone with what they did, including
who ended it unless they completed it), `getEndedByLabel` (for an appointment never started) and
`getAppointmentMammographerNames` (names, most relevant first).

### Medical information reviews

Each section of the review medical information page is marked as reviewed
on the appointment, so whoever picks it up sees what has been done:

```js
appointment.medicalInformationReview: {
  [sectionId]: { reviewedBy, reviewedAt }   // first review only
}
```

The section ids are `MEDICAL_INFORMATION_REVIEW_SECTION_IDS` in
[app/lib/utils/medical-information.js](../app/lib/utils/medical-information.js).
"Mark as reviewed" and "Review at imaging" save in the background
(`medical-information/review-section`); leaving breast features to review at
imaging is remembered but isn't recorded as a review. Either button that authorises
imaging marks any section not yet reviewed. Unlike attribution, these go to
the working copy, so they are saved with the rest of the appointment, such as
on hand over or pause. A discard clears them. Breast features left to review
at imaging keep `workflowStatus['review-breast-features-after-imaging']`,
which takes precedence until the features are saved.
`getMedicalInformationReviewStatus` gives each section's tag.

## Episodes

An **episode** is one screening round for a participant - the container the
appointment(s) for that round sit in. Every appointment has an `episodeId`, and
every episode lists its `appointmentIds`. Accessors live in
[app/lib/utils/episodes.js](../app/lib/utils/episodes.js) (and so are
available as Nunjucks filters): `getEpisode`, `getEpisodesForParticipant`,
`getCurrentEpisode`, `getEpisodeAppointments`. `getEpisodeReadingStatus` lives in
[app/lib/utils/reading.js](../app/lib/utils/reading.js).

### Open or closed

An episode is **open** until it closes. While open, its `stage` says how far
through the process it has got:

```
scheduled → mammograms → reading → assessment      (open)
                 ↑___________|                      technical recall
closed                                              (outcome + closedDate set)
```

`assessment` needs no modelling of its own - it is simply an open episode that
has not concluded. Use `isEpisodeOpen` / `isEpisodeClosed` rather than
comparing `stage` yourself.

When an episode closes it takes an **outcome** - the meta-level answer to what
the round found, not the detail of how it got there:

| Outcome | Meaning |
|---|---|
| `routine_recall` | Clear. Reading found nothing, or assessment didn't. |
| `refer_for_treatment` | Cancer or abnormality found; the round ends by referring them into treatment. |
| `no_result` | The round ended without a screening result. |

Why there was no result (did not attend, cancelled, attended but not screened)
lives on the **appointment**, not the episode - it isn't stored twice.

An appointment ended because of a bilateral mastectomy with no images has
`appointmentStopped.needsReschedule: 'permanent-exclusion'`,
`appointmentStopped.stoppedReason: ['Other reason']`, and
`appointmentStopped.otherDetails: 'Bilateral mastectomy'`. Its appointment
medical history records a mastectomy on both breasts and
`mastectomyImagingSide: 'None'`. This outcome means the participant will not be
invited to future screening episodes; it is not an opt-out request.

### Mammograms

An episode carries its own record of the images its round produced:
`episode.mammograms`, one entry per image set, oldest first:

```js
{ takenDate, appointmentId, breastScreeningUnitId, locationId, viewCount, imagesTakenBy? }
```

`updateAppointmentStatus` writes an entry the moment an appointment reaches a
screened status, and removes it again if that is undone. The raw image data
stays on the appointment (`mammogramData`) - the episode entry is a summary of it.

Read this - via `getEpisodeMammogramDate` / `getLastMammogram` - rather than
deriving "were they screened" from appointment timing: a missed appointment
still has timing, and must never look like someone's last mammogram.

Historic episodes hold one entry with no `appointmentId` or `locationId`. They
also carry `imagesTakenBy`, the mammographer who took the images, since
there is no appointment record to look it up from. A technical recall adds a
second entry when the re-screen happens; one entry per image set is also the
skeleton the reading-cases model (a future piece of work) hangs off.

### Expected views

Which of the four standard views (`RCC`, `RMLO`, `LCC`, `LMLO`) an appointment
is expected to produce is **derived, not stored**. Use `getExpectedViews(appointment)`
([app/lib/utils/expected-views.js](../app/lib/utils/expected-views.js)), which
works it out in this order:

1. `appointment.requestedViews`, for a technical recall (not yet created by
   anything - the recall appointment work will copy it from the reading outcome)
2. The mastectomy imaging answers (`mastectomyImagingSide`) in the
   appointment's medical history. Several mastectomies combine to the breasts
   all of them allow. A lumpectomy doesn't change anything
3. Otherwise all four

The views in `mammogramData.views` are always the record. Compare them with
the plan using `getExpectedViewStates`, which gives each standard view a state:
`taken` (whether expected or not), `missing` (expected, no images) or
`notExpected` (not expected, no images - not a problem). Status is
`partially_screened` only when a view is `missing` (`hasMissingExpectedViews`),
and reading's "Incomplete" flag needs the mammographer's "Not all mammograms
taken" answer as well as a missing view (`hasIncompleteMammography`).

There is no override: if the mammographer takes something different from the
plan, the images taken say so, and "Not all mammograms taken" and notes for
readers explain why. Seed data generates medical information before images, so
the generator takes only expected views, plus any implant displaced views below.

#### Implant displaced views

A breast with implants in place also gets a CC implant displaced (Eklund) view,
`RCCID` or `LCCID`, taken after the standard set. `getImplantDisplacedViews(appointment)`
says which: breasts with implants (`getBreastImplantSides`) that are imaged, and
none for a technical recall. They are extras, not expected views, so they never
count as missing and `getExpectedViewStates` ignores them. They are stored in
`mammogramData.views` as `rightCCID` and `leftCCID`, the keys manual entry uses.
`getBreastImplantSides` also decides implant image sets, whether the appointment
needs an implant-trained mammographer, and reading's complex case flag, so only
items recorded as "Breast implants" count.

### Advancing an episode

`updateAppointmentStatus` moves the episode to wherever the appointment's new status
leaves it (check-in → `mammograms`, complete → `reading`, did not attend →
`closed`), so routes don't have to know episodes exist. It uses the maps in
`episodes.js`, which the seed generator also uses, so generated episodes sit
exactly where a real one would after the same appointments.

**Writing a read deliberately does not close the episode.** Two opinions and a
computed outcome is not a confirmed result, and there is no step in the app
that confirms one yet. `advanceEpisodeForReadingOutcome` is what that step
should call when it exists; until then an episode stays in `reading`.

To change an episode directly, use `updateEpisode` / `updateEpisodeStage` - the
same replacement-record rules apply as for appointments. Stage moves are **not
validated**: any stage can follow any other. A transition map arrives with the
statuses work.

### What an episode is always allowed to assume

The generator checks these on every run and warns loudly if any is broken
(`checkEpisodes` in
[episode-generator.js](../app/lib/generators/episode-generator.js)):

- A **closed** episode has a `closedDate` and a valid outcome; an **open** one
  has no outcome.
- A **historic** episode is always closed, and never has appointments. It has
  mammogram entries exactly when its outcome isn't `no_result`.
- An episode's **`mammograms`** entries match its appointments that reached a
  screened status, one each.
- An episode in **`reading`** contains a completed mammogram appointment that
  is still within the reading window. Nothing can be in reading without images
  to read.

A round screened longer ago than the reading window closes rather than sitting
in `reading` forever - it was read at the time, we just don't seed reads going
back that far.

### Reading cases

A **reading case** is one set of mammograms being read. Cases live on the
episode as `episode.readingCases[]`, one per image set, oldest first — the same
sets `episode.mammograms` records, from the other side:

```js
{
  id, appointmentId, openedDate,
  reads: [{ readerId, readerType, readType, readNumber, timestamp, opinion, ... }],
  arbitration   // { releasedAt, releasedBy } once released into arbitration
}
```

The trigger rule is **new image set → new case**. `updateAppointmentStatus`
opens one the moment an appointment reaches a screened status, alongside the
mammogram entry, and removes it again if that is undone. Most episodes have one
case; a technical recall produces a second set of images and therefore a second
case, and the episode's reading state comes from the **latest** one.

Reads are an ordered array, and each records its own `readType` (`first`,
`second`, `arbitration`). The type is settled when the read is written, from
where the case had got to at the time — which is not recoverable later, because
reads can be withdrawn (raising an issue after giving an opinion does exactly that).

Two functions answer the two different questions, and the split matters:

| | |
|---|---|
| `getReadingCaseState(case, settings, issuePeriods)` | where the case has got to: `awaiting_first_read`, `awaiting_second_read`, `awaiting_finalisation`, `awaiting_arbitration`, `in_arbitration`, `concluded` |
| `getReadingCaseOutcome(case, settings, issuePeriods)` | what it found — `normal` / `technical_recall` / `recall_for_assessment`, or **null** while reading is still under way |

Two reads are not a result by themselves — the result becomes real once the
reads are finalised, explicitly (`read.finalisedAt` / `finalisedBy`) or
automatically when the finalisation delay passes
(`settings.reading.finalisationDelay`, minutes as a string, `'0'` immediate,
`'never'` manual only, the default — see `isReadFinalised`). Until then the case sits in
`awaiting_finalisation`. Whether it is heading for arbitration is a **fact
about the case, not a separate state**: `getReadingCaseStatus(case, settings,
issuePeriods)` returns `{ state, finalised, willArbitrate, provisionalOutcome }`, so
"awaiting finalisation, then arbitration" is one state with a destination.

`awaiting_arbitration` and `in_arbitration` are deliberately different:
finalised discordant reads put a case in the arbitration backlog, but
`in_arbitration` is reserved for a future claim/lock while someone actively
arbitrates it — nothing sets it yet. The state exists so the vocabulary is
whole rather than growing a value later across every call site. Arbitration
release works the same way already: the act is recorded
(`arbitration: { releasedAt, releasedBy }`) and `isCaseInArbitration` reads the
state back from its presence.

Two things hold a case up from outside it. Outstanding priors live on the appointment (`appointment.previousMammograms`), and open issues live in their own collection and are asked of the episode (see [Issues](#issues)), so `canUserReadAppointment` combines all three. An open issue and outstanding priors are **states, not outcomes**: both hold a case up, and a case held up still owes an outcome once it is released.

**Where the code lives.** `reading-cases.js` holds the case logic and is
deliberately pure — everything there takes a case. `episodes.js` owns getting
cases out of session data (`getReadingCase`) and writing them back
(`updateReadingCase`), because both go through the episode. `reading.js` is the
appointment- and session-shaped layer above: sessions, backlogs, progress. That
is why most of its helpers take `data` — resolving a case is what needs it.
Resolution happens once, at the edges: the reading workflow middleware sets
`res.locals.readingCase`, and list-building attaches `readingCase` to each row.

### Historic episodes

Participants who have a real episode also get their past rounds as **historic**
episodes (`isHistoric: true`): summary-level records with dates and an outcome,
but no appointments, no reads and no assessment detail.

They are seeded **outcome-first**: the round's outcome is picked, and the detail
beneath it is chosen to be consistent with that rather than the other way round.
A past round carries one **summary reading case** - who read it, when, and what
they concluded - with `appointmentId: null`, since there is no appointment
record behind it for the case to hang off (the same reason its mammogram entry
has no `appointmentId`).

The reads have to agree with the outcome: a round that ended in
`refer_for_treatment` was recalled for assessment, and a clear round was usually
read as normal - though a minority were recalled and then found clear at
assessment, which is what actually happens in screening. `checkEpisodes`
enforces the first of those.

A few percent of past rounds went to **arbitration**: the two readers disagreed
and a third read settled it, carrying the round's conclusion. Those are seeded
so arbitration work has past examples to look at rather than only cases made by
hand.

A screened past round also carries `episode.summaryAppointments[]` - stand-ins
for the appointment records we don't model:

```js
{ id, status, type, startTime, medicalInformation }
```

A list, like the episode's other per-appointment records, so a past round is
shaped the same as a live one and the episode page can show an appointments
table either way. Only one is generated today; a past technical recall would
have had two.

They live on the episode rather than in `data.appointments` deliberately, so
they can't drift into a clinic list, a reading queue or a route expecting a real
appointment - there is nothing to open. Their recorded dates are stamped back to
the round's screening date; the medical information generators date everything
"now", which is right for a live appointment and wrong for a past one.

**Seed profiles reach history too.** `episodes.historicOutcomeWeights` shapes how
past rounds turned out, so a profile's claim about the current round isn't
contradicted by the participant's past - "all normals" shows no past referrals,
"high abnormalities" shows more. Medical information for past rounds uses the
profile's `medicalInformation` probabilities, the same as a live appointment.

How many a participant gets follows from their **age** and their screening
interval, since screening starts at the risk level's lower age bound: a routine
participant aged 51 has none, at 54 has one, at 69 has six.
`generation.maxHistoricEpisodesPerParticipant` in
[app/config.js](../app/config.js) only caps it. The outcome mix can be
overridden per seed profile via `episodes.historicOutcomeWeights`.

**Only the current period is generated in full.** The generator used to also
produce a whole clinic snapshot from three years ago - real clinics, real
appointments - purely so participants had a screening history to show. Historic
episodes do that job for a fraction of the data, so that snapshot is gone. Full
fidelity for the round being worked on; a summary for everything before it.

This is why `getLastMammogram` and `getNextAppointment`
([episodes.js](../app/lib/utils/episodes.js)) read across episodes rather than
scanning old appointments - a past round may have no appointment record at all.

## Issues

An **issue** records that something is wrong with a participant's record or images. Issues are a top-level collection, `data.issues`, rather than a field on another record, because one issue can name any mix of participant, episode, appointment and reading case. [issues.md](issues.md) covers the model and where issues appear; this section is how the collection behaves as data.

- **Shared like the others.** `issues` is in `STORE_COLLECTIONS` in [app/routes.js](../app/routes.js), loaded into the store with an `issuesById` index, and changes go to `data._changes.issues`.
- **Records created in a session.** Most collections only ever change records the store already has. Issues are also created, and a new issue exists only in `_changes.issues`, so the attach middleware appends any change whose id the store does not know after the overlaid shared records. `createIssue`, `updateIssue` and `resolveIssue` ([app/lib/utils/issues.js](../app/lib/utils/issues.js)) write there and update `data.issues` for the rest of the request.
- **Stamped with their generation.** `issues.json` carries the `generatedAt` of the run that wrote it, and the store loads it only when that matches `generation-info.json`. Issues link to records by id, so issues from an older generation would point at records that no longer exist; a mismatch loads as no issues rather than broken links.
- **Nothing is deleted.** An issue is open until it has a `resolved` object. A mistaken one is resolved as `raised_in_error`.
- **Lookups are plain filters.** Issues are few, so `getIssuesFor(data, record)` filters the array on each issue's `links` rather than keeping another index.

The seed generator ([issue-generator.js](../app/lib/generators/issue-generator.js)) seeds a handful of open and resolved issues after episodes, and `checkIssues` warns if any link does not resolve.

## Escape hatch

If the development freeze ever blocks you mid-task, set
`freezeSharedData: false` in [app/config.js](../app/config.js) - the app
works identically, you just lose the mutation protection.
