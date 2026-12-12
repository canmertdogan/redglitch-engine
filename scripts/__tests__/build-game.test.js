const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const buildSrc = fs.readFileSync(path.join(ROOT, 'build-game.js'), 'utf8');
const { GAME_SERVER_SOURCE } = require('../game-server-template');

test('build-game writes the campaign-parity server template', () => {
    assert.ok(buildSrc.includes("require('./scripts/game-server-template')"), 'imports template');
    assert.ok(buildSrc.includes('GAME_SERVER_SOURCE'), 'uses template source');
    assert.ok(buildSrc.includes("path.join(DIST_DIR, 'server.js')"), 'writes dist server.js');
});

test('build-game copies project campaigns/ into the export', () => {
    assert.ok(buildSrc.includes("'campaigns'"), 'references campaigns dir');
    assert.ok(buildSrc.includes("path.join(GAME_PUBLIC, 'campaigns')"), 'copies to public/campaigns');
});

test('template implements every campaign endpoint the runtime fetches', () => {
    const required = [
        '/api/campaigns', '/api/campaigns/list', '/api/campaigns/:name',
        '/api/campaign-state/:username', '/api/slots/:id', '/api/slots',
        '/api/skills', '/api/variables', '/api/achievements/:username',
        '/api/cutscenes/:id', '/api/projects/current', '/api/campaign',
        '/api/save/:u/:s',
    ];
    for (const route of required) {
        assert.ok(GAME_SERVER_SOURCE.includes(route), 'template missing ' + route);
    }
});

test('template keeps original /api/save behavior', () => {
    assert.ok(GAME_SERVER_SOURCE.includes('safeName(req.params.u)'));
    assert.ok(GAME_SERVER_SOURCE.includes('userDataPath'));
});
