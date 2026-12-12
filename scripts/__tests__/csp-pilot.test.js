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
    // Wave-2 batch B
    { page: 'prefab_editor.html', scripts: ['prefab_editor.js'] },
    { page: 'behavior_editor.html', scripts: ['behavior_editor.js'] },
    { page: 'dashboard.html', scripts: ['js/Dashboard.js'] },
    { page: 'interactive_cutscene_editor.html', scripts: ['interactive_cutscene_editor.js'] },
    { page: 'enemy_editor.html', scripts: ['enemy_editor.js'] },
    { page: 'npc_editor.html', minCalls: 38, scripts: ['npc_editor.js'] },
    { page: 'platformer_editor.html', minCalls: 34, scripts: ['platformer_editor.js'] },
    { page: 'script_editor.html', minCalls: 33, scripts: ['script_editor.js'] },
    { page: 'editor3d.html', minCalls: 28, scripts: ['editor3d-inline.js'] },
    { page: 'localization_editor.html', minCalls: 20, scripts: ['localization_editor.js'] },
    { page: 'asset_manager.html', minCalls: 9, scripts: ['asset_manager.js'] },
    { page: 'shader_lab.html', minCalls: 16, scripts: ['shader_lab.js'] },
    { page: 'preferences.html', minCalls: 15, scripts: ['preferences.js'] },
    { page: 'slot_selection.html', minCalls: 13, scripts: ['slot_selection.js'] },
    { page: 'project_dashboard.html', minCalls: 9, scripts: ['project_dashboard.js'] },
    { page: 'launcher.html', minCalls: 7, scripts: ['js/Launcher.js'] },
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
    // Object-literal instances: `const Wizard = { selectEngine(...) {...} }`,
    // `const LogManager = { show: () => {...} }`. Body extraction is brittle
    // with nested literals, so collect both declaration styles file-wide and
    // cross-prefix (a slightly wider net; runtime resolution still governs).
    for (const code of codes) {
        const objs = [...code.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*\{/g)].map(m => m[1]);
        if (!objs.length) continue;
        const methods = new Set();
        for (const mm of code.matchAll(/^\s{4}(\w+)\s*:/gm)) methods.add(mm[1]);
        for (const mm of code.matchAll(/^\s{4}(?:async\s+)?(\w+)\s*\([^)]*\)\s*\{/gm)) methods.add(mm[1]);
        for (const obj of objs) for (const meth of methods) names.add(obj + '.' + meth);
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

        // Scan the page's declared scripts PLUS every <script src> the page
        // loads, so cross-file globals (smoothNavigate, refreshCommandCenter,
        // window.studio/editor instances) resolve like they do at runtime.
        const loaded = [...new Set([
            ...scripts,
            ...[...html.matchAll(/<script[^>]+src="([^"]+)"/gi)].map(m => m[1].replace(/^\//, '').split('?')[0]),
        ])].filter(s => !s.includes('://'));
        const globals = definedGlobals(loaded.map(s => path.join(ROOT, 'public', s)).filter(f => fs.existsSync(f)));
        const calls = [...html.matchAll(/data-action="call:([^"|]+)(?:\|[^"]*)?"/g)].map(m => m[1]);
        assert.ok(calls.length >= (minCalls ?? 40), `${page}: expected >=${minCalls ?? 40} delegated calls, got ${calls.length}`);
        const SPECIALS = new Set(['hideToast', 'electronMinimize', 'electronMaximize', 'electronDevTools',
            'kaiToggleMode', 'kaiSetModel', 'toggleRightDevops', 'openToolById', 'openLauncher',
            'openCredits', 'openSettingsTool', 'openDocsTool', 'goDashboard', 'goTools', 'clickBtnClear',
            'clickBtnResize', 'clickBtnSaveAs', 'clickBtnSaveServer', 'clickShowCollision', 'clickFileInput',
            'clickShowGrid', 'resetZoomEditor', 'newMapConfirm', 'setFillRect', 'syncLightRadius',
            'syncLightIntensity', 'clearConsoleLog', 'clickUpload', 'openMonacoSite', 'factoryResetPrefs',
            'reloadLocation', 'toggleKasLeft', 'toggleParentCollapsed', 'confirmNewPrefabOnEnter', 'electronMinimizeSafe',
            'electronMaximizeSafe', 'electronCloseSafe']);
        for (const fn of [...new Set(calls)]) {
            if (fn === 'toggleCollision' || fn.startsWith('setCollisionType_') || fn.startsWith('editor3dToggle_')
                || fn.startsWith('editor3d.')) continue; // batch-B delegator specials / optional-chain editor3d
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
    assert.doesNotMatch(cspFor('/dashboard.html'), /script-src[^;]*'unsafe-inline'/);
    assert.doesNotMatch(cspFor('/editor3d.html'), /script-src[^;]*'unsafe-inline'/);
    // Any page not in MIGRATED_PAGES keeps the permissive default.
    assert.match(cspFor('/unmigrated-nonexistent.html'), /script-src[^;]*'unsafe-inline'/, 'unmigrated pages keep default until extracted');
});

for (const page of ['editor3d.html', 'campaign_runtime.html']) {
    test(`${page} importmap hash matches its exact bytes (meta + header)`, () => {
        const crypto = require('node:crypto');
        const html = fs.readFileSync(path.join(ROOT, 'public', page), 'utf8');
        const m = html.match(/<script type="importmap">(.*?)<\/script>/s);
        assert.ok(m, `${page} importmap present`);
        const hash = `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`;
        const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/i);
        assert.ok(meta && meta[1].includes(hash), `meta CSP pins importmap hash ${hash}`);
        const { securityHeaders } = require(path.join(ROOT, 'server/middleware/logging.js'));
        const headers = {};
        securityHeaders({ path: '/' + page }, { setHeader(n, v) { headers[n] = v; } }, () => {});
        assert.ok((headers['Content-Security-Policy'] || '').includes(hash), 'header CSP pins importmap hash');
        assert.doesNotMatch((headers['Content-Security-Policy'] || '').match(/script-src[^;]*/)?.[0] || '', /'unsafe-inline'/,
            `${page} script-src must stay strict (hash only, no unsafe-inline)`);
    });
}

test('platformer_editor-b.js (ES module) loads with type="module"', () => {
    const html = fs.readFileSync(path.join(ROOT, 'public/platformer_editor.html'), 'utf8');
    assert.match(html, /<script type="module" src="platformer_editor-b\.js"><\/script>/,
        'platformer_editor-b.js uses import{} and must load as a module');
    const code = fs.readFileSync(path.join(ROOT, 'public/platformer_editor-b.js'), 'utf8');
    assert.match(code, /^\s*import\s/m, 'platformer_editor-b.js should still be an ES module');
});

test('generated dynamic controls do not interpolate values into inline handlers', () => {
    const files = [
        'behavior_editor.js',
        'daw.js',
        'slot_selection.js',
        'ai/ui/assistant-panel.js',
        'fps_editor/EntitySpawner.js',
        'platformer3d_editor/BlockTools.js',
        'interactive_cutscene_editor.js',
    ];
    for (const file of files) {
        const code = fs.readFileSync(path.join(ROOT, 'public', file), 'utf8');
        assert.doesNotMatch(code, /\bon[a-z]+\s*=\s*["'][^"']*?\$\{/i,
            `${file}: inline handler interpolates a value`);
        assert.doesNotMatch(code, /\bon[a-z]+\s*=\s*["'][^"']*?\b(?:varName|clip|groupName|key|name|k|n|step\.id|summary\.slotId)\b/i,
            `${file}: inline handler embeds a data value`);
    }
});
