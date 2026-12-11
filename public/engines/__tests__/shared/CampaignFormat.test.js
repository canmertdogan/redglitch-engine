const test = require('node:test');
const assert = require('node:assert/strict');
const CampaignFormat = require('../../../shared/CampaignFormat.js');

test('normalizeCampaign — bare array migrates to canonical', () => {
    const out = CampaignFormat.normalizeCampaign([{ id: 'a', type: 'start', next: 'b' }], 'my_camp');
    assert.equal(out.schemaVersion, 2);
    assert.equal(out.metadata.id, 'my_camp');
    assert.equal(out.nodes.length, 1);
    assert.equal(out.nodes[0].id, 'a');
});

test('normalizeCampaign — v1 object form lifts top-level fields', () => {
    const out = CampaignFormat.normalizeCampaign({ name: 'Old', description: 'd', nodes: [] }, 'x');
    assert.equal(out.metadata.name, 'Old');
    assert.equal(out.metadata.description, 'd');
    assert.equal(out.metadata.id, 'x');
});

test('normalizeCampaign — throws on garbage', () => {
    assert.throws(() => CampaignFormat.normalizeCampaign(42), TypeError);
    assert.throws(() => CampaignFormat.normalizeCampaign({ nope: 1 }), TypeError);
    assert.throws(() => CampaignFormat.normalizeCampaign(null), TypeError);
});

test('normalizeNode — variable value coercion keeps numbers/strings', () => {
    const n = (v) => CampaignFormat.normalizeNode({ id: 'v', type: 'variable', flag: 'f', value: v });
    assert.equal(n('true').value, true);
    assert.equal(n('false').value, false);
    assert.equal(n('0').value, false);
    assert.equal(n('42').value, 42);
    assert.equal(n('hello').value, 'hello');
    assert.equal(n(7).value, 7);
    assert.equal(n(true).value, true);
});

test('normalizeNode — reward quantity defaults and clamps', () => {
    const r = CampaignFormat.normalizeNode({ id: 'r', type: 'reward', itemId: 'potion' });
    assert.equal(r.quantity, 1);
    const r2 = CampaignFormat.normalizeNode({ id: 'r', type: 'reward', itemId: 'potion', quantity: '3' });
    assert.equal(r2.quantity, 3);
});

test('normalizeNode — string numbers coerced, defaults applied', () => {
    const n = CampaignFormat.normalizeNode({ id: 'w', type: 'wait', duration: '2' });
    assert.equal(n.duration, 2);
    const rnd = CampaignFormat.normalizeNode({ id: 'r', type: 'random' });
    assert.equal(rnd.chance, 50);
});

test('validateCampaignShape — flags duplicates, unknown types, bad engines', () => {
    const problems = CampaignFormat.validateCampaignShape({
        nodes: [
            { id: 'a', type: 'level', engineType: 'nope', levelId: 'l1' },
            { id: 'a', type: 'start' },
            { id: 'b', type: 'teleport' },
            { id: 'c', type: 'level' },
        ],
    });
    assert.ok(problems.some(p => p.includes('Duplicate')));
    assert.ok(problems.some(p => p.includes('invalid engineType')));
    assert.ok(problems.some(p => p.includes('unknown type')));
    assert.ok(problems.some(p => p.includes('missing levelId')));
});

test('validateCampaignShape — mini-game is no longer a known type (Wave-2 removal)', () => {
    assert.equal(CampaignFormat.UNWIRED_NODE_TYPES, undefined);
    assert.ok(!CampaignFormat.ALL_KNOWN_NODE_TYPES.includes('mini-game'));
    const problems = CampaignFormat.validateCampaignShape({
        nodes: [{ id: 'm', type: 'mini-game' }],
    });
    assert.ok(problems.some(p => p.includes('unknown type')), problems.join('; '));
});

test('validateCampaignShape — clean campaign passes', () => {
    const problems = CampaignFormat.validateCampaignShape({
        nodes: [
            { id: 's', type: 'start', next: 'l' },
            { id: 'l', type: 'level', engineType: 'unified-3d', mode: 'fps-3d', levelId: 'arena' },
        ],
    });
    assert.deepEqual(problems, []);
});
