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
- Existing suites: `npm run test:ai` (88), `npm run test:server` (103),
  `npm run test:engines` (516, incl. tracked-level, backend-runner, and
  CSP-pilot tests), `npm run test:studio` (67), `npm run tools:audit`.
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
  Logic loop safety (problems.md §4.14): `flow_foreach` capped in both
  runtimes (`LogicInterpreter` 100k with warning, `VisualScriptEngine`
  10k); `VisualScriptEngine.dialogue_choice` now chains/restores any
  previous `onChoice`, resolves `-1` on the 30s timeout and on
  dialogue-close watch (mirrors `LogicInterpreter`), and `dialogue_wait`
  gained the same 60s safety timeout — regression tests in
  `VisualScriptEngine.test.js`. Remaining §4.14 nuance: the two runtimes'
  loop caps still differ (10k vs 100k) by design; unifying them is a
  product decision, not a hang risk.
- TypeScript: `npm run typecheck` (`tsc --noEmit`) passes.
- CI: Node matrix + `lockstep:check` gate (`--check` exit code);
  `smoke-contracts` job gates API contracts; Python backend job is now
  **blocking** (lightweight deps, Python 3.11) after the local venv rebuild
  verified the same dep set green (`npm run test:backend`, 3 passed via
  `scripts/test-backend.js`; backend heavy ML imports are lazy since
  Wave‑2 Slice A). The Electron `smoke` job was informational until
  2026-12-12, then promoted to blocking; after the xvfb renderer fix
  (sandbox-off windows, see below) it runs green in CI: **0 FAIL / 2 WARN /
  42 OK** (run 48970360735) — the WARNs are the expected headless-WebGL
  context warning (editor3d) and the optional `/api/prefabs` 404.
- CSP pilot (enforced): `/campaign_runtime.html` runs
  `script-src 'self' blob:` in both meta and server header — inline script
  extracted to `public/campaign_runtime.js`, styles to
  `public/campaign_runtime.css`, 15 handlers to `data-action` delegation
  (`scripts/__tests__/csp-pilot.test.js` guards parity). Full rollout below.
- CSP Wave‑2 rollout (**complete — all 43 `public/*.html` pages enforced**):
  `/campaign_editor.html`, `/tools.html`, `/iso_editor.html`,
  `/algorithm_editor.html`, `/menu_editor.html`, `/editor.html` (first 6),
  then batch A (20 small/extraction pages incl. `docs.html`, `daw.html`,
  `index.html`) and batch B (16 heavy editors incl. `dashboard.html`,
  `behavior_editor.html`, `editor3d.html`, `asset_manager.html`) now run the
  same strict script policy (meta + header). Inline scripts/styles extracted
  verbatim; ~620 handlers converted to `data-action="call:…"` delegation
  (late binding, `this.value/checked/event`, `data-args` JSON, `|then:` /
  `|thenClose`). `editor3d.html` keeps its inline importmap pinned by
  `sha256-` hash (meta + header; recomputation-guarded in
  `csp-pilot.test.js`) and its extracted module loads with `type="module"`.
  `asset_manager` dynamic buttons use JSON `data-args` (closes the
  path-injection XSS). Dead handlers implemented en route:
  `editor.save`, `undo/redo` (algorithm), `openDialogueEditor`/
  `createNewDialogue` (enemy), `LogManager.clear` (dashboard). Verified:
  parametrized invariants in `csp-pilot.test.js` (load-aware global scan),
  Electron smoke OK per page (jsdom does not execute module scripts).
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

- `mini-game` node type removed (Wave‑2 default): no longer a known type in
  `CampaignFormat`, no palette/inspector surface in the editor. Legacy files
  now fail as *unknown type* (shape validator) and the controller's default
  case still warns + skips unknown types loudly — never silent success.
- CSP rollout complete: every `public/*.html` page runs strict
  `script-src 'self' blob:` (meta + header; editor3d adds its pinned
  importmap hash). `'unsafe-inline'` remains only for unknown paths.
- Vendor drift between `public/lib/` ESM assets and
  `projects/Default Project/lib/` classic assets is tracked by
  `scripts/vendor-sync.json` + `npm run vendor:check` (sync via
  `node scripts/vendor-sync.js --apply`); structural ESM/classic split
  remains by design.
- GUI/Electron/mobile E2E automation remains open.
- Python backend: local `backend/venv` rebuilt on Python 3.11.15 (uv) with
  the CI lightweight dep set; `npm run test:backend` 3 passed and
  `import main` OK; CI backend job is blocking (`continue-on-error` dropped).
  ML stack decision (2026-12-12, evidence-based): `llama-cpp-python==0.3.2`
  is **sdist-only on PyPI (zero wheels)** — installing it on 3.11 means a
  native source build, and this machine has no cmake/ninja and no downloaded
  GGUF model (`backend/models/` holds only an HF lock stub), so a local
  install+inference check is not feasible here. The pin itself stays: its
  comment records that 0.3.16 SIGSEGVs on macOS/Apple Silicon on the 2nd real
  inference call while 0.3.2 does not reproduce it — bumping the pin without
  a local inference test would trade a known-working build for a known
  crash. Cortex degrades to a clear error without it (`brain.py` lazy
  import), and `test_basic.py` now patches the concrete `RAGSystem` instead
  of the `LazyRAG` proxy (pytest 9 teardown). `sentence-transformers` has
  modern wheels (latest 6.3.0) but is equally only needed at RAG runtime;
  leave it out of the lightweight venv until someone runs the full stack.
- Capacitor sanity (2026-12-12): `npx cap doctor` — iOS OK; Android assets
  dir missing until first sync. `npx cap sync android` then succeeds
  (139MB web assets copied to `android/app/src/main/assets/public`, 2
  plugins detected: filesystem + preferences; all sync output is
  gitignored, tree stays clean). Full Gradle debug build verified locally
  (`:app:assembleDebug` BUILD SUCCESSFUL, 54MB `app-debug.apk`) using
  Android Studio's bundled JBR 21 + SDK platform/build-tools 36
  (`android/local.properties` is gitignored; `gradlew` exec bit restored
  in git). Release signing/install-on-device remains manual artifact QA.
- Electron smoke promoted to blocking CI (2026-12-12): full local run
  0 FAIL / 3 WARN / 41 OK over 44 pages; the two real WARNs were fixed
  (campaign_runtime importmap now hash-pinned in meta + header like
  editor3d — it was silently blocked by strict CSP; platformer_editor-b.js
  now loads with `type="module"`). `--ci` gates only registered-tool FAILs;
  the remaining prefab WARN is the expected optional `/api/prefabs` probe
  404 (no such route; React editor falls back to the IDE file list).
  **CI environment fix (2026-12-12, run 48970360735 green):** on xvfb/Linux
  the first page passed, then 25 classic pages died fast (`ERR_FAILED` +
  `render-process-gone`) and 18 studio-dist pages hung to the 45s SIGKILL —
  identical with `--disable-gpu` on or off (GPU was never the cause; that
  experiment was reverted). Child logs showed `platform_shared_memory`
  failures creating `/tmp/.org.chromium.*` files: the *sandboxed* renderer
  cannot create shared memory there, and `--no-sandbox` on the browser
  process alone didn't cover `webPreferences.sandbox:true`. Fix:
  `SMOKE_NO_SANDBOX=1` now also sets `sandbox:false` +
  `--disable-setuid-sandbox`; all awaited Electron calls (`loadURL`,
  `executeJavaScript`, `capturePage`, `clearCache`) are raced against
  per-page deadlines so a wedged renderer is a bounded FAIL;
  `SMOKE_FILTER`/`SMOKE_ELECTRON_ARGS` env hatches remain for future
  diagnostics (unset = full 44-page gate); job `timeout-minutes: 20`.
- Reconciliation (2026-12-12): problems.md §4.8 external `JSON.parse` rows
  verified guarded in current code (AchievementSystem localStorage parses,
  EventBus WebSocket parse, DialogueSystem saved-db parse, MaterialSystem
  guarded parse); §4.10 DAW rows verified closed in `public/daw/`
  (`Track.js`: UUID clip ids, `getClipDurationBeats` live-BPM conversion,
  `playAudioClip` buffer-bounds/finite guard, `setInstrument` disconnects
  the previous output; `MixerChannel.js`: single `_disconnectChain`,
  reused meter buffer). `setSolo` remains a stored-flag only — solo
  audibility is engine/mixer-controller territory, tracked as incomplete
  feature, not a crash risk.
- Desktop packaging: file-set verified 2026-12-12 with a fresh macOS
  `--dir` build (`-c.electronDist=node_modules/electron/dist`) inspected via
  `@electron/asar`: 18,092 entries, 576MB `app.asar` (down from 973MB /
  27,516 entries after the exclusion tightening below). Extracted CSP
  assets (`public/editor3d-inline.js`, `public/campaign_runtime.js`), the
  built `public/studio-dist/`, `server/`, `electron-main.js`, `preload.js`,
  `backend/*.py`, and `projects/Default Project/**` are in; out:
  `backend/venv`, `backend/models`, `llm/checkpoints*` (~465MB training
  checkpoints that previously shipped), `*.bak`, `.DS_Store`,
  `__pycache__`, non-Default projects, and — added 2026-12-12 after the
  inspection showed 8,857 `android/` entries (Gradle intermediates +
  synced Capacitor assets), 400 `.agents/` scratch files, 59 smoke
  screenshots (12MB), and `studio-ui/` dev sources leaking through the
  `**/*` include — `android/**`, `ios/**`, `.agents/**`,
  `docs/tools/smoke/**`, `studio-ui/**` in `package.json` `build.files`.
  The full DMG/NSIS/AppImage installer flow and Capacitor Android/iOS
  builds still need manual artifact QA (the default Electron download
  path also failed once in this sandbox with a Go `http2` stream reset —
  the `--dir` QA used the locally installed Electron dist instead).
  Tracked WASM binaries: 10 files under `public/lib/` (no `dist/` files
  tracked) — vendored, not LFS candidates; release artifacts stay
  gitignored.
- Server residuals closed 2026-12-11 (problems.md §2): FINDING-03 static
  half (`followSymlinks:false` + `dotfiles:'ignore'` on both
  `express.static` mounts; overlay half was already realpath-checked),
  FINDING-11 SIGTERM→SIGKILL escalation on both build endpoints + running-
  length 256KB log cap (was O(n²) `join` per chunk), FINDING-12 search
  wall-clock deadline (`X-Search-Truncated: timeout`), FINDING-25 exported
  game server binds `127.0.0.1`. FINDING-08 was already closed
  (`text/plain` on ide/read + shaders). Reconciled 2026-12-12: FINDING-24
  is closed (`show-item-in-folder` realpath-confines against the real
  projects dir, file or nearest existing parent); Cortex spawn stays
  shell-free and only falls back to system `python3` when the venv
  interpreter is missing/dangling, with a loud warning. FINDING-25 residual
  closed: `build-game.js` export copies no longer follow symlinks
  (`lstatSync` + explicit skip-with-warning in `copyRecursiveSync`,
  `copyFiltered`, palette copy, and the voxel `findFiles` scan) — verified
  with a planted symlinked dir (outside secret not leaked into
  `dist/game`). Side effect: the in-tree symlink
  `public/lib/cannon-es/cannon-es.module.js -> cannon-es.js` is now
  skipped from game exports instead of silently followed; the vendored
  tree should hold real files (tracked hygiene nit, not a runtime break).
- Wave‑1 + Wave‑2 work is committed/pushed on
  `fix/campaign-hardening-2026-12` (PR #1): campaign/levels, security, AI,
  editor/DAW, CI/backend/lockstep, CSP pilot + full rollout (43/43 pages),
  server residuals (F-03/F-11/F-12/F-25), backend venv rebuild on 3.11 with
  blocking CI job.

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
  real handler; mini-game deferred in Wave‑1, removed in Wave‑2 (no host).
- D4: slots prefer server storage when available, localStorage fallback.
- D5: fix legacy campaign editor in place; no React port in this program.
- D-A: keep documented local-trust Origin/null behavior for Electron/local tools.
- D-E: mobile is playback/export-oriented; editor-on-mobile is not prioritized.
- D-W: verify tracked binary/artifact status before any LFS decision.
- D-R: continue fix-in-place for legacy editors unless a port is separately approved.
