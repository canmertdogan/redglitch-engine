# Level Contract (canonical 2D)

Implemented by `public/shared/LevelFormat.js` and used by
`server/routes/levels.js`. 3D levels remain owned by
`server/routes/levels3d.js` and are not rewritten by this contract.

## Canonical fields

```json
{
  "schemaVersion": 1,
  "version": "1.0",
  "id": "level1",
  "name": "Level 1",
  "engineType": "rpg-topdown",
  "type": "rpg-topdown",
  "width": 40,
  "height": 20,
  "spawn": { "x": 2, "y": 15 },
  "goal": { "x": 35, "y": 15 }
}
```

- `spawn` and `goal` are **tile coordinates** for RPG top-down and
  platformer-2d, and world/tile coordinates for iso-pixel as consumed by
  the existing adapters.
- `spawnX`/`spawnY` are compatibility pixel aliases. The RPG runtime
  reads them first, so normalization derives them with the engine tile
  size (RPG 48px, platformer 32px, iso 32px unless `tileSize` is declared).
  Authored divergent pixel aliases are preserved rather than silently
  overwritten.
- `exit` is the RPG/platformer compatibility alias for `goal`. RPG reads
  `exit`; platformer reads `exit` before `goal`. Normalization keeps both
  populated when a completion point exists.
- `mapExit` and `exitPoint` remain accepted legacy inputs and are folded
  into canonical `goal`/`exit`.
- Missing completion points are **not invented**. The API returns
  `warnings` such as `Level is missing goal/exit (cannot be completed)`;
  authored legacy levels remain loadable but are visibly incomplete.

## API behavior

| Endpoint | Behavior |
|---|---|
| `GET /api/levels/:filename` | returns normalized canonical 2D level with `id` forced to filename stem |
| `POST /api/levels/:filename` | validates object body, writes canonical level, returns `{success,warnings}` |
| `POST /api/save-level` | forces `platformer-2d`, writes canonical level, returns `{success,path,warnings}` |
| `GET /api/levels/by-engine/:engineType` | infers engine through `LevelFormat` |

Migration: `npm run levels:migrate` (add `--dry-run` by passing it after
the script, e.g. `node scripts/migrate-levels.js --dry-run`).
