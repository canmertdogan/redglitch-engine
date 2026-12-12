/**
 * LevelFormat — canonical 2D level schema (schemaVersion 1) + normalization.
 *
 * Canonical 2D fields:
 *   schemaVersion, version, id, name, engineType, type,
 *   width, height, spawn (tile coordinates), goal (tile coordinates)
 *
 * Legacy compatibility aliases are deliberate and engine-specific:
 *   - RPG runtime reads pixel `spawnX/spawnY` first, otherwise tile `spawn`.
 *   - RPG runtime reads tile `exit`/`mapExit`.
 *   - Platformer runtime reads tile `spawn`, then pixel spawnX/spawnY,
 *     and reads `exit` before `goal`.
 * Normalization therefore preserves authored values, synchronizes aliases
 * without changing their coordinate basis, and never invents a playable
 * completion point silently: missing goals stay explicit problems.
 *
 * 3D payloads are intentionally outside this module; levels3d.js owns them.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof globalThis !== 'undefined') globalThis.LevelFormat = api;
})(this, function () {
    'use strict';

    var SCHEMA_VERSION = 1;
    var CANONICAL_VERSION = '1.0';
    var VALID_ENGINE_TYPES = [
        'rpg-topdown', 'iso-pixel', 'platformer-2d',
        'unified-3d', 'topdown-3d', 'fps-3d', 'platformer-3d'
    ];
    var TILE_PIXEL_SIZES = {
        'rpg-topdown': 48,
        'platformer-2d': 32,
        'iso-pixel': 32
    };

    function isPlainObject(v) {
        return v !== null && typeof v === 'object' && !Array.isArray(v);
    }

    function finiteNumber(value) {
        var n = Number(value);
        return Number.isFinite(n) ? n : null;
    }

    function clonePoint(point) {
        if (!isPlainObject(point)) return null;
        var x = finiteNumber(point.x);
        var y = finiteNumber(point.y);
        if (x === null && y === null) return null;
        var out = { x: x || 0, y: y || 0 };
        if (point.z !== undefined) {
            var z = finiteNumber(point.z);
            if (z !== null) out.z = z;
        }
        if (point.data !== undefined) out.data = point.data;
        return out;
    }

    function pointFromPair(x, y) {
        var nx = finiteNumber(x);
        var ny = finiteNumber(y);
        if (nx === null || ny === null) return null;
        return { x: nx, y: ny };
    }

    function normalizeEngineType(rawType) {
        if (rawType === 'rpg-topdown' || rawType === 'topdown' || rawType === 'rpg') return 'rpg-topdown';
        if (rawType === 'iso-pixel' || rawType === 'iso' || rawType === 'isometric') return 'iso-pixel';
        if (rawType === 'platformer-2d' || rawType === 'platformer' || rawType === 'plt') return 'platformer-2d';
        if (VALID_ENGINE_TYPES.indexOf(rawType) !== -1) return rawType;
        return null;
    }

    function inferEngineType(data) {
        if (!isPlainObject(data)) return 'rpg-topdown';
        var metaType = data.metadata && typeof data.metadata === 'object'
            ? data.metadata.engineType || data.metadata.type
            : null;
        var explicit = normalizeEngineType(data.engineType || data.type || metaType);
        if (explicit) return explicit;
        if (data.spawn && typeof data.spawn === 'object' && Array.isArray(data.collision) && !Array.isArray(data.layers)) {
            return 'platformer-2d';
        }
        if (Array.isArray(data.grid)) return 'iso-pixel';
        return 'rpg-topdown';
    }

    function tilePixelSize(engineType, data) {
        if (isPlainObject(data)) {
            var declared = finiteNumber(data.tileSize);
            if (declared !== null && declared > 0) return declared;
        }
        return TILE_PIXEL_SIZES[engineType] || 32;
    }

    function resolveSpawn(level, engineType) {
        var declared = clonePoint(level.spawn) || clonePoint(level.spawnPoint);
        var pixel = pointFromPair(level.spawnX, level.spawnY);
        if (declared) {
            // `spawn` is tile-based for RPG/platformer. IsoPixelAdapter uses
            // it directly as world/tile coordinates as well.
            var tileSize = tilePixelSize(engineType, level);
            return {
                spawn: declared,
                spawnX: pixel ? pixel.x : declared.x * tileSize,
                spawnY: pixel ? pixel.y : declared.y * tileSize
            };
        }
        if (pixel) {
            var size = tilePixelSize(engineType, level);
            return {
                spawn: { x: pixel.x / size, y: pixel.y / size },
                spawnX: pixel.x,
                spawnY: pixel.y
            };
        }
        return { spawn: null, spawnX: null, spawnY: null };
    }

    function resolveGoal(level) {
        var authoredGoal = clonePoint(level.goal);
        var authoredExit = clonePoint(level.exit) || clonePoint(level.mapExit) || clonePoint(level.exitPoint);
        var pixelExit = pointFromPair(level.exitX, level.exitY);
        var canonical = authoredGoal || authoredExit;
        if (!canonical && pixelExit) canonical = pixelExit;

        return {
            authoredGoal: authoredGoal,
            authoredExit: authoredExit,
            canonical: canonical,
            pixelExit: pixelExit
        };
    }

    function normalizeLevel(data, fallbackId, forcedEngineType) {
        if (!isPlainObject(data)) throw new TypeError('Level data must be a JSON object');
        var level = JSON.parse(JSON.stringify(data));
        var engineType = normalizeEngineType(forcedEngineType) || inferEngineType(level);

        level.schemaVersion = SCHEMA_VERSION;
        level.version = typeof level.version === 'string' && level.version ? level.version : CANONICAL_VERSION;
        level.id = typeof level.id === 'string' && level.id
            ? level.id
            : (typeof fallbackId === 'string' && fallbackId ? fallbackId : '');
        if (!level.name && isPlainObject(level.metadata) && level.metadata.name) {
            level.name = level.metadata.name;
        }
        if (!level.name) level.name = level.id || fallbackId || 'Untitled Level';
        level.engineType = engineType;
        level.type = engineType === 'iso-pixel' ? 'isometric' : engineType;

        var spawn = resolveSpawn(level, engineType);
        if (spawn.spawn) level.spawn = spawn.spawn;
        else delete level.spawn;
        if (spawn.spawnX !== null) {
            level.spawnX = spawn.spawnX;
            level.spawnY = spawn.spawnY;
        }

        var goalInfo = resolveGoal(level);
        if (goalInfo.canonical) {
            level.goal = goalInfo.canonical;
            level.exit = goalInfo.authoredExit || goalInfo.canonical;
            if (goalInfo.pixelExit) {
                level.exitX = goalInfo.pixelExit.x;
                level.exitY = goalInfo.pixelExit.y;
            }
        } else {
            delete level.goal;
            // Preserve an explicit authored `exit: null` (levels authored
            // without an exit yet); any other stale non-object exit alias is
            // dropped so a later normalize can never resurrect a null exit
            // alongside a real goal.
            if (level.exit !== null) delete level.exit;
            delete level.exitX;
            delete level.exitY;
        }

        var width = finiteNumber(level.width);
        var height = finiteNumber(level.height);
        if (width !== null) level.width = width;
        if (height !== null) level.height = height;
        return level;
    }

    function validateLevel(data) {
        var problems = [];
        if (!isPlainObject(data)) return ['Level must be a JSON object'];

        var engineType = normalizeEngineType(data.engineType || data.type);
        if (!data.engineType) problems.push('Level is missing engineType');
        else if (!engineType) problems.push(`Level has invalid engineType '${data.engineType}'`);
        if (!data.schemaVersion) problems.push('Level is missing schemaVersion');
        if (!data.id) problems.push('Level is missing id');
        if (!data.name) problems.push('Level is missing name');

        if (data.spawn === undefined && data.spawnX === undefined) {
            problems.push('Level is missing spawn');
        }
        if (!clonePoint(data.goal) && !clonePoint(data.exit) && !clonePoint(data.mapExit) && !clonePoint(data.exitPoint)) {
            problems.push('Level is missing goal/exit (cannot be completed)');
        }

        var width = finiteNumber(data.width);
        var height = finiteNumber(data.height);
        if (width === null || width <= 0) problems.push('Level width must be a positive number');
        if (height === null || height <= 0) problems.push('Level height must be a positive number');

        var spawn = clonePoint(data.spawn) || clonePoint(data.spawnPoint);
        var goal = clonePoint(data.goal) || clonePoint(data.exit) || clonePoint(data.mapExit) || clonePoint(data.exitPoint);
        if (spawn && width !== null && height !== null && (spawn.x < 0 || spawn.y < 0 || spawn.x >= width || spawn.y >= height)) {
            problems.push('Level spawn is outside level bounds');
        }
        if (goal && width !== null && height !== null && (goal.x < 0 || goal.y < 0 || goal.x >= width || goal.y >= height)) {
            problems.push('Level goal/exit is outside level bounds');
        }
        if (!Array.isArray(data.layers) && !Array.isArray(data.collision) && !Array.isArray(data.grid)) {
            problems.push('Level has no layers, collision, or grid data');
        }
        return problems;
    }

    return {
        SCHEMA_VERSION: SCHEMA_VERSION,
        CANONICAL_VERSION: CANONICAL_VERSION,
        VALID_ENGINE_TYPES: VALID_ENGINE_TYPES,
        TILE_PIXEL_SIZES: TILE_PIXEL_SIZES,
        isPlainObject: isPlainObject,
        normalizeEngineType: normalizeEngineType,
        inferEngineType: inferEngineType,
        tilePixelSize: tilePixelSize,
        normalizeLevel: normalizeLevel,
        validateLevel: validateLevel
    };
});
