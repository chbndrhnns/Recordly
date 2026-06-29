# Recordly API Mode

API mode starts a local HTTP server from the Electron main process so scripts can drive Recordly recording, export, projects, zooms, and captions.

The API is local-first. It binds to `127.0.0.1` by default and should be treated as a developer/automation surface.

## Run From Source

Use environment variables when running the Vite/Electron development build:

```bash
RECORDLY_API=1 \
RECORDLY_API_TOKEN=dev-token \
RECORDLY_API_PORT=49321 \
npm run dev
```

PowerShell:

```powershell
$env:RECORDLY_API = "1"
$env:RECORDLY_API_TOKEN = "dev-token"
$env:RECORDLY_API_PORT = "49321"
npm run dev
```

Configuration:

| Variable | Default | Description |
| --- | --- | --- |
| `RECORDLY_API` | unset | Set to `1` to enable API mode. |
| `RECORDLY_API_TOKEN` | generated | Bearer token required by API clients. Set this explicitly for automation. |
| `RECORDLY_API_HOST` | `127.0.0.1` | Bind host. Keep loopback unless you have a specific local-network need. |
| `RECORDLY_API_PORT` | `0` | Port to listen on. `0` asks the OS for a free port. |

When the server starts, Recordly logs:

```text
[api] Recordly API listening on http://127.0.0.1:49321
```

If `RECORDLY_API_TOKEN` is not set, Recordly logs the generated token once at startup. For repeatable clients, set your own token.

## Run a Built App

Built Electron binaries can also enable API mode with `--api` plus the same environment variables:

```bash
RECORDLY_API_TOKEN=dev-token RECORDLY_API_PORT=49321 ./path/to/Recordly --api
```

On macOS, launch the executable inside the `.app` bundle so the environment variables are inherited:

```bash
RECORDLY_API_TOKEN=dev-token \
RECORDLY_API_PORT=49321 \
./dist/mac*/Recordly.app/Contents/MacOS/Recordly --api
```

## Authentication

Every route is protected when a token is configured. Send it as a bearer token:

```bash
curl \
  -H "Authorization: Bearer dev-token" \
  http://127.0.0.1:49321/v1/status
```

## Client Discovery

Clients should discover the API structure from the OpenAPI document:

```bash
curl \
  -H "Authorization: Bearer dev-token" \
  http://127.0.0.1:49321/v1/openapi.json
```

The document includes paths, operation IDs, request body schemas, authentication metadata, and common schema components. Clients can feed it into OpenAPI tooling or use it as the source of truth for route discovery.

Profile payloads also have a dedicated JSON Schema endpoint:

```bash
curl \
  -H "Authorization: Bearer dev-token" \
  http://127.0.0.1:49321/v1/profiles/schema
```

## Basic Flow

Check status:

```bash
curl -H "Authorization: Bearer dev-token" \
  http://127.0.0.1:49321/v1/status
```

List capture sources:

```bash
curl -H "Authorization: Bearer dev-token" \
  http://127.0.0.1:49321/v1/sources
```

Start a recording:

```bash
curl -X POST \
  -H "Authorization: Bearer dev-token" \
  -H "Content-Type: application/json" \
  http://127.0.0.1:49321/v1/recordings/start \
  -d '{
    "source": { "name": "Screen 1" },
    "recording": {
      "microphoneEnabled": true,
      "systemAudioEnabled": false,
      "countdownDelay": 0
    }
  }'
```

Start/stop/export/caption-generation requests return a job:

```json
{
  "job": {
    "id": "api-1",
    "kind": "recording.start",
    "status": "queued"
  }
}
```

Poll it with:

```bash
curl -H "Authorization: Bearer dev-token" \
  http://127.0.0.1:49321/v1/jobs/api-1
```

Stop a recording:

```bash
curl -X POST \
  -H "Authorization: Bearer dev-token" \
  http://127.0.0.1:49321/v1/recordings/stop
```

Export a recording:

```bash
curl -X POST \
  -H "Authorization: Bearer dev-token" \
  -H "Content-Type: application/json" \
  http://127.0.0.1:49321/v1/exports \
  -d '{
    "inputPath": "/absolute/path/to/recording.mp4",
    "outputPath": "/absolute/path/to/export.mp4",
    "encodingMode": "balanced",
    "quality": "good",
    "fps": 60
  }'
```

## Current Route Groups

- `GET /v1/openapi.json` for machine-readable API discovery.
- `GET /v1/status` and `GET /v1/sources` for app status and source selection.
- `PUT /v1/config` for reusable source/recording/export configuration.
- `POST /v1/recordings/start` and `POST /v1/recordings/stop` for capture control.
- `POST /v1/exports` for export jobs.
- `/v1/projects/*` for project list/current/save/load.
- `/v1/profiles/*` for in-memory API config profiles.
- `/v1/editor/zooms*` and `/v1/editor/zoom-settings` for editor zoom control.
- `/v1/editor/captions*` and `/v1/editor/caption-settings` for captions.
- `POST /v1/captions/generate` for local caption generation.
- `GET /v1/jobs/{id}` for async job status.
