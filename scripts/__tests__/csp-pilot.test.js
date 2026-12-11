const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = path.join(ROOT, 'public', 'campaign_runtime.html');
const html = fs.readFileSync(PAGE, 'utf8');

test('campaign_runtime.html: no inline event handlers', () => {
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*"/i, 'inline on* handler found');
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*'/i, 'inline on* handler found');
});

test('campaign_runtime.html: no executable inline script/style blocks', () => {
    // Every <script> must be external (src=) or the CSP-exempt importmap.
    for (const m of html.matchAll(/<script(\s[^>]*)?>/gi)) {
        const attrs = m[1] || '';
        assert.ok(/src\s*=/.test(attrs) || /type\s*=\s*["']importmap["']/.test(attrs),
            `inline script block without src: ${m[0]}`);
    }
    assert.doesNotMatch(html, /<style[\s>]/i, 'inline <style> block found');
    assert.match(html, /<script src="campaign_runtime\.js"><\/script>/);
    assert.match(html, /href="campaign_runtime\.css"/);
});

test('campaign_runtime.html: meta CSP matches server strict script policy', () => {
    const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/i);
    assert.ok(meta, 'meta CSP missing');
    assert.doesNotMatch(meta[1], /script-src[^;]*'unsafe-inline'/);
    assert.match(meta[1], /script-src[^;]*'self'/);
    assert.match(meta[1], /script-src[^;]*blob:/);
});

test('campaign_runtime.js: extracted handlers exported for GameHUD + delegation wired', () => {
    const js = fs.readFileSync(path.join(ROOT, 'public', 'campaign_runtime.js'), 'utf8');
    for (const fn of ['manualSave', 'returnToSlots', 'closeInventory', 'closePauseAndOpen', 'resetAchievementsProgress']) {
        assert.match(js, new RegExp(`window\\.${fn} = ${fn};`), `window.${fn} export missing`);
    }
    assert.match(js, /window\.resumeGame = resumeGame;/);
    assert.match(js, /window\.CAMPAIGN_RUNTIME_MODE = true;/);
    assert.match(js, /addEventListener\('click',/, 'delegated data-action listener missing');
    assert.match(js, /closest\('\[data-action\]'\)/, 'data-action delegation missing');
});

test('campaign_runtime.html: every data-action has a delegated case', () => {
    const js = fs.readFileSync(path.join(ROOT, 'public', 'campaign_runtime.js'), 'utf8');
    const actions = [...html.matchAll(/data-action="([^"]+)"/g)].map(m => m[1]);
    assert.ok(actions.length >= 12, `expected >=12 data-actions, got ${actions.length}`);
    for (const a of [...new Set(actions)]) {
        assert.ok(js.includes(`case '${a}'`), `no delegated case for data-action="${a}"`);
    }
});

test('build-game export manifest ships the extracted runtime assets', () => {
    const buildGame = fs.readFileSync(path.join(ROOT, 'build-game.js'), 'utf8');
    assert.match(buildGame, /'campaign_runtime\.js'/);
    assert.match(buildGame, /'campaign_runtime\.css'/);
});
