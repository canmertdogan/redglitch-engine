const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs').promises;
const campaignsRouter = require('../campaigns');
const config = require('../../config');
const { request, createApp } = require('../../__tests__/helpers/route-test');
const {
  testProjectName, createTestProject, activateTestProject, resetActiveProject,
  cleanupTestProjects,
} = require('../../__tests__/helpers/setup');
const projectService = require('../../services/projectService');

test.beforeEach(resetActiveProject);
test.after(cleanupTestProjects);

test('POST /api/campaign — saves campaign flow definition', async () => {
  await cleanupTestProjects();
  const projectName = await createTestProject('camp_flow');
  activateTestProject('camp_flow');
  const app = createApp(campaignsRouter);

  const flow = { nodes: [{ id: 'start', type: 'dialogue', text: 'Hello' }] };
  const res = await request(app, 'POST', '/api/campaign', flow);
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);

  const defDir = path.join(projectService.getActiveProject(), 'dunyalar', 'definitions');
  const saved = JSON.parse(await fs.readFile(path.join(defDir, 'campaign.json'), 'utf8'));
  // Legacy definitions file is kept as a bare node array during deprecation.
  assert.equal(saved[0].id, 'start');
  // Canonical copy landed under campaigns/<id>.json.
  const canonical = JSON.parse(await fs.readFile(
    path.join(projectService.getActiveProject(), 'campaigns', 'main_campaign.json'), 'utf8'));
  assert.equal(canonical.schemaVersion, 2);
});

test('GET /api/campaigns — returns campaign list', async () => {
  await cleanupTestProjects();
  const projectName = await createTestProject('camp_list');
  activateTestProject('camp_list');

  const campaignsDir = path.join(projectService.getActiveProject(), 'campaigns');
  await fs.mkdir(campaignsDir, { recursive: true });
  await fs.writeFile(path.join(campaignsDir, 'test_campaign.json'), JSON.stringify({
    name: 'Test Campaign', description: 'A test', author: 'tester', version: '1.0.0', nodes: [],
  }));

  const app = createApp(campaignsRouter);
  const res = await request(app, 'GET', '/api/campaigns');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data));

  const found = res.data.find(c => c.name === 'Test Campaign');
  assert.ok(found, 'Expected Test Campaign in list');
  assert.equal(found.author, 'tester');
});

test('POST /api/campaigns/:name — saves a campaign', async () => {
  await cleanupTestProjects();
  const projectName = await createTestProject('camp_save');
  activateTestProject('camp_save');
  const app = createApp(campaignsRouter);

  const campaign = {
    name: 'My Campaign',
    description: 'Campaign description',
    nodes: [{ id: 'n1', type: 'level', levelId: 'level_1' }],
  };

  const res = await request(app, 'POST', '/api/campaigns/my_campaign', campaign);
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);

  const saved = JSON.parse(await fs.readFile(
    path.join(projectService.getActiveProject(), 'campaigns', 'my_campaign.json'), 'utf8',
  ));
  // Canonical form: top-level v1 fields move under metadata.
  assert.equal(saved.schemaVersion, 2);
  assert.equal(saved.metadata.name, 'My Campaign');
  assert.equal(saved.metadata.id, 'my_campaign');
});

test('DELETE /api/campaigns/:name — deletes a campaign', async () => {
  await cleanupTestProjects();
  const projectName = await createTestProject('camp_del');
  activateTestProject('camp_del');

  const campaignsDir = path.join(projectService.getActiveProject(), 'campaigns');
  await fs.mkdir(campaignsDir, { recursive: true });
  await fs.writeFile(path.join(campaignsDir, 'delete_me.json'), '{}');

  const app = createApp(campaignsRouter);
  const res = await request(app, 'DELETE', '/api/campaigns/delete_me');
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);

  const exists = await fs.access(path.join(campaignsDir, 'delete_me.json')).then(() => true).catch(() => false);
  assert.equal(exists, false);
});

test('POST /api/campaign-state/:username — saves campaign state', async () => {
  await cleanupTestProjects();
  const projectName = await createTestProject('camp_state');
  activateTestProject('camp_state');
  const app = createApp(campaignsRouter);

  const state = { currentNode: 'n1', completed: ['intro'], inventory: ['key'] };
  const res = await request(app, 'POST', '/api/campaign-state/testuser', state);
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);

  const saved = JSON.parse(await fs.readFile(
    path.join(projectService.getActiveProject(), 'data', 'saves', 'campaign_testuser.json'), 'utf8',
  ));
  assert.deepEqual(saved.completed, ['intro']);
});

test('GET /api/campaigns/:name — falls back to stock dir, returns canonical shape', async () => {
  // This test reads from data/campaigns/ (stock path) when active project is root
  const stockDir = path.join(config.ROOT_DIR, 'data', 'campaigns');
  await fs.mkdir(stockDir, { recursive: true });
  await fs.writeFile(path.join(stockDir, 'stock_test.json'), JSON.stringify({
    name: 'Stock Campaign', nodes: [{ id: 'n1', type: 'start' }],
  }));

  const app = createApp(campaignsRouter);
  const res = await request(app, 'GET', '/api/campaigns/stock_test');
  assert.equal(res.status, 200);
  assert.equal(res.data.schemaVersion, 2);
  assert.equal(res.data.metadata.name, 'Stock Campaign');
  assert.equal(res.data.metadata.id, 'stock_test');

  await fs.unlink(path.join(stockDir, 'stock_test.json')).catch(() => {});
});

test('POST /api/campaigns/:name — rejects invalid shape with problems', async () => {
  await cleanupTestProjects();
  await createTestProject('camp_bad');
  activateTestProject('camp_bad');
  const app = createApp(campaignsRouter);
  const res = await request(app, 'POST', '/api/campaigns/bad_shape', {
    nodes: [{ id: 'a', type: 'level', engineType: 'nope-engine' }],
  });
  assert.equal(res.status, 400);
  assert.ok(Array.isArray(res.data.problems) && res.data.problems.length > 0);
});

test('POST /api/campaigns/:name — legacy array body is migrated to canonical', async () => {
  await cleanupTestProjects();
  await createTestProject('camp_legacy');
  activateTestProject('camp_legacy');
  const app = createApp(campaignsRouter);
  const res = await request(app, 'POST', '/api/campaigns/legacy_camp', [
    { id: 's', type: 'start', next: 'v' },
    { id: 'v', type: 'variable', flag: 'n', value: '42' },
  ]);
  assert.equal(res.status, 200);
  const saved = JSON.parse(await fs.readFile(
    path.join(projectService.getActiveProject(), 'campaigns', 'legacy_camp.json'), 'utf8'));
  assert.equal(saved.schemaVersion, 2);
  assert.equal(saved.metadata.id, 'legacy_camp');
  assert.equal(saved.nodes[1].value, 42);
});

test('GET /api/campaigns/:name — corrupt JSON returns 500 INVALID_JSON (not 404)', async () => {
  await cleanupTestProjects();
  await createTestProject('camp_corrupt');
  activateTestProject('camp_corrupt');
  const dir = path.join(projectService.getActiveProject(), 'campaigns');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'broken.json'), '{not json');
  const app = createApp(campaignsRouter);
  const res = await request(app, 'GET', '/api/campaigns/broken');
  assert.equal(res.status, 500);
  assert.equal(res.data.code, 'INVALID_JSON');
});

test('DELETE /api/campaigns/:name — missing campaign returns 404', async () => {
  await cleanupTestProjects();
  await createTestProject('camp_del404');
  activateTestProject('camp_del404');
  const app = createApp(campaignsRouter);
  const res = await request(app, 'DELETE', '/api/campaigns/nope_missing');
  assert.equal(res.status, 404);
});

test('DELETE /api/campaign-state/:username — deletes state, then 404s', async () => {
  await cleanupTestProjects();
  await createTestProject('camp_state_del');
  activateTestProject('camp_state_del');
  const app = createApp(campaignsRouter);
  await request(app, 'POST', '/api/campaign-state/deluser', { currentNodeId: 'n1' });
  const del = await request(app, 'DELETE', '/api/campaign-state/deluser');
  assert.equal(del.status, 200);
  const gone = await request(app, 'DELETE', '/api/campaign-state/deluser');
  assert.equal(gone.status, 404);
  const bad = await request(app, 'POST', '/api/campaign-state/deluser', 'not-an-object');
  assert.equal(bad.status, 400);
});

test('GET /api/campaigns — template-prefixed files excluded, template-ish names kept', async () => {
  await cleanupTestProjects();
  await createTestProject('camp_tmpl');
  activateTestProject('camp_tmpl');
  const dir = path.join(projectService.getActiveProject(), 'campaigns');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'template_starter.json'), JSON.stringify({ name: 'T', nodes: [] }));
  await fs.writeFile(path.join(dir, 'my_template_adventure.json'), JSON.stringify({ name: 'Mine', nodes: [] }));
  const app = createApp(campaignsRouter);
  const res = await request(app, 'GET', '/api/campaigns');
  assert.equal(res.status, 200);
  const names = res.data.map(c => c.file);
  assert.ok(!names.includes('template_starter.json'));
  assert.ok(names.includes('my_template_adventure.json'));
});
