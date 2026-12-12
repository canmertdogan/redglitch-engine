const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs').promises;
const projectService = require('../services/projectService');
const safeFs = require('../utils/safeFs');
const CampaignFormat = require('../../public/shared/CampaignFormat');

const MAX_CAMPAIGN_BYTES = 5 * 1024 * 1024;
const MAX_STATE_BYTES = 2 * 1024 * 1024;

function payloadTooLarge(res) {
    return res.status(413).json({ error: 'Payload too large' });
}
function bodySizeOk(body, maxBytes) {
    try { return JSON.stringify(body || {}).length <= maxBytes; } catch (e) { return false; }
}
/** Validate shape of a campaign to be saved. Returns problems[] (empty = ok). */
function validateSaveBody(body) {
    if (!body || typeof body !== 'object') return ['Request body must be a JSON object'];
    let normalized;
    try { normalized = CampaignFormat.normalizeCampaign(body); }
    catch (e) { console.error('[Campaigns] Campaign normalization failed:', e); return ['Invalid campaign data']; }
    return CampaignFormat.validateCampaignShape(normalized);
}
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

function safeParseJSON(raw, label) {
    try { return JSON.parse(raw); } catch (e) { const err = new Error(`Invalid JSON in ${label}`); err.code = 'INVALID_JSON'; throw err; }
}
function isSafeId(value) {
    return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

function normalizeCampaignFileName(rawName) {
    if (typeof rawName !== 'string') return null;
    const base = rawName.endsWith('.json') ? rawName.slice(0, -5) : rawName;
    if (!isSafeId(base)) return null;
    return `${base}.json`;
}

async function ensureDir(dir) {
    try {
        await fs.mkdir(dir, { recursive: true });
    } catch (e) {
        if (e.code !== 'EEXIST') console.error(`Error creating directory ${dir}:`, e);
    }
}

async function saveDefinition(filename, data) {
    const activeProject = projectService.getActiveProject();
    const isRoot = projectService.isRootProject();
    const targetDir = isRoot
        ? path.join(__dirname, '..', '..', 'public', 'dunyalar', 'definitions')
        : path.join(activeProject, 'dunyalar', 'definitions');
    
    const filePath = path.join(targetDir, filename);
    await ensureDir(path.dirname(filePath));
    await safeFs.safeWriteFullPath(targetDir, filePath, JSON.stringify(data, null, 2), 'utf8');
}

// DEPRECATED (one release): legacy save shim. Writes the canonical campaign
// to <project>/campaigns/<metadata.id||main_campaign>.json AND the legacy
// definitions file in canonical form. Prefer POST /api/campaigns/:name.
router.post('/campaign', async (req, res) => {
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request body' });
    if (!bodySizeOk(req.body, MAX_CAMPAIGN_BYTES)) return payloadTooLarge(res);
    let normalized;
    try { normalized = CampaignFormat.normalizeCampaign(req.body, 'main_campaign'); }
    catch (e) { console.error('[Campaigns] Invalid legacy campaign payload:', e); return res.status(400).json({ error: 'Invalid campaign data' }); }
    const problems = validateSaveBody(normalized);
    if (problems.length) return res.status(400).json({ error: 'Invalid campaign', problems });
    try {
        const fileName = normalizeCampaignFileName(normalized.metadata.id || 'main_campaign') || 'main_campaign.json';
        const activeProject = projectService.getActiveProject();
        const campaignsDir = path.join(activeProject, 'campaigns');
        await fs.mkdir(campaignsDir, { recursive: true });
        await safeFs.safeWriteFullPath(campaignsDir, path.join(campaignsDir, fileName), JSON.stringify(normalized, null, 2), 'utf8');
        // Legacy definitions file kept as a bare node array for old readers
        // (two formats may still be read during the deprecation window).
        await saveDefinition('campaign.json', normalized.nodes);
        res.json({ success: true, deprecated: true });
    } catch (err) {
        console.error('Failed to save campaign flow (legacy shim):', err);
        res.status(500).json({ error: 'Failed to save campaign flow' });
    }
});

// List all campaigns (simple list)
router.get('/campaigns/list', async (req, res) => {
    try {
        const activeProject = projectService.getActiveProject();
        const projectCampaignsDir = path.join(activeProject, 'campaigns');
        const stockCampaignsDir = path.join(__dirname, '..', '..', 'data', 'campaigns');
        
        await fs.mkdir(projectCampaignsDir, { recursive: true });
        
        let files = [];
        try {
            const projectFiles = await fs.readdir(projectCampaignsDir);
            files = files.concat(projectFiles);
        } catch (e) { /* ignore */ }
        
        try {
            const stockFiles = await fs.readdir(stockCampaignsDir);
            files = files.concat(stockFiles);
        } catch (e) { /* ignore */ }
        
        const uniqueFiles = [...new Set(files)];
        const campaigns = uniqueFiles.filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''));
        
        res.json({ campaigns });
    } catch (err) {
        console.error('Error listing campaigns:', err);
        res.status(500).json({ error: 'Failed to list campaigns' });
    }
});

// Get specific campaign
router.get('/campaigns/:name', async (req, res) => {
    try {
        const activeProject = projectService.getActiveProject();
        const name = normalizeCampaignFileName(req.params.name);
        if (!name) return res.status(400).json({ error: 'Invalid campaign name' });
        
        // Try project first
        let campaignFile = path.join(activeProject, 'campaigns', name);
        try {
            await fs.access(campaignFile);
        } catch (e) {
            // Try stock
            campaignFile = path.join(__dirname, '..', '..', 'data', 'campaigns', name);
        }
        
        const data = await fs.readFile(campaignFile, 'utf8');
        let parsed;
        try { parsed = safeParseJSON(data, 'campaign'); }
        catch (e) {
            console.error(`Error parsing campaign ${name}:`, e.message);
            return res.status(500).json({ error: 'Campaign file is corrupted (invalid JSON)', code: 'INVALID_JSON', file: name });
        }
        try {
            res.json(CampaignFormat.normalizeCampaign(parsed, name.replace(/\.json$/, '')));
        } catch (e) {
            console.error(`Error normalizing campaign ${name}:`, e.message);
            res.status(500).json({ error: 'Campaign file has an invalid shape', code: 'INVALID_SHAPE', file: name });
        }
    } catch (err) {
        if (err.code === 'ENOENT') return res.status(404).json({ error: 'Campaign not found' });
        console.error('Error loading campaign:', err);
        res.status(500).json({ error: 'Failed to load campaign' });
    }
});

// Save campaign (canonical schemaVersion 2; legacy shapes are migrated)
router.post('/campaigns/:name', async (req, res) => {
    try {
        const campaignName = normalizeCampaignFileName(req.params.name);
        if (!campaignName) return res.status(400).json({ error: 'Invalid campaign name' });
        if (!isPlainObject(req.body) && !Array.isArray(req.body)) return res.status(400).json({ error: 'Invalid request body' });
        if (!bodySizeOk(req.body, MAX_CAMPAIGN_BYTES)) return payloadTooLarge(res);

        let normalized;
        try { normalized = CampaignFormat.normalizeCampaign(req.body, campaignName.replace(/\.json$/, '')); }
        catch (e) { console.error('[Campaigns] Invalid legacy campaign payload:', e); return res.status(400).json({ error: 'Invalid campaign data' }); }
        const problems = CampaignFormat.validateCampaignShape(normalized);
        if (problems.length) return res.status(400).json({ error: 'Invalid campaign', problems });
        // File name wins for id so list/get/delete agree.
        normalized.metadata.id = campaignName.replace(/\.json$/, '');

        const activeProject = projectService.getActiveProject();
        const campaignsDir = path.join(activeProject, 'campaigns');
        await fs.mkdir(campaignsDir, { recursive: true });

        const campaignFile = path.join(campaignsDir, campaignName);
        await safeFs.safeWriteFullPath(campaignsDir, campaignFile, JSON.stringify(normalized, null, 2), 'utf8');

        console.log(`Campaign saved: ${campaignName}`);
        res.json({ success: true });
    } catch (err) {
        console.error('Error saving campaign:', err);
        res.status(500).json({ error: 'Failed to save campaign' });
    }
});

// Delete campaign
router.delete('/campaigns/:name', async (req, res) => {
    try {
        const campaignName = normalizeCampaignFileName(req.params.name);
        if (!campaignName) return res.status(400).json({ error: 'Invalid campaign name' });
        const activeProject = projectService.getActiveProject();
        const campaignFile = path.join(activeProject, 'campaigns', campaignName);
        try {
            await fs.unlink(campaignFile);
        } catch (e) {
            if (e.code === 'ENOENT') return res.status(404).json({ error: 'Campaign not found' });
            throw e;
        }
        console.log(`Campaign deleted: ${campaignName}`);
        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting campaign:', err);
        res.status(500).json({ error: 'Failed to delete campaign' });
    }
});

// Get campaign state for user
router.get('/campaign-state/:username', async (req, res) => {
    try {
        if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
        const activeProject = projectService.getActiveProject();
        const stateFile = path.join(activeProject, 'data', 'saves', `campaign_${req.params.username}.json`);
        const data = await fs.readFile(stateFile, 'utf8');
        res.json(safeParseJSON(data, 'campaign'))
    } catch (err) {
        if (err.code === 'ENOENT') {
            return res.json(null);
        }
        res.status(500).json({ error: 'Failed to read campaign state' });
    }
});

// Save campaign state for user
router.post('/campaign-state/:username', async (req, res) => {
    try {
        if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
        if (!isPlainObject(req.body)) return res.status(400).json({ error: 'Invalid request body' });
        if (!bodySizeOk(req.body, MAX_STATE_BYTES)) return payloadTooLarge(res);
        const activeProject = projectService.getActiveProject();
        const savesDir = path.join(activeProject, 'data', 'saves');
        await fs.mkdir(savesDir, { recursive: true });
        
        const stateFile = path.join(savesDir, `campaign_${req.params.username}.json`);
        await safeFs.safeWriteFullPath(savesDir, stateFile, JSON.stringify(req.body, null, 2), 'utf8');
        
        res.json({ success: true });
    } catch (err) {
        console.error('Error saving campaign state:', err);
        res.status(500).json({ error: 'Failed to save campaign state' });
    }
});

// Delete campaign state for user (real delete; launcher previously POSTed {})
router.delete('/campaign-state/:username', async (req, res) => {
    try {
        if (!isSafeId(req.params.username)) return res.status(400).json({ error: 'Invalid username' });
        const activeProject = projectService.getActiveProject();
        const stateFile = path.join(activeProject, 'data', 'saves', `campaign_${req.params.username}.json`);
        try {
            await fs.unlink(stateFile);
            res.json({ success: true });
        } catch (e) {
            if (e.code === 'ENOENT') return res.status(404).json({ error: 'Campaign state not found' });
            throw e;
        }
    } catch (err) {
        console.error('Error deleting campaign state:', err);
        res.status(500).json({ error: 'Failed to delete campaign state' });
    }
});

// Get campaigns with full metadata
router.get('/campaigns', async (req, res) => {
    try {
        const activeProject = projectService.getActiveProject();
        const projectCampaignsDir = path.join(activeProject, 'campaigns');
        const stockCampaignsDir = path.join(__dirname, '..', '..', 'data', 'campaigns');
        
        await fs.mkdir(projectCampaignsDir, { recursive: true });
        
        const campaignsMap = new Map(); // Use Map to deduplicate by filename

        const scanDir = async (dir, type) => {
             try {
                const files = await fs.readdir(dir);
                for (const file of files) {
                    if (file.endsWith('.json') && !file.startsWith('template')) {
                        try {
                            const filePath = path.join(dir, file);
                            const stat = await fs.stat(filePath);
                            if (stat.isDirectory()) continue;

                            const data = await fs.readFile(filePath, 'utf8');
                            const campaign = JSON.parse(data);
                            
                            // If not already added (Project overrides Stock)
                            if (!campaignsMap.has(file)) {
                                campaignsMap.set(file, {
                                    file: file,
                                    name: campaign.name || file.replace('.json', ''),
                                    description: campaign.description || '',
                                    author: campaign.author || 'Unknown',
                                    version: campaign.version || '1.0.0',
                                    nodeCount: (campaign.nodes || []).length,
                                    metadata: campaign.metadata || {},
                                    source: type
                                });
                            }
                        } catch (err) {
                            console.warn(`Failed to read campaign ${file}:`, err);
                        }
                    }
                }
             } catch (e) { /* ignore missing dir */ }
        };

        // Scan Project First (priority)
        await scanDir(projectCampaignsDir, 'project');
        // Scan Stock Second
        await scanDir(stockCampaignsDir, 'stock');
        
        res.json(Array.from(campaignsMap.values()));
    } catch (error) {
        console.error('Error getting campaigns:', error);
        res.status(500).json({ error: 'Failed to get campaigns' });
    }
});

module.exports = router;
// Additive export for in-process reuse by headless callers (e.g.
// projectvertex), which write directly under a known project path instead of
// going through projectService's stateful "active project" indirection.
module.exports.normalizeCampaignFileName = normalizeCampaignFileName;
