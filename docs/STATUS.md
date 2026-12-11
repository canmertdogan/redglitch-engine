# Redglitch Status

Living index of what is verified, what is manual-only, and what remains open.
Historical audits live in `docs/archive/`; the detailed 2026-11-05 register is
`problems.md` (local-only by repository `.gitignore` convention).

## Verified by automated tests

- Campaign schema/runtime/server/exported-game server:
  `CampaignFormat`, `CampaignController`, `CampaignValidator`,
  `/api/campaigns*`, `/api/campaign-state/*`, `/api/slots/*`,
  `scripts/game-server-template.js`, and `build-game.js` campaign copy.
- Level schema/API: `public/shared/LevelFormat.js`,
  `server/routes/__tests__/levels.test.js`, and
  `public/engines/__tests__/shared/LevelFormat.test.js`.
- Existing suites: `npm run test:ai` (88), `npm run test:server` (101),
  `npm run test:engines` (457, incl. tracked-level + backend-runner tests),
  `npm run test:studio` (67), `npm run tools:audit`.
- Security residuals: shared loopback-origin helper
  (`isAllowedLoopbackOrigin`/`hasLoopbackHost`) used by the mutation guard,
  build SSE, and WebSocket handshakes (opaque `Origin: null` rejected);
  raw `err.message` scrubbed from API responses (correlation IDs logged
  server-side); corrupt saves/audio configs return `INVALID_JSON` and keep a
  `.corrupt-<ts>` copy.
- AI lifecycle/boundary: `sanitizeUntrustedText` (tool fences incl.
  `tooljson`/`tool_json`/unclosed, wrapper-marker breakout, ChatML tokens,
  override phrasing) on cloud + local paths and tool results;
  `CoPilot.destroy()`/`RedglitchAI.destroy()`/`RAGPanel.destroy()` teardown;
  panel `postMessage` targets the parent origin (no `'*'`).
- Save/logic/ID contracts: authoritative deserialize (no ghost
  equipment/flags/skills), failed quests preserved, Save3D v1/v2→v3
  migration, EntitySystem3D id re-key without `const` reassignment.
- TypeScript: `npm run typecheck` (`tsc --noEmit`) passes.
- CI: Node matrix + `lockstep:check` gate; Python backend job
  (`continue-on-error`, lightweight deps) plus `npm run test:backend`
  (3 passed via `scripts/test-backend.js`, which resolves the venv
  site-packages by glob or falls back to system `python3`).
- Authored-level integrity (2026-12-11): all tracked levels in
  `public/dunyalar` and `projects/Default Project/dunyalar` now migrate
  clean (`migrated=0`, `validationProblems=0`); spawn/goal tiles are
  BFS-verified non-solid and reachable from the authored spawn. No tracked
  campaign contains a `mini-game` node; new `mini-game` nodes can no longer
  be created from the editor palette (legacy files still error in the
  validator and skip loudly in the controller).
- Lockstep: `projects/One` and `projects/__manual_test` engine copies are
  fully synced (`missing=0 diff=0 extra=0`); the allowlist now carries the
  explicit post-hardening entries. `.agents/` (agent scratch) and
  `**/.engine-lockstep-backups/` are gitignored.

## Manual-only verification

- GUI editor workflows, Electron lifecycle, mobile/Capacitor behavior,
  desktop installer output, and visual gameplay.
- Use `docs/campaign/MANUAL_QA.md` and `docs/tools/MANUAL-QA.md`.
- Smoke loads pages; it does not prove complete user workflows.

## Confirmed open work

- `mini-game` campaign nodes remain unwired at runtime (no mini-game host).
  Creation is removed from the editor palette; legacy nodes still error in
  the validator (`UNWIRED_NODE_TYPE`) and skip loudly in the controller.
  Implementing a real host is the remaining decision.
- Campaign runtime CSP still allows inline script/style because the page
  contains inline handlers and a large inline script; tightening is tracked
  follow-up work, not silently claimed complete.
- Vendor drift between `public/lib/` ESM assets and
  `projects/Default Project/lib/` classic assets remains open.
- GUI/Electron/mobile E2E automation remains open.
- Python backend tests pass locally (`npm run test:backend`, 3 passed) and
  run in CI as a non-blocking job. The checked-in venv is still stale
  (Python 3.9, untracked/gitignored) but no longer load-bearing: the runner
  resolves its site-packages by version glob, and drops to system `python3`.
  Remaining: rebuild the venv on a supported Python (the heavy ML deps —
  llama-cpp/sentence-transformers — are imported lazily, so the lightweight
  CI job already covers the route tests), then drop `continue-on-error`.
- Desktop/mobile packaging requires manual artifact verification. Tracked
  WASM binaries: 10 files under `public/lib/` (no `dist/` files tracked) —
  vendored, not LFS candidates; release artifacts stay gitignored.
- Editor inline `onclick` remains in static HTML shells and the campaign
  runtime (CSP `'unsafe-inline'` retained there); dynamic list handlers in
  `editor.js`/`iso_editor.js` are delegated. CSP extraction proceeds
  page-by-page from `campaign_runtime.html` (see plan Phase 2).
- Working tree is still largely uncommitted; splitting into reviewable
  commits/PRs (campaign, levels, security, AI, save/ID, editor/DAW,
  CI/backend/lockstep, docs/hygiene) remains an explicit pre-merge step.

## Placeholder corrections (verified 2026-12-11)

- `FPS3DStrategy.useAbility` is implemented (projectile/melee/smoke/blind paths).
- `Platformer3DStrategy.useAbility` is implemented (double jump/dash/ground pound/wall jump).
- `InteractiveCutsceneEngine.connectToCampaignEditor` is implemented.
- `WeatherSystem.js` is a 280-line weather system, not an 11-line stub.
- `server/routes/abilities.js` does not exist; ability definitions are served
  through gamedata/skills routes and client-side `AbilityDefinitions`.
- `public/shared/AtmosphereSystem.js` does not exist in this checkout.
- Archived `placeholder.md` may contain additional stale rows; verify against
  code before treating any row as current.

## Decisions applied

- D1: legacy campaign endpoint remains a one-release shim.
- D2: legacy `campaignSystem.js` delegates to the controller when available.
- D3: hub/exploration/challenge/boss-rush expand to level nodes; battle is a
  real handler; mini-game is deferred.
- D4: slots prefer server storage when available, localStorage fallback.
- D5: fix legacy campaign editor in place; no React port in this program.
- D-A: keep documented local-trust Origin/null behavior for Electron/local tools.
- D-E: mobile is playback/export-oriented; editor-on-mobile is not prioritized.
- D-W: verify tracked binary/artifact status before any LFS decision.
- D-R: continue fix-in-place for legacy editors unless a port is separately approved.
