const test = require('node:test');
const assert = require('node:assert/strict');
const LevelFormat = require('../../../shared/LevelFormat.js');

const base = { width: 40, height: 20, layers: [[]], collision: [] };

test('normalizeLevel — RPG tile spawn gets correct pixel aliases', () => {
    const n = LevelFormat.normalizeLevel({ ...base, spawn: { x: 2, y: 15 }, exit: { x: 35, y: 15 } }, 'level1');
    assert.equal(n.schemaVersion, 1);
    assert.equal(n.id, 'level1');
    assert.equal(n.engineType, 'rpg-topdown');
    assert.deepEqual(n.spawn, { x: 2, y: 15 });
    assert.equal(n.spawnX, 96);
    assert.equal(n.spawnY, 720);
    assert.deepEqual(n.goal, { x: 35, y: 15 });
    assert.deepEqual(n.exit, { x: 35, y: 15 });
    assert.deepEqual(LevelFormat.validateLevel(n), []);
});

test('normalizeLevel — pixel-only spawn derives tile spawn without losing pixels', () => {
    const n = LevelFormat.normalizeLevel({ ...base, spawnX: 240, spawnY: 912, exit: null }, 'unnamed');
    assert.deepEqual(n.spawn, { x: 5, y: 19 });
    assert.equal(n.spawnX, 240);
    assert.equal(n.spawnY, 912);
    assert.equal(n.goal, undefined);
    assert.equal(n.exit, null);
    assert.ok(LevelFormat.validateLevel(n).some(p => p.includes('missing goal/exit')));
});

test('normalizeLevel — preserves divergent authored aliases', () => {
    const n = LevelFormat.normalizeLevel({
        width: 100, height: 60, layers: [[]], collision: [],
        spawn: { x: 55, y: 40 }, spawnX: 2640, spawnY: 1920,
        exit: { x: 48, y: 28 }, exitX: 2304, exitY: 288,
    }, 'level8');
    assert.deepEqual(n.spawn, { x: 55, y: 40 });
    assert.equal(n.spawnX, 2640);
    assert.equal(n.goal.x, 48);
    assert.equal(n.goal.y, 28);
    assert.equal(n.exitX, 2304);
    assert.equal(n.exitY, 288);
});

test('normalizeLevel — platformer type alias becomes canonical engineType', () => {
    const n = LevelFormat.normalizeLevel({ ...base, type: 'platformer-2d', spawn: { x: 2, y: 15 }, goal: { x: 35, y: 15 } }, 'level1');
    assert.equal(n.engineType, 'platformer-2d');
    assert.equal(n.type, 'platformer-2d');
    assert.equal(n.spawnX, 64);
    assert.equal(n.spawnY, 480);
    assert.deepEqual(n.exit, { x: 35, y: 15 });
});

test('normalizeLevel — iso spawnPoint is preserved and spawn is canonicalized', () => {
    const n = LevelFormat.normalizeLevel({
        engineType: 'iso-pixel', width: 30, height: 30,
        spawnPoint: { x: 3, y: 3 }, layers: [[]], decorations: [],
    }, 'iso_world_1');
    assert.equal(n.type, 'isometric');
    assert.deepEqual(n.spawn, { x: 3, y: 3 });
    assert.deepEqual(n.spawnPoint, { x: 3, y: 3 });
});

test('validateLevel — flags invalid engine, missing identity, and out-of-bounds points', () => {
    const problems = LevelFormat.validateLevel({
        engineType: 'nope', width: 10, height: 10,
        spawn: { x: 99, y: 0 }, goal: { x: 0, y: 0 }, layers: [[]],
    });
    assert.ok(problems.some(p => p.includes('invalid engineType')));
    assert.ok(problems.some(p => p.includes('missing schemaVersion')));
    assert.ok(problems.some(p => p.includes('missing id')));
    assert.ok(problems.some(p => p.includes('spawn is outside')));
});

test('normalizeLevel — explicit exit:null survives until a goal is authored', () => {
    // Levels authored without an exit carry `exit: null`. Normalization must
    // preserve it (not delete, not crash), and once a goal is authored the
    // stale null must not shadow it (exit becomes the goal).
    const noGoal = LevelFormat.normalizeLevel({ ...base, spawn: { x: 1, y: 1 }, exit: null }, 'bare');
    assert.equal(noGoal.exit, null);
    assert.equal(noGoal.goal, undefined);

    const withGoal = LevelFormat.normalizeLevel({ ...noGoal, goal: { x: 9, y: 9 } }, 'bare');
    assert.deepEqual(withGoal.goal, { x: 9, y: 9 });
    assert.deepEqual(withGoal.exit, { x: 9, y: 9 });
    assert.deepEqual(LevelFormat.validateLevel(withGoal), []);
});

test('validateLevel — every tracked authored level in public/dunyalar is problem-free', () => {
    // Regression guard for the authored-data repair: these shipped levels
    // previously lacked spawn/goal. They must stay completable (non-solid,
    // in-bounds spawn + goal) per the canonical schema.
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '..', '..', '..', 'dunyalar');
    const files = fs.readdirSync(root).filter(f => f.endsWith('.json')).sort();
    const threeD = new Set(['unified-3d', 'topdown-3d', 'fps-3d', 'platformer-3d']);
    let checked = 0;
    for (const file of files) {
        const data = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
        if (threeD.has(LevelFormat.inferEngineType(data))) continue;
        const normalized = LevelFormat.normalizeLevel(data, path.basename(file, '.json'));
        const problems = LevelFormat.validateLevel(normalized);
        assert.deepEqual(problems, [], `${file}: ${problems.join('; ')}`);
        // Spawn/goal must not sit on a solid tile where collision exists.
        if (Array.isArray(normalized.collision)) {
            const solid = (p) => p && normalized.collision[p.y * normalized.width + p.x] === 1;
            assert.equal(solid(normalized.spawn), false, `${file}: spawn on solid tile`);
            assert.equal(solid(normalized.goal), false, `${file}: goal on solid tile`);
        }
        checked++;
    }
    assert.ok(checked >= 7, `expected tracked levels to be checked, got ${checked}`);
});

test('normalizeLevel — does not mutate the input payload', () => {
    const input = { ...base, spawn: { x: 1, y: 2 }, goal: { x: 3, y: 4 } };
    const snapshot = JSON.stringify(input);
    LevelFormat.normalizeLevel(input, 'copy_test');
    assert.equal(JSON.stringify(input), snapshot);
});
