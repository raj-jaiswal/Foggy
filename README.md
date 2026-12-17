# Foggy

A winter fog companion for one morning. Foggy answers three questions using live public data through AWS Lambda:

1. **Connection watch:** Will a two-train rail connection hold, and at what exact wall-clock minute does it become impossible?
2. **Departure watch:** When to leave and when to wake from free-flow travel time and hourly fog visibility, with scheduled re-checks at T-90 and T-60.
3. **Air window:** Which 90-minute outdoor window today has the cleanest air, ranked from CPCB Indian AQI and station freshness.

## Architecture

```mermaid
flowchart LR
  User["Mobile Browser (Next.js Static Export)"] --> CF["CloudFront (Two S3 Origins)"]
  CF --> S3Web["S3 Static Site"]
  CF --> S3Media["S3 Fixtures & Share Cards"]
  User --> APIGW["API Gateway HTTP API (ap-south-1)"]
  APIGW --> ApiFn["Lambda: foggy-api (Node 20 ESM)"]
  EB["EventBridge Rule (10 min)"] --> TickFn["Lambda: foggy-tick"]
  Sched["EventBridge Scheduler (Asia/Kolkata)"] --> WakeFn["Lambda: foggy-wake"]
  ApiFn --> DDB["DynamoDB Single Table (Foggy)"]
  TickFn --> DDB
  WakeFn --> DDB
  ApiFn --> Ext["Open-Meteo / RailRadar / CPCB / OpenAQ / Mappls / OSRM"]
  ApiFn --> Bedrock["Amazon Bedrock (optional briefing)"]
  WakeFn --> SES["Amazon SES (ap-south-1)"]
  ApiFn --> CW["CloudWatch Metrics & FoggyObservability Dashboard"]
```

## Repository layout

- `web/` — Next.js 15 App Router static export (`output: 'export'`), Tailwind CSS v4 tokens, hand-written SVG charts, and all 16 screens (S1–S16).
- `lambda/` — Pure engine modules (`core/`), API adapters (`adapters/`), committed offline fixtures (`fixtures/`), unit tests (`tests/`), HTTP router (`api/index.ts`), and scheduled/share handlers (`engine/`).
- `infra/` — AWS CDK v2 TypeScript stack (`FoggyStack`) deploying to `ap-south-1`.

## Quick start (local)

```bash
npm install
npm test
npm run typecheck
npm run build
```

## SSM parameters required for live mode (`ap-south-1`)

```bash
aws ssm put-parameter --region ap-south-1 --name /foggy/railradar-key --type SecureString --value "..."
aws ssm put-parameter --region ap-south-1 --name /foggy/datagov-key --type SecureString --value "..."
aws ssm put-parameter --region ap-south-1 --name /foggy/openaq-key --type SecureString --value "..."
aws ssm put-parameter --region ap-south-1 --name /foggy/mappls-key --type SecureString --value "..."
aws ssm put-parameter --region ap-south-1 --name /foggy/ses-from --type SecureString --value "verified@example.com"
```

## Deploy

```bash
npm run deploy
```

Set `NEXT_PUBLIC_API_URL` to the `ApiUrl` stack output and rebuild/redeploy to point the static frontend at your API Gateway endpoint, or toggle Demo mode in Settings to run entirely on recorded fixtures.

## Data attributions

- Open-Meteo (CC-BY 4.0)
- CPCB / data.gov.in (Government Open Data Licence - India)
- OpenAQ
- Mappls
- RailRadar (independent, unofficial)
- OSRM
