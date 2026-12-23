# THE LAB.

A single integrated project: React frontend, Go HTTP backend and SQLite database. It retains the original landing layout, logo, photo, typography and components. Only the background design changed: a spark-free, subtle wireframe texture with a 96-second drift.

## First-time development setup

Install the Go compiler and Node.js with npm, and confirm that these tools are on your PATH:

```sh
go version
node --version
npm --version
```

From the project root (for example, `~/Desktop/lab` on your Mac):

```sh
bash scripts/setup.sh
bash scripts/dev.sh
```

Open **http://127.0.0.1:5173** to develop the React app. Go runs on port 8080 and Vite proxies API calls to it, so no CORS setup is needed. React changes hot-reload automatically; restart the script after changing Go code. Ctrl+C stops both processes. SQLite creates its local database automatically.

## Run the entire application

Prerequisites: Go 1.27.5 or compatible newer Go toolchain, Node.js 24 LTS and npm. SQLite is included through the pure-Go `modernc.org/sqlite` package, so no separate database server or SQLite CLI is required.

On macOS or Linux, from the project root:

```sh
bash scripts/run.sh
```

Open **http://127.0.0.1:8080**. The script installs frontend dependencies if needed, builds React, compiles Go, and serves the API and frontend together. The first start creates `backend/data/lab.db`. Stop the server with Ctrl+C.

## Development with hot reload

Open two terminals at the project root.

```sh
# Terminal 1
cd backend
go run -buildvcs=false ./cmd/lab
```

```sh
# Terminal 2
cd frontend
npm ci
npm run dev
```

Open the Vite URL (typically http://127.0.0.1:5173). Vite forwards `/api` requests to Go on port 8080. The same-origin production server does not need permissive CORS rules.

## Project structure

```text
frontend/
  src/
    main.jsx              React landing page
    useSiteSettings.js    Read configuration from the Go API
    background.css        Slow, accessible background animation
    styles.css            Existing responsive component styles
    tokens.css            Design tokens and fonts
  public/images/          Original photo and spark-free texture
backend/
  cmd/lab/main.go          HTTP application entry point
  internal/database/      SQLite setup, migrations and settings query
  internal/server/        API routes and static React serving
  data/lab.db              Created at startup (not committed)
scripts/
  setup.sh                Install Go modules and npm dependencies
  dev.sh                  Start React and Go development servers
  run.sh                  Build and start the full project
  check.sh                Run checks and frontend build
design/                   Visual reference and historical handoff notes
```

## API and database

| Endpoint | Function |
|---|---|
| GET /api/health | Confirms SQLite is reachable |
| GET /api/site-config | Reads the settings row directly from SQLite |

The initial configuration response is:
```json
{"backgroundCycleSeconds":96,"backgroundMotionEnabled":true}
```

SQLite migrations automatically create `schema_migrations` and the single-row `site_settings` table. A restart does not overwrite saved settings. Public settings are read-only. The authenticated Users tab manages the separate students table. Update settings through an authorized local SQLite tool if desired. The allowed animation range is 30–300 seconds. The frontend uses the approved 96-second fallback when the API cannot be reached; the user's reduced-motion preference always disables animation.

Local environment variables: `LAB_ADDR` (default 127.0.0.1:8080), `LAB_DB_PATH` (script defaults to backend/data/lab.db), and `LAB_STATIC_DIR` (set to built React files by the run script).

## Verify

```sh
bash scripts/check.sh
```

The tests check SQLite initialization, migration from the earlier database schema, settings persistence, validation, API routes and static file serving.

## Scope

This is the functional project foundation, not a production student-monitoring system. Reboot01 sign-in and the student profile are available. Progress tracking is still planned. Confirm privacy requirements and permission to publish the supplied photo before deploying.

## Reboot01 access

Run `bash scripts/dev.sh` for Vite and Go, or `bash scripts/run.sh` for the combined build. Student sign-in works without the optional avatar credentials below. Static HTML previews cannot sign in. Serve the app over HTTPS outside loopback and forward /api to Go on the same origin. Allow outbound HTTPS to learn.reboot01.com. Do not enable request body or header logging on the proxy.

The landing page and design preview remain public. Student access opens `/#login`. The protected `/#app` route restores the session before showing the profile. Go forwards the trimmed identifier and unchanged password to Reboot01 sign-in using Basic authentication. Only Reboot01 decides whether the credentials are valid. The app does not store student passwords. After authentication, Go checks the Reboot01 Hasura default and allowed roles for `admin`. Admins can sign in immediately. Everyone else needs a matching Reboot01 ID in the SQLite `students` table before Go creates a session.

The student list starts empty. Admins open `/#users`, search by partial username or email (two characters minimum), choose matches and confirm up to 25 students at once. Go rechecks every selected ID and username with the signed-in admin’s permissions and saves the matched ID, username, adding admin ID and timestamp. Both list and add requests require an admin session. The email is used only for the lookup. Keep the SQLite database on persistent storage.

Go retains the returned JWT in process memory and sets an opaque HttpOnly, SameSite=Strict cookie scoped to /api. Secure is enabled except on plain HTTP loopback. Refreshes retain the session until logout, token expiry or a Go restart. Run one backend instance with this in-memory store. Logout clears the local session only.

The server uses the Hasura user ID or a numeric fallback claim to query only the matching Reboot01 profile. Restricted fields and unavailable profile data do not block login. The JWT is never accepted from a browser as proof of identity. The session response includes the profile, admin flag, expiry and next sync time.

The profile loads identity, project details and avatar separately from the same Go session. The server derives the username from the authenticated ID lookup and forwards only the requested display fields. The avatar endpoint streams a validated image type with no browser-visible storage URL. The cohort label uses sorted distinct module event IDs. When only the user's own events are visible, the global rank is ambiguous and the label stays unavailable. If upstream permissions silently hide some other cohorts, the supplied queries cannot independently verify completeness.

Profile data and the avatar are cached in Go memory per authenticated session for six hours. Reloading or switching tabs reuses the current sync window. The open app checks at the deadline or when it resumes. If closed, it syncs on the next visit. Refresh starts a new window immediately. Logout, JWT expiry and server restarts end the session and its cache. Partial results and temporary errors are retried on subsequent loads.

### Reboot01 profile photos

Copy `backend/.env.example` to `backend/.env` if the latter does not exist. Keep `SCHOOL_URL=https://learn.reboot01.com`. Set either `TOKEN` to an authorized bootstrap token or leave it empty and set both `SCHOOL_EMAIL` and `SCHOOL_PASSWORD` for an authorized integration account. TOKEN takes priority. Keep these values out of Vite and source control. Restart `bash scripts/dev.sh` after changes and sign in again.

Go resolves `GET /api/avatar/current` from the session. Students can view a fellow member’s avatar, identity card and read-only profile through Labs → Members. Before each peer request Go checks that the two Reboot01 IDs currently share a lab, then uses the server-side school integration. Admin directory avatar lookups still require the admin’s own access to the metadata and image. The integration JWT stays in memory for up to 20 minutes or until expiry. Disable upstream URL logging because Reboot01 uses query parameters for token exchange and storage. Missing configuration returns 503 for the current photo and the profile shows initials.
