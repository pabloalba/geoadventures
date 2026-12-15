# GeoAdventures — Technical Assessment

## 1. Product summary

GeoAdventures is a PWA for creating and playing **adventures**. An adventure is a set of
geo-positioned **points**. Each point has a **test**: a multiple-choice or free-text question.
The player walks to a point and, once within its radius, can answer its question.

### Requirements

| Topic        | Decision                                                            |
|--------------|---------------------------------------------------------------------|
| Platform     | **Mobile first.** It must work flawlessly on phones (iOS Safari, Android Chrome, installed PWA). Desktop is secondary. |
| Connectivity | Online only. No offline play.                                       |
| Cheating     | Not a concern. Location and answers are not hardened.               |
| Test types   | Multiple choice and free text.                                      |
| Authors      | Any registered user can create adventures.                          |
| Auth         | Google login only. Login is required to both create and play.       |
| Map          | The player sees all the points of the adventure on the map.         |
| Order        | Each adventure decides whether its points must be played in order.  |
| Wrong answer | The player can retry until the answer is correct.                   |
| Replay       | The player can delete their progress on an adventure and start again. |

## 2. Stack

| Layer         | Choice                                   | Why                                                              |
|---------------|------------------------------------------|------------------------------------------------------------------|
| Backend       | Django (current LTS)                     | Sessions, CSRF, forms, ORM, migrations and admin built in.       |
| Database      | SQLite                                   | Zero ops. Plenty for the expected load. Haversine is enough, no PostGIS. |
| Auth          | `django-allauth`, Google provider only   | Maintained, security-sensitive code not owned by us. Other providers can be added later via settings. |
| Interactivity | HTMX                                     | Server-rendered HTML fragments, no build step.                   |
| Map           | Leaflet + OpenStreetMap tiles            | Small, mature, dependency-free.                                  |
| Static files  | `whitenoise`                             | Serves static files from Django, no separate web server config.  |
| App server    | `gunicorn`                               | Standard.                                                        |
| Python deps   | `uv`, project-local virtualenv           | Fast, lockfile, nothing global.                                  |
| PWA           | Hand-written manifest + minimal service worker | Only needed to make the app installable.                   |

**No npm, no bundler, no JS framework.** HTMX and Leaflet are copied into `static/vendor/`
and pinned by file. Custom JS is limited to the geolocation logic in play mode.

## 3. Architecture

Classic server-rendered Django app. HTMX swaps fragments for partial updates; the server is
the single source of truth for the game state.

```
geoadventures/        project: settings, root urls, wsgi
adventures/           app: models, views, forms, templates, admin
templates/            base.html, allauth overrides
static/
  vendor/             htmx, leaflet
  js/editor.js        map interaction while editing points
  js/play.js          geolocation + proximity
  sw.js
  manifest.webmanifest
docs/
```

### 3.1 Authoring flow

1. User creates an adventure (title, description, ordered yes/no).
2. Adds points by clicking the map (Leaflet sends lat/lng into an HTMX form).
3. For each point: clue, question, type, choices or accepted answers, radius.
4. Reorders points (relevant if the adventure is ordered).
5. Publishes it. Unpublished adventures are visible only to their owner.

### 3.2 Play flow

1. Player opens an adventure → a `Playthrough` is created (or resumed).
2. The map shows all points with their state: *completed*, *available*, *locked*
   (locked only exists in ordered adventures: every point after the next one).
3. `play.js` runs `navigator.geolocation.watchPosition`, draws the player's position, and
   computes the distance to the available points.
4. When the player is inside an available point's radius, the point becomes answerable;
   `play.js` loads its question via `htmx.ajax`.
5. The answer is posted through an HTMX form. The server validates it and stores the attempt.
   - Wrong → feedback, the player retries.
   - Right → the point is marked completed and the map states refresh.
6. When all points are completed, the playthrough is finished.
7. At any time, the player can reset their progress: the `Playthrough` (and its attempts) is
   deleted, and opening the adventure again starts a new one.

The proximity check is client-side only (cheating is not a concern).

### 3.3 Answer validation

- **Multiple choice:** the selected choice has `is_correct = True`. One correct choice per
  question.
- **Free text:** normalise both sides (lowercase, strip accents, collapse whitespace, trim),
  then compare against each accepted answer (one per line).

## 4. Data model

```
User                      custom (accounts.User, AbstractUser), populated by allauth
  name          text       display name
  language      "en" | "es" | blank (blank: use the browser's language)

Adventure
  created_by    → User
  name, description
  image         file in MEDIA_ROOT, optional; its thumbnail is <name>_th.jpg beside it
  visibility    "public" | "private" (private: only invited people)
  estimated_time "0-30" | "31-60" | "61-120" | "120+" (minutes), default "31-60"
  tags          JSON list of slugs (fixed list in adventures/models.py)
  is_sequential bool       points must be reached in order
  unlock_distance_m int    10 | 50 | 100 | 1000 | 0 (any distance), default 50
  created_at, updated_at

Invitation                 private adventures only
  adventure     → Adventure
  email         lowercase; matched against the user's email at sign in
  unique (adventure, email)

Waypoint
  adventure     → Adventure
  order         int        (not unique: reordering rewrites them all)
  name
  lat, lng      float
  description
  image         optional, same rules as the adventure's
  quest_type    "free" | "choice" | "complete"
  quest_text    text       the question (free, choice; required) or the task (complete)
  quest_image   optional
  accepted_answers text    one per line, quest_type=free only

Option                     multiple choice only
  waypoint      → Waypoint
  order         int
  text          optional, but an option needs a text or an image
  image         optional
  is_correct    bool       exactly one per waypoint

Playthrough
  user          → User
  adventure     → Adventure
  started_at, finished_at (nullable)
  unique (user, adventure)

Attempt
  playthrough   → Playthrough
  waypoint      → Waypoint
  given         text
  is_correct    bool
  created_at
```

The completed points of a playthrough are those with a correct `Attempt`; no separate
progress field is needed. Every attempt is kept, so retries are recorded. Resetting progress
deletes the playthrough and cascades to its attempts, so no history of previous runs is kept.

## 5. Risks and things to watch

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Testing play mode means walking.** | Slow development loop. | In `DEBUG`, a "simulate location" mode: clicking the map sets the player position instead of GPS. Build it together with `play.js`. |
| **HTTPS required.** Geolocation and Google OAuth both need it. | Doesn't work on a plain HTTP deployment or on a phone hitting the dev server by LAN IP. | `localhost` works for desktop dev. For phone testing use a tunnel or deploy to an HTTPS staging host early. |
| **Google login inside an installed iOS PWA.** Historically, the cookie storage of home-screen apps was separate from Safari's, and OAuth redirects could get lost. | Login broken for iOS users who installed the app. | Test on a real iPhone as soon as auth is in place. |
| **GPS accuracy** in cities is often 10–30 m. | Players can't trigger points with tight radii. | Per-point radius, default 30 m. Show the reported accuracy in play mode. |
| **iOS: no background geolocation.** | The screen must stay on while playing. | Acceptable for this kind of game; mention it in the UI. |
| **OSM tile usage policy.** | Heavy usage could get blocked. | Fine for low traffic with a correct attribution. Switch to a commercial tile provider if it grows. |
| **Google excludes users without a Google account.** | Smaller audience. | Accepted. allauth lets us add another provider later without rewriting anything. |

## 6. Out of scope (for now)

- Offline play.
- Anti-cheat (location spoofing, answer inspection).
- Photo or other media answers.
- Scoring, rankings, timing.
- History of previous runs of the same adventure.

## 7. Suggested build steps

Each step should end with something runnable.

1. **Skeleton:** Django project with `uv`, settings, base template, vendored HTMX/Leaflet,
   whitenoise.
2. **Auth:** allauth with Google, login required everywhere.
3. **Models + admin:** the data model above, managed through the Django admin.
4. **Authoring UI:** create/edit adventures, add points on the map, questions and choices.
5. **Play mode:** map with point states, `play.js` with geolocation and simulated location,
   answering, retrying and resetting progress.
6. **Adventure list:** published adventures, my adventures, my playthroughs.
7. **PWA:** manifest, icons, service worker, install check on Android and iOS.
8. **Deployment:** HTTPS host, gunicorn, production settings, Google OAuth redirect URIs.
