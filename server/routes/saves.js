const express = require('express');
const path = require('path');
const fs = require('fs').promises;
const router = express.Router();
const projectService = require('../services/projectService');
const safeFs = require('../utils/safeFs');

function isSafeKey(value) {
    return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

function validateSaveParams(username, slot) {
    return isSafeKey(username) && isSafeKey(slot);
}

function parseStoredJSON(data, label) {
    try { return JSON.parse(data); } catch (e) {
        const err = new Error(`Invalid JSON in ${label}`);
        err.code = 'INVALID_JSON';
        throw err;
    }
}

async function preserveCorruptCopy(filePath) {
    try { await fs.copyFile(filePath, filePath + '.corrupt-' + Date.now()); } catch (_) {}
}

// GET save file
router.get('/save/:username/:slot', async (req, res) => {
    const { username, slot } = req.params;
    if (!validateSaveParams(username, slot)) return res.status(400).json({ error: 'Invalid save key' });
    const activeProject = projectService.getActiveProject();
    const filePath = path.join(activeProject, 'data', 'saves', `${username}_${slot}.json`);
    try {
        const data = await fs.readFile(filePath, 'utf8');
        try { res.json(parseStoredJSON(data, 'save')); }
        catch (e) { await preserveCorruptCopy(filePath); res.status(500).json({ error: 'Save file is corrupted', code: 'INVALID_JSON' }); }
    } catch (err) {
        if (err.code === 'ENOENT') res.status(404).json({ error: 'Save not found' });
        else res.status(500).json({ error: 'Failed to load save' });
    }
});

// POST save file
router.post('/save/:username/:slot', async (req, res) => {
    const { username, slot } = req.params;
    if (!validateSaveParams(username, slot)) return res.status(400).json({ error: 'Invalid save key' });
    const activeProject = projectService.getActiveProject();
    const filePath = path.join(activeProject, 'data', 'saves', `${username}_${slot}.json`);
    try {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await safeFs.safeWriteFullPath(activeProject, filePath, JSON.stringify(req.body, null, 2), 'utf8');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save game' });
    }
});

// GET profile
router.get('/profile/:username', async (req, res) => {
    const { username } = req.params;
    if (!isSafeKey(username)) return res.status(400).json({ error: 'Invalid username' });
    const activeProject = projectService.getActiveProject();
    const filePath = path.join(activeProject, 'data', 'profiles', `${username}.json`);
    try {
        const data = await fs.readFile(filePath, 'utf8');
        try { res.json(parseStoredJSON(data, 'profile')); }
        catch (e) { await preserveCorruptCopy(filePath); res.status(500).json({ error: 'Profile file is corrupted', code: 'INVALID_JSON' }); }
    } catch (err) {
        if (err.code === 'ENOENT') {
            // Return default profile instead of 404
            res.json({ hp: 100, mana: 50, stamina: 100, speed: 250 });
        } else {
            res.status(500).json({ error: 'Failed to load profile' });
        }
    }
});

// POST profile
router.post(['/profile/:username', '/profiles/:username'], async (req, res) => {
    const { username } = req.params;
    if (!isSafeKey(username)) return res.status(400).json({ error: 'Invalid username' });
    const activeProject = projectService.getActiveProject();
    const filePath = path.join(activeProject, 'data', 'profiles', `${username}.json`);
    try {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await safeFs.safeWriteFullPath(activeProject, filePath, JSON.stringify(req.body, null, 2), 'utf8');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save profile' });
    }
});

// GET achievements
router.get('/achievements/:username', async (req, res) => {
    const { username } = req.params;
    if (!isSafeKey(username)) return res.status(400).json({ error: 'Invalid username' });
    const activeProject = projectService.getActiveProject();
    const filePath = path.join(activeProject, 'data', 'achievements', `${username}.json`);
    try {
        const data = await fs.readFile(filePath, 'utf8');
        try { res.json(parseStoredJSON(data, 'achievements')); }
        catch (e) { await preserveCorruptCopy(filePath); res.status(500).json({ error: 'Achievements file is corrupted', code: 'INVALID_JSON' }); }
    } catch (err) {
        if (err.code === 'ENOENT') res.json({ unlocked: [] });
        else res.status(500).json({ error: 'Failed to load achievements' });
    }
});

// POST achievements
router.post('/achievements/:username', async (req, res) => {
    const { username } = req.params;
    if (!isSafeKey(username)) return res.status(400).json({ error: 'Invalid username' });
    const activeProject = projectService.getActiveProject();
    const filePath = path.join(activeProject, 'data', 'achievements', `${username}.json`);
    try {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await safeFs.safeWriteFullPath(activeProject, filePath, JSON.stringify(req.body, null, 2), 'utf8');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save achievements' });
    }
});

module.exports = router;
