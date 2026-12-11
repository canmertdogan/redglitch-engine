/**
 * CampaignFormat - Canonical campaign schema (schemaVersion 2) + normalization.
 * See docs/campaign/CAMPAIGN_CONTRACT.md for the node/field registry.
 * Canonical: { schemaVersion: 2, metadata:{...}, nodes:[...] }
 * Legacy (read-migrated, never written): bare node array, or v1 {name,description,nodes}.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (typeof globalThis !== 'undefined') globalThis.CampaignFormat = api;
})(this, function () {
    'use strict';
    var SCHEMA_VERSION = 2;
    var RUNTIME_NODE_TYPES = ['start','level','branch','if-statement','reward','variable','dialogue','cutscene','wait','random','quest','battle'];
    var EDITOR_NODE_TYPES = ['group','comment','note'];
    var SUGAR_NODE_TYPES = ['hub','exploration','challenge-mode','boss-rush'];
    // 'mini-game' was removed in Wave-2 (no runtime host ever shipped):
    // it is deliberately NOT known here, so legacy nodes fail shape
    // validation as unknown types instead of passing as reserved-but-dead.
    var ALL_KNOWN_NODE_TYPES = RUNTIME_NODE_TYPES.concat(EDITOR_NODE_TYPES, SUGAR_NODE_TYPES);
    var VALID_ENGINE_TYPES = ['rpg-topdown','iso-pixel','platformer-2d','unified-3d','topdown-3d','fps-3d','platformer-3d'];
    var VALID_3D_MODES = ['fps-3d','topdown-3d','platformer-3d'];
    function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
    function coerceVariableValue(value) {
        if (typeof value === 'boolean' || typeof value === 'number') return value;
        if (value === null || value === undefined) return false;
        var s = String(value).trim(); var lower = s.toLowerCase();
        if (lower === 'true' || lower === '1') return true;
        if (lower === 'false' || lower === '0' || lower === '') return false;
        var num = Number(s);
        if (!Number.isNaN(num) && s !== '') return num;
        return s;
    }
    function defaultMetadata(id) {
        return { id: id || 'main_campaign', name: 'Main Campaign', description: '', author: '', version: '1.0.0' };
    }
    function normalizeNode(node) {
        if (!isPlainObject(node)) return { id: '', type: 'unknown' };
        var n = JSON.parse(JSON.stringify(node));
        if (n.id !== undefined && n.id !== null) n.id = String(n.id);
        if (n.type !== undefined && n.type !== null) n.type = String(n.type);
        if (typeof n.x === 'number' && Number.isFinite(n.x)) n.x = Math.round(n.x);
        if (typeof n.y === 'number' && Number.isFinite(n.y)) n.y = Math.round(n.y);
        ['duration','chance','quantity','gold','timeLimit','scoreTarget'].forEach(function (k) {
            if (typeof n[k] === 'string' && n[k].trim() !== '' && !Number.isNaN(Number(n[k]))) n[k] = Number(n[k]);
        });
        if (n.type === 'variable' && 'value' in n) n.value = coerceVariableValue(n.value);
        if (n.type === 'reward') {
            if (n.quantity === undefined) n.quantity = 1;
            if (typeof n.quantity === 'number') n.quantity = Math.max(1, Math.floor(n.quantity));
        }
        if (n.type === 'random' && (n.chance === undefined || n.chance === null)) n.chance = 50;
        if (n.type === 'wait' && (n.duration === undefined || n.duration === null)) n.duration = 1;
        return n;
    }

    function normalizeCampaign(data, fallbackId) {
        if (Array.isArray(data)) {
            return { schemaVersion: SCHEMA_VERSION, metadata: defaultMetadata(fallbackId), nodes: data.map(normalizeNode) };
        }
        if (!isPlainObject(data)) throw new TypeError('Campaign data must be an object or a node array');
        if (!Array.isArray(data.nodes)) throw new TypeError('Campaign data is missing a "nodes" array');
        var meta = {};
        if (isPlainObject(data.metadata)) Object.assign(meta, data.metadata);
        ['name','description','author','version','project','id'].forEach(function (k) {
            if (meta[k] === undefined && data[k] !== undefined) meta[k] = data[k];
        });
        if (!meta.id && fallbackId) meta.id = fallbackId;
        if (!meta.name) meta.name = meta.id || fallbackId || 'Unnamed Campaign';
        if (!meta.description) meta.description = '';
        if (!meta.author) meta.author = '';
        if (!meta.version) meta.version = '1.0.0';
        return { schemaVersion: SCHEMA_VERSION, metadata: meta, nodes: data.nodes.map(normalizeNode) };
    }
    function validateCampaignShape(campaign) {
        var problems = [];
        if (!isPlainObject(campaign)) return ['Campaign must be an object'];
        if (!Array.isArray(campaign.nodes)) return ['Campaign "nodes" must be an array'];
        var seen = new Set();
        campaign.nodes.forEach(function (n, i) {
            var label = n && n.id ? "Node '" + n.id + "'" : 'Node at index ' + i;
            if (!n || !n.id) { problems.push(label + " is missing 'id'"); return; }
            if (seen.has(n.id)) problems.push("Duplicate node id '" + n.id + "'");
            seen.add(n.id);
            if (!n.type) { problems.push(label + " is missing 'type'"); return; }
            if (ALL_KNOWN_NODE_TYPES.indexOf(n.type) === -1) problems.push(label + " has unknown type '" + n.type + "'");
            if (n.type === 'level') {
                if (n.engineType && VALID_ENGINE_TYPES.indexOf(n.engineType) === -1) problems.push(label + " has invalid engineType '" + n.engineType + "'");
                if (n.engineType === 'unified-3d' && n.mode && VALID_3D_MODES.indexOf(n.mode) === -1) problems.push(label + " has invalid unified-3d mode '" + n.mode + "'");
                if (!n.levelId && !n.levelPath) problems.push(label + ' is missing levelId/levelPath');
            }
            if (n.type === 'random' && typeof n.chance === 'number' && (n.chance < 0 || n.chance > 100)) problems.push(label + ' chance must be 0-100');
        });
        return problems;
    }
    return {
        SCHEMA_VERSION: SCHEMA_VERSION,
        RUNTIME_NODE_TYPES: RUNTIME_NODE_TYPES,
        EDITOR_NODE_TYPES: EDITOR_NODE_TYPES,
        SUGAR_NODE_TYPES: SUGAR_NODE_TYPES,
        ALL_KNOWN_NODE_TYPES: ALL_KNOWN_NODE_TYPES,
        VALID_ENGINE_TYPES: VALID_ENGINE_TYPES,
        VALID_3D_MODES: VALID_3D_MODES,
        isPlainObject: isPlainObject,
        coerceVariableValue: coerceVariableValue,
        normalizeCampaign: normalizeCampaign,
        normalizeNode: normalizeNode,
        validateCampaignShape: validateCampaignShape
    };
});
