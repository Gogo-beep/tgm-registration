# TGM: Guardian registration & consent

Case study, Part A1, option 1. A guardian registers one or more children for the TGM pilot, gives **three separate consents** (participation, photos, data use), and each child is placed in an **age group automatically**. Organizers see who is registered and every child's consent status. Guardians can **withdraw any consent at any time**, and the system acts on it.

All data in this repo is fictional.

## Run it

```bash
npm install && npm start      # http://localhost:3000
npm test                      # 16 tests: consent rules, adding a child, one-time codes
npm run reset                 # wipe local data; demo data is re-seeded on next start
```

Requires Node 22.13+ (uses the built-in `node:sqlite`, so nothing native to compile). The organizer area uses the password `tgm-demo` locally (any username). Set `ORGANIZER_PASSWORD` to change it.

## Demo script (3 minutes)

1. **Register** (`/`). Add two children, one aged 7 and one aged 12. Leave photos unticked for one child. Try a child born in 2009: a short message appears under the date field ("This event is for ages 6–14"). Leave participation unticked: "Needed to take part" appears under it. The server re-checks everything as a backstop.
2. **Guardian page.** After registering you get a private link. Withdraw photo consent, then withdraw participation. The status changes to *Not taking part*. **Remove child** opens a confirmation explaining the data will be erased; after confirming, the card disappears and a one-line note remains. Give and withdraw buttons look identical on purpose, so the interface doesn't nudge parents either way.
3. **Organizer** (`/organizer`, deliberately not linked from the parent pages; separate login and dark header). Counts per age group, a consent badge per child, and the **Do not photograph** list. *Check in* works only for children *Ready to play*. On a phone, tables become stacked cards.
4. **Withdrawal on the event day.** The demo data already includes a child whose photo consent was withdrawn after check-in. It shows under **Needs attention now**. Withdrawing participation after check-in cancels the check-in and raises a "take the child out of play" alert.
5. **Security.** On the parent page, click *Give consent* for Photos: you're asked for a code (shown in the "Demo only" box). Enter a wrong code first to see the countdown. After the right code, further changes for 15 minutes need no code. *Withdraw* never asks for a code. **+ Add a child** at the bottom of the parent page adds a forgotten child. The organizer's **Email outbox** shows every email the system would have sent.
6. **Audit log** (`/organizer/log`) and **roster CSV** (cleared children only, with a photos allowed / NO column for staff).
7. Switch **МК / EN** in the header.

## Security model for guardians

The private link alone is not enough for anything that gives permission or can't be undone.

| Action | Link only | Needs a 6-digit email code |
|---|---|---|
| View the registration | ✓ | |
| **Withdraw** a consent | ✓ (withdrawing must stay as easy as giving) | |
| **Give** a consent | | ✓ |
| **Add** a child | | ✓ |
| **Remove** a child (erase data) | | ✓ |

- Codes are 6 digits, valid for 10 minutes, single-use, locked after 5 wrong tries, and stored **hashed**, never in plain text.
- After one correct code, that browser is trusted for 15 minutes (signed, HttpOnly cookie bound to one guardian), so several changes need only one code.
- **Every change, including withdrawals, sends a notification email**: "Not you? Contact the organizer." The real guardian learns of any misuse within minutes.
- Email is stubbed: messages are written to an outbox table and the server log. On the code page a dashed **"Demo only"** box shows the code. Organizers see the outbox at `/organizer/outbox` with codes and links masked. Set `SHOW_DEMO_CODES=false` to hide the demo box.

## What happens when consent is withdrawn

| Consent | Before the event | During the event (child checked in) |
|---|---|---|
| Participation | Child becomes *Not cleared*; check-in is blocked | Check-in is cancelled, an alert appears, staff call the guardian |
| Photos | Child goes on the "do not photograph" list | Alert: tell the photographer and remove photos taken |
| Data use | Published results show `#004`, not "Mila P." | Same |
| Erase data | Name and date of birth removed, all consents withdrawn, the record of the erasure is kept | Same, plus an alert if the child was checked in |

Full names are never published, whatever the consents.

## Where to add a 4th game or a 2nd/3rd language

Both are data, not code. Nothing else changes.

- **New game:** add `{ "id": "jungle-speed" }` to `games` in `config/app.json` and a `"game_jungle-speed"` label in each `locales/*.json` file.
- **New language (e.g. Albanian):** copy `locales/en.json` to `locales/sq.json`, translate it, and add `"sq"` to `languages` in `config/app.json`. A test fails if any language is missing a key.
- **Age groups, event date and consent versions** also live in `config/app.json`. Changing the consent wording? Bump its `version`: every audit entry records the version the guardian agreed to.

## Design choices

- **Express + Node built-in SQLite (`node:sqlite`), server-rendered HTML.** One dependency (Express), nothing to compile, so it installs the same on Windows, macOS and Linux. One process, one file of data, no frontend build. It works on a phone at the venue with no app install.
- **Business rules live in `src/service.js`, separate from HTTP**, so they can be tested without a browser.
- **Status is derived, never stored.** "Cleared to play" is computed from consents every time, so it can't drift out of sync.
- **The audit log is append-only and enforced by database triggers.** Rows can't be edited or deleted, even by the app itself.
- **Age is taken on the event date**, so a child who turns 9 the day after the event plays with the 6–8 group.
- **No pre-ticked boxes.** Optional consents default to *not given*.

## Deliberately stubbed (demo-grade)

- **Email:** written to an outbox and the log, not sent. Production: a transactional email provider (e.g. Postmark, SES).
- **Email ownership at registration** isn't verified yet. The private link is shown on screen; in production it's only emailed, which proves the address.
- **One event only.** Iteration 2 separates guardian/child (permanent) from registration per event, with participation consent per event and photo/data-use consent re-confirmed when the consent text version changes.
- **Organizer auth:** one shared password over HTTP Basic auth. For the pilot this would be named accounts, so the audit log shows *which* organizer did what.
- **No CSRF tokens or rate limiting.** Needed before real use.
- **No automatic retention job.** The policy (delete data-use-declined records N days after the event) is not yet automated.

## Deploy on Render (Hobby workspace)

The repo includes `render.yaml`: a **Starter** web service with a **1 GB persistent disk** mounted at `/var/data`, where the SQLite file lives. Free instances can't attach a disk, so the data would be wiped on every restart.

1. Push this folder to a GitHub repo.
2. Render → **New → Blueprint** → select the repo. Render reads `render.yaml`.
3. Enter an `ORGANIZER_PASSWORD` when asked → **Apply**.
4. Open the `*.onrender.com` URL. Fictional demo data is seeded on the first start only.

Cost: the Starter instance plus the disk, billed on the Hobby workspace. Delete the service after the review to stop charges.

## Project layout

```
config/app.json      event, age groups, games, consent types + versions
locales/mk.json, en.json
src/service.js       all rules: registration, adding a child, consents, withdrawal effects, check-in, erasure
src/security.js      one-time codes, 15-minute trust cookie, email outbox
src/db.js            schema + append-only audit triggers
src/views.js         HTML
src/seed.js          fictional demo data
server.js            routes
test/                node:test
```
