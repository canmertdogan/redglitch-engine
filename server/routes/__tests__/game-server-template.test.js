const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const { GAME_SERVER_SOURCE } = require('../../../scripts/game-server-template');
const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;

let serverProc = null;
let tmpDir = null;

async function waitForServer(proc, timeoutMs = 15000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (proc.exitCode !== null) throw new Error(`exported server exited early with code ${proc.exitCode}`);
        try {
            const res = await fetch(`${BASE}/api/projects/current`);
            if (res.ok) return;
        } catch (e) { /* not up yet */ }
        await new Promise(r => setTimeout(r, 200));
    }
    throw new Error('exported server did not start in time');
}

async function api(method, p, body) {
    const res = await fetch(BASE + p, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = text; }
    return { status: res.status, data };
}

test.before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rg-game-export-'));
    const publicDir = path.join(tmpDir, 'public');
    fs.mkdirSync(path.join(publicDir, 'shared'), { recursive: true });
    fs.mkdirSync(path.join(publicDir, 'campaigns'), { recursive: true });
    fs.mkdirSync(path.join(publicDir, 'data', 'campaigns'), { recursive: true });
    fs.mkdirSync(path.join(publicDir, 'dunyalar', 'definitions', 'interactive_cutscenes'), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', '..', '..', 'public', 'shared', 'CampaignFormat.js'),
        path.join(publicDir, 'shared', 'CampaignFormat.js'));
    fs.writeFileSync(path.join(publicDir, 'dunyalar', 'definitions', 'skills.json'), JSON.stringify([{ id: 'fireball', name: 'Fireball' }]));
    fs.writeFileSync(path.join(publicDir, 'dunyalar', 'definitions', 'variables.json'), JSON.stringify([]));
    fs.writeFileSync(path.join(publicDir, 'dunyalar', 'definitions', 'campaign.json'), JSON.stringify([{ id: 's', type: 'start' }]));
    fs.writeFileSync(path.join(publicDir, 'dunyalar', 'definitions', 'interactive_cutscenes', 'intro.json'), JSON.stringify({ id: 'intro', scenes: [] }));
    fs.writeFileSync(path.join(publicDir, 'data', 'campaigns', 'stock_camp.json'), JSON.stringify({
        name: 'Stock', nodes: [{ id: 's', type: 'start', next: 'l' }, { id: 'l', type: 'level', engineType: 'rpg-topdown', levelId: 'lvl1' }],
    }));
    fs.writeFileSync(path.join(tmpDir, 'server.js'), GAME_SERVER_SOURCE);
    // The generated server requires express/cors: link the repo's node_modules.
    const repoModules = path.join(__dirname, '..', '..', '..', 'node_modules');
    try { fs.symlinkSync(repoModules, path.join(tmpDir, 'node_modules'), 'dir'); } catch (e) { /* may already exist */ }
    serverProc = spawn(process.execPath, ['server.js'], {
        cwd: tmpDir,
        env: { ...process.env, PORT: String(PORT) },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProc.stderr.on('data', d => process.stderr.write(`[export-server] ${d}`));
    await waitForServer(serverProc);
});

test.after(async () => {
    if (serverProc && serverProc.exitCode === null) {
        serverProc.kill('SIGTERM');
        await new Promise(r => setTimeout(r, 300));
        if (serverProc.exitCode === null) serverProc.kill('SIGKILL');
    }
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('exported server: campaign list/get/state/slots parity', async () => {
    const list = await api('GET', '/api/campaigns');
    assert.equal(list.status, 200);
    assert.ok(list.data.some(c => c.file === 'stock_camp.json'), 'stock campaign listed');

    const one = await api('GET', '/api/campaigns/stock_camp');
    assert.equal(one.status, 200);
    assert.equal(one.data.schemaVersion, 2);
    assert.equal(one.data.metadata.name, 'Stock');

    const missing = await api('GET', '/api/campaigns/nope_missing');
    assert.equal(missing.status, 404);

    const save = await api('POST', '/api/campaigns/my_camp', { nodes: [{ id: 's', type: 'start', next: 'v' }, { id: 'v', type: 'variable', flag: 'n', value: '42' }] });
    assert.equal(save.status, 200);
    const reread = await api('GET', '/api/campaigns/my_camp');
    assert.equal(reread.data.nodes[1].value, 42);

    const bad = await api('POST', '/api/campaigns/bad', { nodes: [{ id: 'a', type: 'level', engineType: 'nope' }] });
    assert.equal(bad.status, 400);
    assert.ok(Array.isArray(bad.data.problems));

    const statePost = await api('POST', '/api/campaign-state/tester', { campaignId: 'my_camp', currentNodeId: 'v' });
    assert.equal(statePost.status, 200);
    const stateGet = await api('GET', '/api/campaign-state/tester');
    assert.equal(stateGet.data.currentNodeId, 'v');
    const stateDel = await api('DELETE', '/api/campaign-state/tester');
    assert.equal(stateDel.status, 200);
    const stateGone = await api('GET', '/api/campaign-state/tester');
    assert.equal(stateGone.data, null);

    const slotPost = await api('POST', '/api/slots/2', { slotId: 2, isEmpty: false, campaign: { file: 'my_camp' } });
    assert.equal(slotPost.status, 200);
    const slotGet = await api('GET', '/api/slots/2');
    assert.equal(slotGet.data.campaign.file, 'my_camp');
    const slotBad = await api('GET', '/api/slots/9');
    assert.equal(slotBad.status, 400);
});

test('exported server: skills/variables/achievements/cutscenes + degrade stubs', async () => {
    const skills = await api('GET', '/api/skills');
    assert.equal(skills.status, 200);
    assert.equal(skills.data[0].id, 'fireball');

    const vars = await api('GET', '/api/variables');
    assert.equal(vars.status, 200);
    const varPost = await api('POST', '/api/variables', ['hasKey']);
    assert.equal(varPost.status, 200);

    const achPost = await api('POST', '/api/achievements/tester', { unlocked: ['explorer'] });
    assert.equal(achPost.status, 200);
    const achGet = await api('GET', '/api/achievements/tester');
    assert.deepEqual(achGet.data.unlocked, ['explorer']);

    const cut = await api('GET', '/api/cutscenes/intro');
    assert.equal(cut.status, 200);
    assert.equal(cut.data.id, 'intro');
    const cutMissing = await api('GET', '/api/cutscenes/nope');
    assert.equal(cutMissing.status, 404);

    const logic = await api('GET', '/api/logic/ast/whatever');
    assert.equal(logic.status, 404);
    const brain = await api('GET', '/api/brains/ast/whatever');
    assert.equal(brain.status, 404);

    const legacySave = await api('POST', '/api/save/tester/slot1', { hp: 5 });
    assert.equal(legacySave.status, 200);
    const legacyGet = await api('GET', '/api/save/tester/slot1');
    assert.deepEqual(legacyGet.data, { hp: 5 });
});
