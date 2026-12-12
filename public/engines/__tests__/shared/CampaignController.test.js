const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function createSandbox() {
    const controllerCode = fs.readFileSync(
        path.join(__dirname, '..', '..', 'shared', 'CampaignController.js'), 'utf8');
    const sandbox = {
        console, setTimeout, setInterval, clearInterval, Promise,
        fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.InventorySystem = class {
        constructor() { this.items = []; this.added = []; }
        addItem(def, qty = 1) { this.added.push({ def, qty }); return true; }
        hasItem() { return false; }
        serialize() { return []; }
        deserialize() {}
    };
    sandbox.CampaignFormat = require('../../../shared/CampaignFormat.js');
    vm.createContext(sandbox);
    vm.runInContext(controllerCode + '; this.CampaignController = CampaignController;', sandbox);
    return sandbox;
}

function makeController(sandbox) {
    const cc = new sandbox.CampaignController();
    cc.username = 'tester';
    cc.saveCampaignState = async () => {};
    cc._endCampaign = () => { cc._ended = true; };
    return cc;
}

test('branch resolves variables store (not only globalFlags)', async () => {
    const cc = makeController(createSandbox());
    cc.campaignData = [
        { id: 's', type: 'start', next: 'chk' },
        { id: 'chk', type: 'branch', condition: 'hasKey', nextTrue: 'yes', nextFalse: 'no' },
        { id: 'yes', type: 'variable', flag: 'path', value: 'true', next: 'end' },
        { id: 'no', type: 'variable', flag: 'path', value: 'false', next: 'end' },
        { id: 'end', type: 'variable', flag: 'done', value: 'true' },
    ];
    cc.variables.hasKey = true;
    await cc.start();
    assert.equal(cc.variables.path, true);
    assert.equal(cc.globalFlags.path, true);
    assert.ok(cc.completedNodes.has('yes'));
    assert.ok(!cc.completedNodes.has('no'));
});

test('variable node preserves typed values (number/string/bool)', async () => {
    const cc = makeController(createSandbox());
    cc.campaignData = [
        { id: 's', type: 'start', next: 'v1' },
        { id: 'v1', type: 'variable', flag: 'gold', value: '250', next: 'v2' },
        { id: 'v2', type: 'variable', flag: 'name', value: 'hero', next: 'v3' },
        { id: 'v3', type: 'variable', flag: 'alive', value: 'true' },
    ];
    await cc.start();
    assert.equal(cc.variables.gold, 250);
    assert.equal(cc.variables.name, 'hero');
    assert.equal(cc.variables.alive, true);
    assert.equal(cc.globalFlags.alive, true);
    assert.equal(cc.globalFlags.gold, undefined);
});

test('reward honors quantity and credits gold without playerData', async () => {
    const cc = makeController(createSandbox());
    cc.campaignData = [
        { id: 's', type: 'start', next: 'r' },
        { id: 'r', type: 'reward', itemId: 'potion', quantity: 3, gold: 50, next: 'end' },
        { id: 'end', type: 'variable', flag: 'done', value: 'true' },
    ];
    cc.playerData = null;
    await cc.start();
    assert.equal(cc.inventorySystem.added.length, 1);
    assert.equal(cc.inventorySystem.added[0].qty, 3);
    assert.equal(cc.inventorySystem.added[0].def.id, 'potion');
    assert.equal(cc.playerData.gold, 50);
});

test('completion recorded on finish; level nodes complete on advance()', async () => {
    const cc = makeController(createSandbox());
    cc.campaignData = [
        { id: 's', type: 'start', next: 'lvl' },
        { id: 'lvl', type: 'level', engineType: 'rpg-topdown', levelId: 'l1', next: 'end' },
        { id: 'end', type: 'variable', flag: 'done', value: 'true' },
    ];
    cc.currentEngineType = 'rpg-topdown';
    cc.currentAdapter = { async loadLevel() {}, start() {}, getPlayerData() { return {}; }, onLevelComplete() {} };
    await cc.start();
    assert.ok(cc.completedNodes.has('s'));
    assert.ok(!cc.completedNodes.has('lvl'), 'level must not complete on entry');
    await cc.advance();
    assert.ok(cc.completedNodes.has('lvl'));
    assert.equal(cc.variables.done, true);
});

test('battle node spawns via adapter spawn API and continues', async () => {
    const cc = makeController(createSandbox());
    const spawned = [];
    cc.campaignData = [
        { id: 's', type: 'start', next: 'b' },
        { id: 'b', type: 'battle', enemies: ['goblin', 'orc'], next: 'end' },
        { id: 'end', type: 'variable', flag: 'done', value: 'true' },
    ];
    cc.currentAdapter = { engine: { spawnEnemy: (id) => spawned.push(id) } };
    await cc.processNode('b');
    assert.deepEqual(spawned, ['goblin', 'orc']);
    assert.equal(cc.variables.done, true);
    assert.ok(cc.completedNodes.has('b'));
});

test('legacy mini-game node hits the loud default case and flow continues', async () => {
    const cc = makeController(createSandbox());
    cc.campaignData = [
        { id: 's', type: 'start', next: 'm' },
        { id: 'm', type: 'mini-game', next: 'end' },
        { id: 'end', type: 'variable', flag: 'done', value: 'true' },
    ];
    await cc.processNode('m');
    assert.ok(cc.completedNodes.has('m'));
    assert.equal(cc.variables.done, true);
});

test('unknown node id fails loudly instead of throwing', async () => {
    const cc = makeController(createSandbox());
    cc.campaignData = [{ id: 's', type: 'start' }];
    assert.equal(await cc.processNode('does-not-exist'), false);
});

test('loadCampaign normalizes legacy array shape', async () => {
    const sandbox = createSandbox();
    sandbox.fetch = async () => ({
        ok: true, status: 200,
        json: async () => ([{ id: 's', type: 'start', next: 'v' }, { id: 'v', type: 'variable', flag: 'x', value: '5' }]),
    });
    const cc = makeController(sandbox);
    cc.loadCampaignState = async () => {};
    await cc.loadCampaign('legacy_camp');
    assert.equal(cc.campaignData.length, 2);
    assert.equal(cc.campaignData[1].value, 5);
});
