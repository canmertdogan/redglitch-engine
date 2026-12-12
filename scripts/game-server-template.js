/**
 * GAME_SERVER_SOURCE - source of the minimal server written into every
 * exported game by build-game.js (dist/game/server.js).
 *
 * Parity contract: the exported runtime (campaign_runtime.html,
 * CampaignController, SlotManager, AchievementSystem, LogicSystem) assumes
 * the full studio server. This template implements the campaign-relevant
 * subset file-backed under the game's data dir so exported games run
 * campaigns offline. Keep in sync with server/routes/campaigns.js,
 * server/routes/slots.js and server/routes/gamedata.js (skills/variables).
 *
 * Storage layout (under userDataPath; Electron=userData/SaveData else ./saves):
 *   campaigns/<id>.json            canonical campaign definitions (bundled)
 *   saves/campaign_<user>.json     per-user campaign state
 *   saves/slots/slot_<n>.json      save slots 1-5
 *   achievements_<user>.json       { unlocked: [...] }
 * Definitions (skills/variables/cutscenes) are read from the bundled
 * public/dunyalar/definitions tree shipped with the export.
 */
const GAME_SERVER_SOURCE = String.raw`
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const app = express();
const PORT = process.env.PORT || 3000;
app.use(cors({ origin: ['http://localhost:3000', 'null'] }));
app.use(express.json({ limit: '50mb' }));
const isElectron = process.versions.hasOwnProperty('electron');
let userDataPath = isElectron ? path.join(require('electron').app.getPath('userData'), 'SaveData') : path.join(__dirname, 'saves');
if (!fs.existsSync(userDataPath)) fs.mkdirSync(userDataPath, { recursive: true });
const PUBLIC_DIR = path.join(__dirname, 'public');
const CAMPAIGNS_DIR = path.join(PUBLIC_DIR, 'campaigns');
const STOCK_CAMPAIGNS_DIR = path.join(PUBLIC_DIR, 'data', 'campaigns');
const STATE_DIR = path.join(userDataPath, 'saves');
const SLOTS_DIR = path.join(userDataPath, 'saves', 'slots');
[CAMPAIGNS_DIR, STATE_DIR, SLOTS_DIR].forEach(d => { try { fs.mkdirSync(d, { recursive: true }); } catch (e) {} });
let CampaignFormat = null;
try { CampaignFormat = require(path.join(PUBLIC_DIR, 'shared', 'CampaignFormat.js')); } catch (e) { CampaignFormat = null; }
const safeName = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, '');
const isSafeId = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]+$/.test(s);
function readJSONFile(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return undefined; } }
function writeJSONFile(f, data) { fs.writeFileSync(f, JSON.stringify(data, null, 2)); }
function campaignFileName(raw) {
    if (typeof raw !== 'string') return null;
    const base = raw.endsWith('.json') ? raw.slice(0, -5) : raw;
    return isSafeId(base) ? base + '.json' : null;
}
function normalizeCampaignData(data, fallbackId) {
    if (CampaignFormat && CampaignFormat.normalizeCampaign) {
        try { return CampaignFormat.normalizeCampaign(data, fallbackId); } catch (e) { return null; }
    }
    if (Array.isArray(data)) return { schemaVersion: 2, metadata: { id: fallbackId || 'main_campaign', name: 'Main Campaign', description: '', author: '', version: '1.0.0' }, nodes: data };
    if (data && typeof data === 'object' && Array.isArray(data.nodes)) return data;
    return null;
}
function findCampaignFile(name) {
    const primary = path.join(CAMPAIGNS_DIR, name);
    if (fs.existsSync(primary)) return primary;
    const stock = path.join(STOCK_CAMPAIGNS_DIR, name);
    return fs.existsSync(stock) ? stock : primary;
}
function scanCampaigns(dir, source, into) {
    let files = [];
    try { files = fs.readdirSync(dir); } catch (e) { return; }
    for (const file of files) {
        if (!file.endsWith('.json') || file.startsWith('template')) continue;
        if (into.has(file)) continue;
        const data = readJSONFile(path.join(dir, file));
        const norm = data ? normalizeCampaignData(data, file.replace(/\.json$/, '')) : null;
        if (!norm) continue;
        const meta = norm.metadata || {};
        into.set(file, {
            file,
            name: meta.name || norm.name || file.replace(/\.json$/, ''),
            description: meta.description || norm.description || '',
            author: meta.author || norm.author || 'Unknown',
            version: meta.version || norm.version || '1.0.0',
            nodeCount: (norm.nodes || []).length,
            metadata: norm.metadata || {},
            source
        });
    }
}
app.use(express.static(PUBLIC_DIR));
// --- Generic per-user saves (original behavior, unchanged) ---
app.get('/api/save/:u/:s', (req, res) => {
    const f = path.join(userDataPath, safeName(req.params.u) + '_' + safeName(req.params.s) + '.json');
    try {
        const raw = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
        let data = {};
        if (raw) { try { data = JSON.parse(raw); } catch (e) { data = {}; } }
        res.json(data);
    } catch (e) { console.error('[BuildServer] Failed to read save:', e); res.status(500).json({ error: 'Failed to read save' }); }
});
app.post('/api/save/:u/:s', (req, res) => {
    try {
        fs.writeFileSync(path.join(userDataPath, safeName(req.params.u) + '_' + safeName(req.params.s) + '.json'), JSON.stringify(req.body));
        res.json({ success: true });
    } catch (e) { console.error('[BuildServer] Failed to write save:', e); res.status(500).json({ error: 'Failed to write save' }); }
});
// --- Campaigns (parity with server/routes/campaigns.js) ---
app.get('/api/projects/current', (req, res) => {
    res.json({ success: true, name: 'ROOT', path: __dirname, isRoot: true });
});
app.get('/api/campaigns/list', (req, res) => {
    const map = new Map();
    scanCampaigns(CAMPAIGNS_DIR, 'project', map);
    scanCampaigns(STOCK_CAMPAIGNS_DIR, 'stock', map);
    res.json({ campaigns: Array.from(map.values()).map(c => c.file.replace(/\.json$/, '')) });
});
app.get('/api/campaigns', (req, res) => {
    const map = new Map();
    scanCampaigns(CAMPAIGNS_DIR, 'project', map);
    scanCampaigns(STOCK_CAMPAIGNS_DIR, 'stock', map);
    res.json(Array.from(map.values()));
});
app.get('/api/campaigns/:name', (req, res) => {
    const name = campaignFileName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid campaign name' });
    const f = findCampaignFile(name);
    if (!fs.existsSync(f)) return res.status(404).json({ error: 'Campaign not found' });
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { return res.status(500).json({ error: 'Campaign file is corrupted (invalid JSON)', code: 'INVALID_JSON', file: name }); }
    const norm = normalizeCampaignData(parsed, name.replace(/\.json$/, ''));
    if (!norm) return res.status(500).json({ error: 'Campaign file has an invalid shape', code: 'INVALID_SHAPE', file: name });
    res.json(norm);
});
app.post('/api/campaigns/:name', (req, res) => {
    const name = campaignFileName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid campaign name' });
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request body' });
    const norm = normalizeCampaignData(req.body, name.replace(/\.json$/, ''));
    if (!norm) return res.status(400).json({ error: 'Campaign data is missing a "nodes" array' });
    norm.metadata = norm.metadata || {};
    norm.metadata.id = name.replace(/\.json$/, '');
    if (CampaignFormat && CampaignFormat.validateCampaignShape) {
        const problems = CampaignFormat.validateCampaignShape(norm);
        if (problems.length) return res.status(400).json({ error: 'Invalid campaign', problems });
    }
    try { writeJSONFile(path.join(CAMPAIGNS_DIR, name), norm); res.json({ success: true }); }
    catch (e) { console.error('[BuildServer] Failed to save campaign:', e); res.status(500).json({ error: 'Failed to save campaign' }); }
});
app.delete('/api/campaigns/:name', (req, res) => {
    const name = campaignFileName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid campaign name' });
    const f = path.join(CAMPAIGNS_DIR, name);
    try { fs.unlinkSync(f); res.json({ success: true }); }
    catch (e) {
        if (e.code === 'ENOENT') return res.status(404).json({ error: 'Campaign not found' });
        res.status(500).json({ error: 'Failed to delete campaign' });
    }
});
app.post('/api/campaign', (req, res) => {
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request body' });
    const norm = normalizeCampaignData(req.body, 'main_campaign');
    if (!norm) return res.status(400).json({ error: 'Campaign data is missing a "nodes" array' });
    const id = (norm.metadata && norm.metadata.id) || 'main_campaign';
    const name = campaignFileName(id) || 'main_campaign.json';
    try {
        writeJSONFile(path.join(CAMPAIGNS_DIR, name), norm);
        writeJSONFile(path.join(PUBLIC_DIR, 'dunyalar', 'definitions', 'campaign.json'), norm.nodes);
        res.json({ success: true, deprecated: true });
    } catch (e) { res.status(500).json({ error: 'Failed to save campaign flow' }); }
});
// --- Campaign state (parity with server/routes/campaigns.js) ---
app.get('/api/campaign-state/:username', (req, res) => {
    if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
    const f = path.join(STATE_DIR, 'campaign_' + req.params.username + '.json');
    if (!fs.existsSync(f)) return res.json(null);
    const data = readJSONFile(f);
    if (data === undefined) return res.status(500).json({ error: 'Failed to read campaign state' });
    res.json(data);
});
app.post('/api/campaign-state/:username', (req, res) => {
    if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Invalid request body' });
    try { writeJSONFile(path.join(STATE_DIR, 'campaign_' + req.params.username + '.json'), req.body); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: 'Failed to save campaign state' }); }
});
app.delete('/api/campaign-state/:username', (req, res) => {
    if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
    try { fs.unlinkSync(path.join(STATE_DIR, 'campaign_' + req.params.username + '.json')); res.json({ success: true }); }
    catch (e) {
        if (e.code === 'ENOENT') return res.status(404).json({ error: 'Campaign state not found' });
        res.status(500).json({ error: 'Failed to delete campaign state' });
    }
});
// --- Save slots (parity with server/routes/slots.js) ---
function validSlotId(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 5) { res.status(400).json({ error: 'Invalid slot ID' }); return null; }
    return id;
}
app.get('/api/slots', (req, res) => {
    const slots = [];
    for (let i = 1; i <= 5; i++) {
        const f = path.join(SLOTS_DIR, 'slot_' + i + '.json');
        if (!fs.existsSync(f)) { slots.push({ slotId: i, isEmpty: true, campaign: null, player: null, metadata: null }); continue; }
        const data = readJSONFile(f);
        if (data === undefined) return res.status(500).json({ error: 'Failed to get slots' });
        slots.push(data);
    }
    res.json(slots);
});
app.get('/api/slots/:id', (req, res) => {
    const id = validSlotId(req, res); if (id === null) return;
    const f = path.join(SLOTS_DIR, 'slot_' + id + '.json');
    if (!fs.existsSync(f)) return res.json({ slotId: id, isEmpty: true, campaign: null, player: null, metadata: null });
    const data = readJSONFile(f);
    if (data === undefined) { try { fs.copyFileSync(f, f + '.corrupt-' + Date.now()); } catch (e) {} return res.status(500).json({ error: 'Slot data is corrupted' }); }
    res.json(data);
});
app.post('/api/slots/:id', (req, res) => {
    const id = validSlotId(req, res); if (id === null) return;
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid slot data' });
    try { writeJSONFile(path.join(SLOTS_DIR, 'slot_' + id + '.json'), req.body); res.json({ success: true, slotId: id }); }
    catch (e) { res.status(500).json({ error: 'Failed to save slot' }); }
});
app.delete('/api/slots/:id', (req, res) => {
    const id = validSlotId(req, res); if (id === null) return;
    try { fs.unlinkSync(path.join(SLOTS_DIR, 'slot_' + id + '.json')); } catch (e) {}
    res.json({ success: true, slotId: id });
});
// --- Definitions used by the campaign runtime (bundled files) ---
function definitionFile(name) { return path.join(PUBLIC_DIR, 'dunyalar', 'definitions', name); }
app.get('/api/skills', (req, res) => {
    const data = readJSONFile(definitionFile('skills.json'));
    res.json(Array.isArray(data) ? data : []);
});
app.get('/api/variables', (req, res) => {
    const data = readJSONFile(definitionFile('variables.json'));
    res.json(data === undefined ? [] : data);
});
app.post('/api/variables', (req, res) => {
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request body' });
    try { writeJSONFile(definitionFile('variables.json'), req.body); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: 'Failed to save variables' }); }
});
app.get('/api/achievements/:username', (req, res) => {
    if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
    const f = path.join(userDataPath, 'achievements_' + req.params.username + '.json');
    const data = readJSONFile(f);
    res.json(data && Array.isArray(data.unlocked) ? data : { unlocked: [] });
});
app.post('/api/achievements/:username', (req, res) => {
    if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request body' });
    try { writeJSONFile(path.join(userDataPath, 'achievements_' + req.params.username + '.json'), { unlocked: Array.isArray(req.body.unlocked) ? req.body.unlocked : [] }); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: 'Failed to save achievements' }); }
});
app.get('/api/cutscenes/:id', (req, res) => {
    if (!isSafeId(req.params.id)) return res.status(400).json({ error: 'Invalid cutscene id' });
    const f = path.join(PUBLIC_DIR, 'dunyalar', 'definitions', 'interactive_cutscenes', req.params.id + '.json');
    const data = readJSONFile(f);
    if (data === undefined) return res.status(404).json({ error: 'Cutscene not found' });
    res.json(data);
});
// --- Graceful-degrade stubs: LogicSystem calls these and handles null/404 ---
app.get('/api/logic/ast/:name', (req, res) => res.status(404).json({ error: 'Not available in exported game' }));
app.get('/api/logic/:name', (req, res) => res.status(404).json({ error: 'Not available in exported game' }));
app.get('/api/logic/js/:name', (req, res) => res.status(404).json({ error: 'Not available in exported game' }));
app.get('/api/brains/ast/:name', (req, res) => res.status(404).json({ error: 'Not available in exported game' }));
// Loopback only, like the studio server: exported games are played locally.
app.listen(PORT, '127.0.0.1', () => console.log('Game running on ' + PORT));
`;

module.exports = { GAME_SERVER_SOURCE };
