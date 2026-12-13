# BrandAI – AI Brand Analyzer & Social Media Generator

BrandAI extracts a brand profile from a public business website, saves it to MongoDB, and uses that profile as context for social copy and generated campaign images. The frontend is plain HTML, CSS, JavaScript, Bootstrap 5, and Bootstrap Icons; the API is Node.js, Express, and Mongoose.

## What works

- **Website analysis:** fetches public HTTP(S) websites with redirect, DNS/IP, size, and timeout safeguards. Extracts available page metadata, JSON-LD and microdata products/services, clearly listed offerings from the page title/description, logo, CSS colors, and typography. Results depend on what each public site exposes; blocked or client-rendered content may not be available.
- **AI enrichment:** when `OPENAI_API_KEY` is configured, enriches incomplete profiles with brand description, audience, visual theme, product/service, and competitor suggestions. If AI enrichment is unavailable or fails, the website-derived profile is still saved with an explicit warning; it does not invent AI results.
- **Dashboard:** shows live MongoDB counts, seven-day analysis activity, recent saved analyses, and the latest profile.
- **Brand-aware chat and image generation:** creates social copy from the selected saved profile and generates a square image using the brand context. It works without an API key using the local brand-aware copy and image renderer; OpenAI, when configured and available, enhances copy and background generation. The backend composites the exact brand name and, when available, the saved logo onto the generated background.
- **Persistence:** stores brand profiles and generated PNG images in MongoDB. The image preview and download action use the saved image endpoint.
- **Accounts and data isolation:** users can register and sign in; passwords are scrypt-hashed, sessions use HttpOnly/SameSite cookies, and profiles/images are scoped to their owner.

The landing page explains which fields a real analysis can extract and states that no results appear before a website is submitted. Dashboard and analyzer results are populated only from saved API data; no sample business results or metrics are shown.

## Project structure

```text
frontend/
  index.html
  login.html
  dashboard.html
  analyzer.html
  chat.html
  css/style.css
  js/
    main.js
    api.js
    auth.js
    dashboard.js
    analyzer.js
    chat.js
  assets/
backend/
  config/db.js
  controllers/
  middleware/
  models/
    User.js
    Session.js
  routes/
    authRoutes.js
  services/
    authService.js
  test/
  utils/
  .env.example
  package.json
  server.js
render.yaml
README.md
```

## Requirements

- Node.js **20.19 or newer**
- MongoDB Community Server locally, or a reachable MongoDB Atlas cluster
- An OpenAI API key for AI enrichment, chat, and image generation (keep it on the server only)

Website extraction, account sessions, and saved-profile browsing require MongoDB. Chat and image generation also require the provider key. The application returns explicit errors when a required service is unavailable.
Without `OPENAI_API_KEY`, website-derived details such as colors, typography, structured products, and page descriptions can still be saved, but AI audience/competitor insights and generated images are unavailable. Reanalyze a profile after adding the key to enrich it.

## Run locally

From the project root in PowerShell:

```powershell
npm --prefix backend ci
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
```

Edit `backend\.env`, then start the API and frontend:

```powershell
npm run dev
```

The Express server serves the frontend and API on `http://localhost:3000`. Open `http://localhost:3000/` and create an account to access the workspace.

To use a separate frontend development server, open another terminal:

```powershell
Set-Location frontend
python -m http.server 8080
```

Then open `http://localhost:8080/`. The API client uses `http://localhost:3000/api` for the common local ports 8080 and 5500; those origins are allowed by the default CORS configuration. Do not open the HTML files using `file://`.

Root scripts:

```powershell
npm run dev
npm start
npm test
```

## Environment configuration

`backend/.env.example` is a safe template. Configure `backend/.env` locally; that file is excluded from Git.

```env
PORT=3000
FRONTEND_ORIGINS=http://localhost:8080,http://127.0.0.1:8080,http://localhost:5500,http://127.0.0.1:5500
MONGODB_URI=mongodb://localhost:27017/brandai
OPENAI_API_KEY=
OPENAI_TEXT_MODEL=gpt-4.1-mini
OPENAI_IMAGE_MODEL=gpt-image-2
TRUST_PROXY=0
```

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port; defaults to `3000`. |
| `FRONTEND_ORIGINS` | Comma-separated CORS allowlist for a separately hosted frontend. |
| `MONGODB_URI` | MongoDB connection URI. |
| `OPENAI_API_KEY` | Server-side provider credential. Never put this in frontend code or commit it. |
| `OPENAI_TEXT_MODEL` | Optional text model override; defaults to `gpt-4.1-mini`. |
| `OPENAI_IMAGE_MODEL` | Optional image model override; defaults to `gpt-image-2`. |
| `TRUST_PROXY` | Set to `1` only when deployed behind a trusted reverse proxy so client-IP rate limits work correctly. |

### MongoDB

For a local database, start MongoDB Community Server and use:

```env
MONGODB_URI=mongodb://localhost:27017/brandai
```

MongoDB creates the database and collections when the first profile or image is saved. For Atlas, create a database user, allow network access only from the hosting service where possible, and use the Atlas connection URI as `MONGODB_URI`.

## API

All responses use JSON except stored logo/image bytes. Error responses include an `error` object with a stable code and message.
Except for health and account creation/sign-in, API routes require a valid session cookie. Registration accepts `{"name":"Your Name","email":"you@example.com","password":"at-least-6-characters"}`; passwords must be 6–128 characters.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | API status, database connection state, and timestamp. |
| `POST` | `/api/auth/register` | Creates an account and starts a session. |
| `POST` | `/api/auth/login` | Verifies credentials and starts a session. |
| `GET` | `/api/auth/me` | Returns the signed-in account. |
| `POST` | `/api/auth/logout` | Revokes the current server-side session. |
| `POST` | `/api/analyzer/analyze` | Fetches and analyzes a public website; persists and returns the profile (`201`). Body: `{"websiteUrl":"https://example.com","brandName":"Optional","industry":"Optional"}`. |
| `GET` | `/api/analyzer?limit=50` | Lists saved profiles, newest first; `limit` is 1–50. |
| `GET` | `/api/analyzer/stats` | Returns live profile/product/AI-competitor counts and daily activity for the last seven UTC days. |
| `GET` | `/api/analyzer/:id` | Retrieves a saved profile by MongoDB ID. |
| `DELETE` | `/api/analyzer/:id` | Deletes a saved profile belonging to the signed-in account. |
| `GET` | `/api/analyzer/:id/logo` | Returns the profile's stored logo image when available. |
| `POST` | `/api/chat/message` | Generates brand-aware social copy and an image. Body: `{"brandId":"<MongoDB ID>","message":"Generate a recap post"}`. |
| `POST` | `/api/images/generate` | Generates another image for a brand. Body: `{"brandId":"<MongoDB ID>","prompt":"A product launch visual"}`. |
| `GET` | `/api/images/:id` | Retrieves a generated PNG. Add `?download=true` for a download response. |

Analyzer and generation requests are rate limited. Invalid input returns `400`; missing profiles return `404`; unavailable database/provider services return explicit `503`/`502` errors. The older root-level POST analyzer/chat/image paths remain as compatibility aliases.

## Frontend/API communication

`frontend/js/api.js` is the centralized Fetch client and sends the HttpOnly session cookie with requests. It selects same-origin `/api` when Express serves the frontend and uses the local API port for common separate frontend development ports. You can set `window.BRANDAI_API_BASE_URL` before loading `js/api.js` when a different API origin is required. Add that exact frontend origin to `FRONTEND_ORIGINS` on the API server. Production is simplest when the backend serves the frontend from the same origin.

## Deployment

`render.yaml` provides a Render web-service template. It expects `MONGODB_URI` and `OPENAI_API_KEY` to be configured as private service environment variables; it does not contain credentials. For deployment:

1. Push this project to a repository that your hosting account can access.
2. Create a MongoDB Atlas cluster and configure its network allowlist for the hosting provider.
3. Create a Render Blueprint from the repository and set `MONGODB_URI` and `OPENAI_API_KEY` as private service variables. The service serves the frontend and API from one origin; set `FRONTEND_ORIGINS` only if you host the frontend separately.
4. Verify `/api/health`, create an account, then analyze a site and generate an image using your own configured provider key.

No hosting account, Atlas credentials, or provider key is included in this source workspace, so a public live deployment URL or real provider generation cannot be created or verified here. Existing brand/image records created before owner scoping have no account owner and are deliberately inaccessible to new accounts; migrate them explicitly if any must be retained.

## Security notes

- Website fetching is restricted to public HTTP(S) addresses, validates redirects and DNS results, pins requests to validated addresses, and applies request/body limits.
- Provider keys stay in backend environment variables. `.env` files are ignored by Git.
- Request bodies and MongoDB IDs are validated; errors are handled centrally.
- Passwords are stored as salted scrypt hashes; only SHA-256 hashes of random session tokens are stored. Sessions expire after seven days and are removed by MongoDB TTL cleanup.
- Authenticated API writes validate the request origin; CORS allows only configured frontend origins and credentials.
- Per-user ownership filters protect profile, logo, and image reads/writes. Configure `TRUST_PROXY=1` only behind a trusted reverse proxy.
- Email verification and password recovery are not implemented; add them before treating open registration as a fully managed commercial SaaS.

## Validation

Run backend tests with:

```powershell
npm test
```
