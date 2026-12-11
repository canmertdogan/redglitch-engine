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

// --- Wave-2 CSP rollout: parametrized per-page invariants ---
// Each migrated page must have: no inline handlers, no executable inline
// script/style blocks, strict meta CSP, and every data-action="call:<fn>"
// resolving to a window global defined in one of its loaded scripts.
const MIGRATED_PAGES = [
    { page: 'campaign_editor.html', scripts: ['campaign_editor.js'] },
    { page: 'tools.html', scripts: ['tools-head.js', 'tools-automax.js', 'tools-kai.js', 'tools-kai-killswitch.js', 'js/Studio.js'] },
    { page: 'iso_editor.html', scripts: ['iso_editor.js', 'iso_layout.js'] },
    { page: 'algorithm_editor.html', scripts: ['editors/algorithm/index.js', 'editors/algorithm/AlgorithmStudio.js'] },
    { page: 'menu_editor.html', scripts: ['menu_editor.js'] },
    { page: 'editor.html', scripts: ['editor.js', 'editor_layout.js'] },
    // Wave-2 batch A
    { page: 'logic_editor.html', minCalls: 3, scripts: ['logic_editor.js'] },
    { page: 'item_editor.html', minCalls: 3, scripts: ['item_editor.js'] },
    { page: 'achievements_editor.html', minCalls: 3, scripts: ['achievements_editor.js'] },
    { page: 'input_editor.html', minCalls: 2, scripts: ['input_editor.js'] },
    { page: 'skill_editor.html', minCalls: 5, scripts: ['skill_editor.js'] },
    { page: 'fx_editor.html', minCalls: 5, scripts: ['fx_editor.js'] },
    { page: 'dialogue_editor.html', minCalls: 6, scripts: ['dialogue_editor.js'] },
    { page: 'campaign_browser.html', minCalls: 6, scripts: ['campaign_browser.js'] },
    { page: 'pixel_editor.html', minCalls: 9, scripts: ['pixel_editor.js'] },
    { page: 'character_editor.html', minCalls: 15, scripts: ['character_editor.js'] },
    { page: 'background_editor.html', minCalls: 15, scripts: ['background_editor.js'] },
    { page: 'quest_editor.html', minCalls: 13, scripts: ['quest_editor.js'] },
    { page: 'daw.html', minCalls: 1, scripts: ['daw.js'] },
    { page: 'index.html', scripts: ['index-terminal.js'], minCalls: 0 },
    { page: 'console.html', scripts: ['console.js'], minCalls: 0 },
    { page: 'iso_play.html', scripts: ['iso_play-a.js', 'iso_play-b.js'], minCalls: 0 },
    { page: 'splash.html', scripts: ['splash.js'], minCalls: 0 },
    { page: 'credits.html', scripts: ['credits.js'], minCalls: 0 },
    { page: 'campaign_launcher.html', scripts: ['campaign_launcher.js'], minCalls: 0 },
    { page: 'docs.html', scripts: ['docs.js'], minCalls: 0 },
];

function definedGlobals(files) {
    const names = new Set();
    const codes = files.map(f => fs.readFileSync(f, 'utf8'));
    for (const code of codes) {
        for (const m of code.matchAll(/window\.(\w+)\s*=/g)) names.add(m[1]);
        for (const m of code.matchAll(/function\s+(\w+)\s*\(/g)) names.add(m[1]);
        for (const m of code.matchAll(/(?:const|let|var)\s+(\w+)\s*=/g)) names.add(m[1]);
    }
    // Class methods (e.g. studio.save, editor.update): when any loaded
    // script publishes `window.<name> = new X()`, collect `<name>.<method>`
    // from class bodies across all loaded scripts (assignment and class
    // may live in different files; methods may be 2- or 4-space indented).
    const roots = new Set();
    for (const code of codes) {
        for (const m of code.matchAll(/window\.(\w+)\s*=\s*new\s+/g)) roots.add(m[1]);
    }
    for (const root of roots) {
        for (const code of codes) {
            for (const m of code.matchAll(/^\s{2,4}(?:async\s+)?(\w+)\s*\([^)]*\)\s*(?:\{|=)/gm)) names.add(root + '.' + m[1]);
            for (const m of code.matchAll(/^\s{2,4}(\w+)\s*=\s*(?:async\s*)?(?:function|\()/gm)) names.add(root + '.' + m[1]);
        }
    }
    return names;
}

for (const { page, scripts, minCalls } of MIGRATED_PAGES) {
    test(`${page}: CSP invariants (Wave-2 rollout)`, () => {
        const html = fs.readFileSync(path.join(ROOT, 'public', page), 'utf8');
        assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, `${page}: inline handler found`);
        for (const m of html.matchAll(/<script(\s[^>]*)?>/gi)) {
            const attrs = m[1] || '';
            assert.ok(/src\s*=/.test(attrs) || /type\s*=\s*["']importmap["']/.test(attrs),
                `${page}: inline script block: ${m[0]}`);
        }
        assert.doesNotMatch(html, /<style[\s>]/i, `${page}: inline <style> found`);
        const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/i);
        assert.ok(meta, `${page}: meta CSP missing`);
        assert.doesNotMatch(meta[1], /script-src[^;]*'unsafe-inline'/, `${page}: meta allows inline script`);
        assert.match(meta[1], /script-src[^;]*'self'/);

        const globals = definedGlobals(scripts.map(s => path.join(ROOT, 'public', s)));
        const calls = [...html.matchAll(/data-action="call:([^"|]+)(?:\|[^"]*)?"/g)].map(m => m[1]);
        assert.ok(calls.length >= (minCalls ?? 40), `${page}: expected >=${minCalls ?? 40} delegated calls, got ${calls.length}`);
        const SPECIALS = new Set(['hideToast', 'electronMinimize', 'electronMaximize', 'electronDevTools',
            'kaiToggleMode', 'kaiSetModel', 'toggleRightDevops', 'openToolById', 'openLauncher',
            'openCredits', 'openSettingsTool', 'openDocsTool', 'goDashboard', 'goTools', 'clickBtnClear',
            'clickBtnResize', 'clickBtnSaveAs', 'clickBtnSaveServer', 'clickShowCollision', 'clickFileInput',
            'clickShowGrid', 'resetZoomEditor', 'newMapConfirm', 'setFillRect', 'syncLightRadius',
            'syncLightIntensity', 'clearConsoleLog']);
        for (const fn of [...new Set(calls)]) {
            if (SPECIALS.has(fn)) continue; // handled by the page delegator's special table
            if (fn === 'window.close') continue; // native window method
            const key = fn.startsWith('window.') ? fn.slice('window.'.length) : fn;
            assert.ok(globals.has(key) || globals.has(fn), `${page}: no global definition for ${fn}`);
        }
    });
}

test('securityHeaders: strict script CSP covers every migrated page', () => {
    const { securityHeaders } = require(path.join(ROOT, 'server/middleware/logging.js'));
    const cspFor = (p) => {
        const headers = {};
        securityHeaders({ path: p }, { setHeader(n, v) { headers[n] = v; } }, () => {});
        return headers['Content-Security-Policy'] || '';
    };
    for (const { page } of MIGRATED_PAGES) {
        assert.doesNotMatch(cspFor('/' + page), /script-src[^;]*'unsafe-inline'/, `${page} header allows inline`);
    }
    assert.match(cspFor('/behavior_editor.html'), /script-src[^;]*'unsafe-inline'/, 'unmigrated pages keep default until extracted');
});
