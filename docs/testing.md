# Testing

A small smoke suite that catches "the app is broken" regressions — server
errors, dead pages, broken core journeys. It is deliberately shallow and broad,
not a coverage exercise. Run it before opening a PR, and after any refactor
that moves code between modules.

```sh
npm test
```

That runs all four layers in order, cheapest first. Each can be run on its
own:

| Command                 | What it does                                         | Takes |
| ----------------------- | ---------------------------------------------------- | ----- |
| `npm run lint`          | ESLint over app, lib, scripts and tests              | ~2s   |
| `npm run test:docs`     | Checks the component and modifier docs are complete  | <1s   |
| `npm run test:routes`   | Requests every GET page and checks for server errors | ~5s   |
| `npm run test:journeys` | Drives the core journeys in a browser                | ~25s  |

### Running the suite from an AI agent

Lint and the route sweep run inside a coding agent's terminal sandbox, such as
the one in VS Code. The journeys do not: on macOS the sandbox stops Chromium
starting, so it crashes with a segmentation fault and every journey fails.
No sandbox setting fixes this, so agents should run `npm run test:journeys`,
or `npm test`, outside the sandbox and ask for approval to do so.

The sandbox also stops a command sending signals to processes started by any
other command, including ones from earlier in the session or from a subagent.
`kill <pid>` fails with "Operation not permitted", and no sandbox setting
changes this. So an agent that starts a server must stop it from the shell
that started it, before it finishes: use the agent's own stop tool for that
shell, not `kill`. A subagent must stop its own servers before it reports
back, because the parent cannot. For a throwaway server, add an exit timer so
it stops itself even if it is forgotten:

```sh
PORT=3020 node --import 'data:text/javascript,setTimeout(()=>process.exit(0),600000).unref()' .
```

This stops it after 10 minutes. If servers are still left running,
`npm run kill` stops them, but it must run outside the sandbox.

## The four layers

**Lint** (`eslint.config.mjs`) exists mainly for `no-undef`. It ignores
`tests/lib/`, which holds inherited Jest specs that cannot run. When code moves
between modules — a routes split, a rename — it is easy to leave a helper
behind in one file while its callers move to another. Node only throws when
that route actually runs, so nothing notices until someone clicks the page.
ESLint sees it statically. Tidiness rules are warnings; only things that are,
or hide, real breakage fail the run.

**Component docs** (`scripts/generate-components-reference.js --check`) fails if a component has no doc comment in its `macro.njk`, a template reads a parameter the comment does not mention, `docs/components.md` is out of date, or `docs/sass-modifiers.md` names a class missing from the Sass. Fix an out of date reference with `npm run docs`.

**Route sweep** (`scripts/route-sweep.js`) boots the app, enumerates every GET
route on the Express router, fills the URL parameters from the seeded data, and
requests each one. It also sweeps the pages served by the wildcard template
routes, which the router alone does not reveal. Any 5xx fails the run; 404s are
printed but tolerated, since some pages only resolve for particular ids.
It also fails if a page title contains a participant's name, and lists pages
whose title is only the service name because they set no `pageHeading` or
`pageName`.

Routes that change state — check-in, complete, regenerate — are skipped by
name, and the skip list is printed on every run so it stays visible.

**Journeys** (`tests/e2e/`) drive real flows in Chromium via Playwright. This is
the only layer that exercises POST handlers, session state and the client-side
JavaScript. The journeys include:

- a screening appointment recording medical history and a symptom, from
  check-in to completion
- a screening appointment straight through with nothing to record
- adding a symptom (in the modal) and a breast feature (on the diagram page)
  from the imaging page, returning each time to the expander open
- a bilateral mastectomy where no images are needed, ending the appointment as
  attended not screened
- breast implants on both sides asking for consent before they are saved
- changing a bilateral mastectomy to one side, which asks the imaging question
  again and drops the old imaging details
- an image reading session: normal opinions, then a recall for assessment with
  an annotation
- changing a recall from its confirmation page, then confirming, which moves on
  rather than returning to the saved read
- a technical recall, through its views-to-retake form and the review step
- raising an issue on a case during reading, then resolving it on the issue page so the case is readable again
- withdrawing an issue raised by mistake, which returns the case to reading
- an issue raised without a description being refused, then its description changed on the issue page, with an edit abandoned after an error not prefilling the next
- a case held by an open issue offering no way to finalise its reads
- a second reader reaching the comparison page and keeping their opinion
- a concordant second read taking a case to its concluded outcome, checked on
  the case view
- finalising a read from the session overview, settling a case that was
  awaiting finalisation
- a lazy session staying lazy across leaving and resuming it
- a lazy session not growing when a skipped case is read out of order, in
  reading and again in arbitration
- a lazy session still finding a case when the only one left was skipped
- moving on from a settled arbitration case, which advances the session rather
  than looping back through finished ones
- a decision submitted twice landing where the first submit did
- the clinic appointment list's tabs, search and filters: what each tab shows,
  filtering by tag and appointment type, removing filters one at a time,
  clearing them while keeping the tab and sort, and checking in a row that
  live search added
- a check-in in one browser appearing live on another browser's checked-in
  list in the same room, and not in a different room or none, then a reset
  clearing it
- other shared data behaviour: live status changes on an appointment page,
  another user taking over a paused appointment, who is signed in elsewhere
  in the room, and the Browsers that join mode

Between them the reading journeys cover all four ways a reader can leave a case
— normal, recall for assessment, technical recall and raising an issue — which is what
makes them useful as a net under changes to how reading data is stored.

**Some pages render inside the shared modal, some break out of it.** With
`modalForms` on, the reading details forms and the review step load into the
modal, so ids there carry a `modal-` prefix and assertions must be scoped to
the modal — the page underneath has its own copy of the opinion buttons, and an
unscoped locator will match those instead. Recall for assessment and the
second-reader comparison deliberately break out to a full page. Which of the
two a step does is worth checking before writing selectors for it.

## Things worth knowing

**Tests derive their ids from the seed data.** The data regenerates daily, so
nothing is hard-coded — `tests/e2e/helpers/seed-data.js` picks a clinic running
today and an appointment on it. If a run fails with "seed data has no
appointment…", regenerate with `npm run generate`.

**Every spec pins the settings it depends on.** Journeys in this prototype
branch on session settings — whether forms open in modals, which annotation
mode image reading uses, and so on — and `app/data/session-data-defaults.local.js`
is gitignored, so defaults differ between machines. Each spec sets the settings
it needs via a query string on its first navigation, the same trick the dev
index page uses. See `tests/e2e/helpers/settings.js`.

**The test server does not watch for changes.** Both the sweep and the journeys
start the app with `PROXY=true`, which skips the kit's nodemon wrapper and
gives a single process that can be started and killed cleanly. It loads its
modules once at boot, so the suite always starts a fresh server rather than
reusing one — otherwise it would test the code as it was when that server
started.

**The test servers cache templates without watching them.** Every server caches
compiled templates (see `app.js`); the dev server also watches `app/views` and
empties the cache on any change, so template edits show without a restart. Both
test servers set `WATCH_TEMPLATES=false`, so they don't watch, like production.
It is safe there because each run starts a fresh server. Only the compiled
templates are cached, never the rendered pages.

**Sessions are isolated.** Per-session changes live in `data._changes`, overlaid
on the shared read-only store, so tests running in parallel do not tread on each
other and no test needs to clean up after itself.

Both test servers start with sharing set to Browsers that join
(`SHARED_DATA_MODE=off`), whatever the shell sets, because shared changes would
let parallel tests tread on each other. No other spec joins, so their sessions
keep their own changes. The shared data journey (`shared-data.spec.js`) joins
browsers itself, or switches the server to By room: sessions outside a room
keep their own changes, so the other specs are unaffected.

Both test servers also blank `PROTOTYPE_PASSWORD`, whatever the shell or `.env`
sets, because the kit asks for the password whenever it is set.

**Debugging a failure.** Playwright keeps a trace for failed tests:

```sh
npx playwright test --ui                       # run interactively
npx playwright show-trace test-results/<dir>/trace.zip
```

## What is not covered

- Unit tests, coverage targets, testing utils in isolation
- Visual regression
- The image-marking annotation modes in image reading (`with-images-simple` and
  friends), which need pixel-accurate clicks on the mammogram views. The reading
  spec pins `without-images`, where the location is typed instead.
- Most of arbitration: the journeys settle an arbitration case with a normal
  outcome, nothing beyond that. Also the second reader adopting the first
  reader's opinion (the comparison journey covers keeping their own)
- CI — the suite runs on demand, not on every push
