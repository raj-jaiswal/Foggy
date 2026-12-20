# Foggy

Foggy helps you decide whether you can make a train connection, when to wake up for a deadline and when to spend time outdoors.
Today brings the three watches together with a visibility forecast and links to the data behind each decision.

[Live demo](https://foggy-ebon.vercel.app) · [API health](https://wgs5rx64u7.execute-api.ap-south-1.amazonaws.com/health)

## Screenshots

![Today](docs/screenshots/01-home.png)

*Today: the morning outlook, the fog window count and the 48-hour horizon.*

![Connection verdict](docs/screenshots/02-connection.png)

*A live RailRadar verdict: the Dibrugarh Rajdhani running hours late, and the margin it still has at DDU.*

![Share page](docs/screenshots/03-share.png)

*The share card a saved verdict produces, valid for seven days.*

![Live connection verdict](docs/screenshots/04-live-connection.png)
*The live verdict screen replaying recorded RailRadar reports for trains 12301 and 12313 at DDU.*

## Live and demo modes

The deployed site opens the connection flow in demo mode using recorded data. Add `?mode=live` to the connection setup page to check a real train, or `?mode=fixtures` to return to the demo. The browser remembers your choice.

The free tier allows 450 RailRadar calls a month, and `/sources` shows how many are left. Saved connections first come due six hours before the cutoff, then hourly. Checks stop once the cutoff is more than two hours past. Without a usable cutoff, checks stop twelve hours after the watch is saved.

## Features

The fog outlook shows only future windows across 48 hours, starting with the current IST hour.
Departure defaults to the next 09:00 IST and refuses past deadlines.
The wake card's `.ics` file carries an alarm at wake time. Foggy itself sends no push notifications.

| Watch | Question | What you get |
| --- | --- | --- |
| Connection | Can I make the next train? | Minutes spare or short after walking and boarding, the latest usable arrival and a transfer verdict. |
| Departure wake card | When should I wake up to arrive on time? | Wake-by and leave-by times with the travel, arrival buffer, parking or walking, and prep time shown. |
| Air window | When is forecast PM2.5 lower? | Up to three windows ranked by average forecast PM2.5 over the next 12 hours. The default duration is 90 minutes. |

## How this maps to the brief

The hackathon set a theme rather than a fixed problem statement, and two of its six suggested builds are what this project is.

**Fog Mode.** The brief: "You're taking two trains home and your first train is running late. Enter both legs of the trip and get a heads-up if your connection is at risk, with the next service you could take."

- **Both legs.** The connection screen takes the incoming train, the onward train, the interchange and the date.
- **The heads-up.** A safe, tight or blocked verdict shows the minutes to spare alongside live delays, the platform, the walk and the boarding buffer.
- **The next service.** The alternatives view lists what else you could take.
- **When to alert.** Train updates can be patchy. Foggy checks due connections on the schedule above and only alerts when the verdict changes.

**Clear Air Window.** The brief: "Compare nearby air-quality readings and show when each station last reported."
The air page lists stations with the provider, the reporting body, the time measured and the distance. Readings older than 24 hours are grouped under a collapsed **Stale readings** section.

**The theme.** "Make a cold morning easier, help someone get home through the fog."
The 48-hour fog curve and the morning outlook cover the first half, and the departure planner turns a fog window into a leave-by time and a wake-up time.

## Live data, recordings and demos

**A forecast is never labelled a reading, and a recorded response is never shown as live.**

| Feature | Live source | Fixture or example |
| --- | --- | --- |
| Fog curve | Open-Meteo visibility and wind forecast | Recorded Patna forecast in `patna.json` or the explicitly synthetic fog demo. |
| Air window | Open-Meteo Air Quality PM2.5 forecast | `patna-air.json` uses model values with reconstructed timestamps and is labelled synthetic. |
| Connection | RailRadar for the two trains submitted for evaluation | Synthetic DDU transfer and safe, tight and blocked cases. |
| Station readings | CPCB via [data.gov.in](https://data.gov.in), filtered by city, with nearby OpenAQ PM2.5 readings as a fallback | Six synthetic stations. The recorded `cpcb.json` feeds adapter tests. |
| Departure | Manual, Mappls or OSRM travel time with an Open-Meteo visibility forecast for saved wake cards. Mappls resolves once at save, OSRM re-queries on each check. | The wake card uses synthetic fog. The recorded OSRM route in `osrm/route.json` feeds tests. |

Live CPCB details show the reported minimum, average and maximum. OpenAQ shows a single PM2.5 reading with its time, provider and owner.
Foggy leaves AQI and the dominant pollutant unset when the feed does not establish units and averaging periods.

## Web routes

These paths come from `web/src/app`. The three verdict paths are generated by `watch/[id]/page.tsx`.

| Path | What to open it for |
| --- | --- |
| `/` | Today, with the forecast and watch previews. |
| `/air/` | Browse stations for a city. |
| `/air/station/` | Inspect a station by `id`. |
| `/air/window/` | Compare forecast PM2.5 windows. |
| `/connection/` | Simulate a delay at DDU. |
| `/curve/` | Inspect the 48-hour visibility curve. |
| `/departure/` | Preview a departure plan. |
| `/s/?t=...` | Open a public connection or wake card using its seven-day link. |
| `/settings/` | Set quiet hours, the visibility threshold and default prep time, or clear saved watches. |
| `/sources/` | Check source and mode labels. |
| `/watch/alternatives/` | Compare onward services for a saved connection by `id`. |
| `/watch/blocked/` | Open the synthetic blocked transfer verdict. |
| `/watch/connection/new/` | Enter a train pair and transfer allowances. |
| `/watch/departure/new/` | Set a deadline and save a wake card. |
| `/watch/new/` | Choose a watch. |
| `/watch/safe/` | Open the synthetic safe transfer verdict. |
| `/watch/saved/` | Reopen a connection by `id` and re-check it. |
| `/watch/tight/` | Open the synthetic tight transfer verdict. |
| `/watch/wake/` | Reopen a wake card by `id` and review changes. |

## Requirements

- Node.js 22.9 or newer and npm.
- Live train checks require a RailRadar key. CPCB station readings require a [data.gov.in](https://data.gov.in) key. The station fallback requires an OpenAQ key.
- The local fixture demo needs neither provider keys nor AWS credentials.

## Run locally

Open two PowerShell terminals at the repository root. The root and `web/` each have their own lockfile.
Run the copy commands only on first setup so you preserve any existing values.
Git ignores `.env` and `web/.env.local`. Both `.env.example` files are included in source control.
The API and rail check load the root `.env`. Next.js loads `web/.env.local` automatically.

**Terminal 1** - install both sets of dependencies and start the API on port 3101.

```powershell
npm.cmd ci
npm.cmd --prefix web ci
copy .env.example .env
npm.cmd run dev:api
```

Open [API health](http://127.0.0.1:3101/health). Look for `dataMode` set to `fixtures` and `storageMode` set to `memory`.
Saved watches and settings in memory last until you restart the API.

**Terminal 2** - start the web app on port 3100.

```powershell
copy web/.env.example web/.env.local
npm.cmd --prefix web run dev -- --hostname 127.0.0.1 --port 3100
```

Open [Today](http://127.0.0.1:3100/). Use this exact origin for local browser requests.
Fixtures are the default. Keep the manual travel time selected for a demo with no provider calls.
Choosing OSRM explicitly requests a route even in fixture mode.

**Try the worked example.** [Connection](http://127.0.0.1:3100/connection/) opens on the synthetic DDU transfer in both live and fixture modes.
Select **Try the worked example** to return to the baseline. The page requests `GET /connection/preview?example=ddu` and labels the inputs as synthetic. Real train checks still use the submitted pair and the live evaluation path.
At DDU, 08:00 to 08:26 gives 26 minutes. Subtract 8 minutes of walking and 4 minutes for boarding to get **14 minutes spare**.
Simulate a 15-minute delay and the same transfer becomes **1 minute short**.

## Configuration

An existing shell variable takes precedence over the root `.env` value. Restart the API after editing the file.

| Variable | Read by | Effect |
| --- | --- | --- |
| `DATA_MODE` | `scripts/dev-api.ts`, `lambda/api/index.ts` | Set to `live` in the root `.env` before starting the server to use live providers. Defaults to `fixtures`. |
| `NEXT_PUBLIC_API_BASE` | `web/next.config.ts`, `web/src/lib/api.ts` | Local development uses `http://127.0.0.1:3101`. The production build bakes the value into the static export. Unless it starts with `https://`, Next.js falls back to `/api` from `web/.env.production`. Changes only take effect after a rebuild. |
| `SITE_URL` | CDK stack and router Lambda | Set the frontend origin to share a page link. Leave it empty to share the image URL directly. |
| `SHARE_BUCKET` | Set by the CDK stack, read by the router Lambda | Names the private S3 bucket for share images. |
| `SES_FROM_ADDRESS` | Set by the CDK stack, read by the router Lambda | Sets the verified sender address for scheduled emails. |
| `RAILRADAR_API_KEY` | `lambda/adapters/railRadar.ts` | Authorizes live train lookups. |
| `RAILRADAR_MONTHLY_BUDGET` | `lambda/adapters/sourceTelemetry.ts`, read by the router Lambda | Caps live RailRadar calls per IST calendar month. The stack sets it to `450`. The counter lives in DynamoDB, so the cap holds across containers. |
| `DATA_GOV_IN_API_KEY` | `lambda/adapters/cpcb.ts` | Authorizes city-filtered CPCB station requests. |
| `OPENAQ_API_KEY` | `lambda/adapters/openaq.ts` | Enables nearby OpenAQ PM2.5 readings when live CPCB returns no stations. |
| `MAPPLS_API_KEY` | `lambda/adapters/mappls.ts` | Authorizes driving-time requests for `/departure/preview` with `routeSource=mappls`. |
| `TABLE_NAME` | `scripts/api-server.ts`, `lambda/api/index.ts` | Selects DynamoDB. Leave blank or unset for local memory. The stack sets it to `Foggy`. |
| `WAKE_EMAIL` | `infra/lib/foggy-stack.ts` | Deployment-wide recipient for scheduled emails. Set this in the shell before synthesis or deployment. Defaults to the configured SES sender. |

Local adapters read provider keys from the API process. In Lambda, `lambda/adapters/providerKey.ts` retrieves each key from Parameter Store on first use. Successful lookups are cached for the life of the Lambda container. A failed lookup can retry on the next request.

## Device settings

Open [Settings](http://127.0.0.1:3100/settings/) to change these preferences for the current device.

| Setting | Where it takes effect |
| --- | --- |
| Quiet hours (IST) | Scheduled checks continue. Foggy holds email until the first eligible check after quiet hours, then sends it to the deployment's configured address (`WAKE_EMAIL`). Visitors do not receive personal emails. Equal start and end times allow email all day. |
| Visibility threshold (metres) | When forecast visibility at departure is below this threshold, the wake calculation applies the fog multiplier to travel time. |
| Default prep (minutes) | The wake card subtracts this time from leave-by to get wake-by. An explicit prep time on a watch takes precedence. |

## Saved watches and sharing

Save a connection or wake card to reopen it on the same device. Use **Share** to create a public snapshot and a 1080 x 1350 PNG. Anyone with the link can open the snapshot for seven days. The card stays as it was when shared. Sharing again updates the link stored on the watch for future emails.

The local API supports manual rechecks. In AWS, EventBridge invokes the router directly every ten minutes. It queries the `DueWatches` index for up to 25 watches, with a 20-second processing budget. Unstarted watches stay due. The router logs the skipped count.

A changed connection verdict or a crossed wake time triggers a plain-text email to the single configured `WAKE_EMAIL` recipient. The message includes the latest share link when present. Failed sends are logged and remain eligible for retry. A scheduled check can run after the wake time.

## Architecture

The browser calls the HTTP API and holds no provider keys.
The Lambda router calls providers through server-side adapters. The local runner invokes the same router.

| Directory | Responsibility |
| --- | --- |
| `web/src/app/`, `web/src/components/` | Next.js pages and UI, exported as a static site with trailing slashes. |
| `web/src/lib/` | API client, place list and display helpers. |
| `packages/types/` | TypeScript contracts shared by the browser and API. |
| `lambda/api/` | HTTP routing, request validation and watch operations. |
| `lambda/engine/` | Scheduled rechecks, the tick budget and notification decisions. |
| `lambda/core/` | Fog bands, scoring, transfer decisions, wake arithmetic and air window ranking. |
| `lambda/adapters/` | Provider requests, parsing and caching. |
| `lambda/fixtures/` | Recorded responses and labelled synthetic examples. |
| `lambda/storage/` | In-memory and DynamoDB stores for device-scoped watches and settings. |
| `scripts/` | Local API server and manual RailRadar check. |
| `infra/bin/`, `infra/lib/` | CDK application and stack definition. |

### HTTP API

Use these paths directly on the local API. Use the same paths on the deployed HTTP API, for example `/health`.

| Methods | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Check data and storage modes. |
| GET | `/sources` | Provider status, data mode and this month's RailRadar quota. |
| GET | `/fog/curve` | Visibility forecast for `lat` and `lng`. |
| GET | `/air/window` | Rank forecast windows for `lat`, `lng` and optional `durationMinutes`. |
| GET | `/air/stations` | List stations by `city` or select one by `id`. Defaults to Patna. |
| GET | `/connection/preview` | Use `example=ddu` in either data mode for the synthetic DDU transfer. Add `delayMinutes=15` to simulate a delay. |
| POST | `/connection/evaluate` | Evaluate a train pair without saving. |
| GET | `/departure/preview` | Preview leave-by and wake-by times. |
| GET, POST, DELETE | `/watches` | List, save or clear this device's watches. |
| GET | `/watches/{id}` | Reopen a watch. |
| POST | `/watches/{id}/switch` | Change the onward service. |
| POST | `/watches/{id}/recheck` | Re-evaluate the saved plan. |
| POST | `/share` | Create a link for a saved watch owned by this device. |
| GET | `/share?t=...` | Read the public snapshot. Unknown and expired links return 404. |
| POST | `/share/card` | Upload the share PNG once, up to 2 MB. |
| GET, PUT, DELETE | `/settings` | Read, save or reset device settings. |

Watch operations, settings and both share writes require the device bearer token in the `x-device-id` header.

## Checks

Run from the repository root. The current Node test suite has **199 tests**.

| Command | Runs |
| --- | --- |
| `npm run check` | Root TypeScript check, Biome lint and Node tests. |
| `npm run lint` | Biome on scripts, Lambda, infrastructure and shared types. |
| `npm test` | Node test runner with TypeScript support through `tsx`. |
| `npm --prefix web run check` | Web typecheck, lint and production build. |
| `npm --prefix web run typecheck` | Web TypeScript check only. |
| `npm --prefix web run lint` | Biome on `web/src`. |
| `npm --prefix web run build` | Next.js static export followed by `scripts/static-segments.mjs` in `web/`. |

## How we tested it

`npm test` runs 199 tests on Node 22, all passing. They cover the provider adapters, the tick and wake engine, the API handlers and the web helpers.

We exercised every live path against the deployed API rather than a mock: RailRadar verdicts, OpenAQ and CPCB station readings, Open-Meteo fog and air, and OSRM and Mappls routes.
We re-checked the fog horizon just after midnight IST, when the card had to roll over to the new day and still span 48 hours.
We walked every page of the deployed site at 1440 x 900 and at widths of 390 and 320 pixels.

## Deploying

`FoggyStack` targets `ap-south-1`. Run commands from the repository root after `npm.cmd ci`. Deployment requires the AWS CLI, CDK CLI, a bootstrapped AWS environment, and the existing SES sender identity configured in `infra/lib/foggy-stack.ts`.

### Check the infrastructure locally

```powershell
npm.cmd run build:web
cdk synth --quiet --no-lookups
```

The web build produces `web/out/` for the frontend host. CDK deploys only the backend. Synthesis requires no provider keys. The four parameter ARNs appear in the Lambda IAM policy. The template and Lambda environment contain no provider key values.

### Set up provider keys outside CDK

Put the four provider values in the gitignored root `.env`. Check that your AWS CLI profile targets the intended account. Run the following PowerShell block once for setup and again to rotate keys. It overwrites the four SecureStrings in that account and region. The commands read values from the file without putting literal keys in shell history.

```powershell
function Read-FoggyKey($Name) {
    $value = node -e "const v=require('node:util').parseEnv(require('node:fs').readFileSync('.env','utf8'))[process.argv[1]]; if(!v?.trim()) process.exit(1); process.stdout.write(v.trim())" $Name
    if ($LASTEXITCODE -ne 0) { throw "Missing $Name in .env" }
    return $value
}

foreach ($name in 'MAPPLS_API_KEY','RAILRADAR_API_KEY','OPENAQ_API_KEY','DATA_GOV_IN_API_KEY') {
    aws ssm put-parameter --region ap-south-1 --name "/foggy/providers/$name" --type SecureString --value (Read-FoggyKey $name) --overwrite
    if ($LASTEXITCODE -ne 0) { throw "Could not store $name" }
}
```

### Publish and verify

Confirm the notification recipient before deploying. To override the sender-address default, set `$env:WAKE_EMAIL` in the deployment shell. The CDK app does not load the root `.env`.

```powershell
npm.cmd run deploy
```

The script builds the web export and deploys the backend. The stack prints `ApiUrl` and `TableName`. Open `/health` on the API origin to check the service.
For a separately hosted frontend, set `NEXT_PUBLIC_API_BASE` to the deployed `ApiUrl` before building. The same-origin default is `/api`.
Set `SITE_URL` to the frontend origin before deploying the API to include share page links in responses and emails.

| Resource | Configuration |
| --- | --- |
| API Gateway and Lambda | 20 HTTP routes, one Node.js 22 router in live mode with 512 MB of memory and a 30-second timeout. |
| DynamoDB | On-demand `Foggy` table with `pk`, `sk`, TTL on `expiresAt` and a `DueWatches` index on `kind` and `nextCheckAt`. |
| S3 | Private share-image bucket with presigned GET links. Images under `share/` have a seven-day lifecycle rule. |
| EventBridge and SES | The `FoggyStack` rule runs at `rate(10 minutes)`. SES send permissions are scoped to the imported identity. |

## Credits

Built by Team Quadratic.
