# Foggy

Run `npm run check` locally. Work only on `rishits-branch`. Keep main read-only.
Leave commits, pushes, AWS access and deployment to the human.

- Both sides import contracts from `packages/types/index.ts`. Review changes together.
  Keep this package dependency-free.
- Antigravity owns `web/`. Use the HTTP API and server dataMode. Keep credentials,
  provider calls and backend imports out of the browser. Use skeletons without spinners.
- Codex owns `lambda/api/` for routing and `lambda/engine/` for jobs.
  Keep rules in `lambda/core/` pure and independent of providers and AWS.
- Isolate provider calls and parsing in `lambda/adapters/`. Test with
  `lambda/fixtures/`. Preserve missing values instead of inventing data.
- Keep CDK resources and configuration in `infra/`, local tooling in `scripts/`.
  Neither imports UI code. Keep files under 300 lines.
