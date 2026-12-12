const config = require('../config');

// Pages migrated off inline script/handlers (CSP pilot). Their script-src
// drops 'unsafe-inline'; every other page keeps the permissive default
// until it is extracted the same way. Keep this list + the page <meta> in
// sync — scripts/__tests__/csp-pilot.test.js guards both.
const STRICT_SCRIPT_CSP_PAGES = new Set([
    '/campaign_runtime.html', '/campaign_editor.html', '/tools.html', '/iso_editor.html',
    '/algorithm_editor.html', '/menu_editor.html', '/editor.html',
    // Wave-2 batch A (small/simple pages + extraction-only pages)
    '/logic_editor.html', '/item_editor.html', '/achievements_editor.html', '/input_editor.html',
    '/skill_editor.html', '/fx_editor.html', '/dialogue_editor.html', '/campaign_browser.html',
    '/pixel_editor.html', '/character_editor.html', '/background_editor.html', '/quest_editor.html',
    '/daw.html', '/index.html', '/console.html', '/iso_play.html', '/splash.html',
    '/credits.html', '/campaign_launcher.html', '/docs.html',
    // Wave-2 batch B (heavy editors)
    '/prefab_editor.html', '/behavior_editor.html', '/dashboard.html',
    '/interactive_cutscene_editor.html', '/enemy_editor.html', '/npc_editor.html',
    '/platformer_editor.html', '/script_editor.html', '/editor3d.html',
    '/localization_editor.html', '/asset_manager.html', '/shader_lab.html',
    '/preferences.html', '/slot_selection.html', '/project_dashboard.html', '/launcher.html',
]);
const STRICT_SCRIPT_CSP =
    "default-src 'self'; script-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: https: http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*; worker-src 'self' blob:";
// editor3d + campaign_runtime keep an inline importmap (bare specifiers).
// Their exact bytes are pinned by hash — any edit to an importmap must
// recompute its hash (scripts/__tests__/csp-pilot.test.js does).
const IMPORTMAP_HASH_BY_PAGE = new Map([
    ['/editor3d.html', "'sha256-aDk+E5JRRlo7HMc0wEdm+3DC/HNs+T8EcFGU6d+PM5s='"],
    ['/campaign_runtime.html', "'sha256-Jx1ejgxot5Klgl3PqBemKvZK0YsbwVu3NPxx8+41dCw='"],
]);
function strictCspWithHash(hash) {
    return STRICT_SCRIPT_CSP.replace("script-src 'self' blob:;", `script-src 'self' blob: ${hash};`);
}

function securityHeaders(req, res, next) {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const pathOnly = String((req && req.path) || '').split('?')[0];
    const importmapHash = IMPORTMAP_HASH_BY_PAGE.get(pathOnly);
    const csp = importmapHash
        ? strictCspWithHash(importmapHash)
        : STRICT_SCRIPT_CSP_PAGES.has(pathOnly)
            ? STRICT_SCRIPT_CSP
            : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: https: http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*; worker-src 'self' blob:";
    res.setHeader('Content-Security-Policy', csp);
    next();
}

function requestLogger(req, res, next) {
    if (config.LOG_REQUESTS) {
        const noisyEndpoints = [
            '/api/system/stats',
            '/api/projects/current',
            '/api/ai/metrics'
        ];
        
        if (!noisyEndpoints.includes(req.path)) {
            const now = new Date();
            const time = now.toLocaleTimeString('en-US', { hour12: false });
            console.log(`[${time}] ${req.method} ${req.path}`);
        }
    }
    next();
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function hostnameFromHostHeader(rawHost) {
    const value = String(rawHost || '').trim();
    if (!value) return '';
    if (value.startsWith('[')) {
        const end = value.indexOf(']');
        return end === -1 ? value.toLowerCase() : value.slice(0, end + 1).toLowerCase();
    }
    return value.split(':')[0].toLowerCase();
}

function isLoopbackHostname(hostname) {
    return LOOPBACK_HOSTS.has(String(hostname || '').toLowerCase());
}

/**
 * Shared browser-origin policy for HTTP mutations, the state-changing
 * build SSE GET, and WebSocket handshakes.
 *
 * - Missing Origin/Referer is trusted only for non-browser local tooling
 *   (Electron debug, curl, in-process tests). Browsers always send an
 *   Origin on cross-origin mutations and WebSocket handshakes.
 * - The opaque serialized Origin `null` (file://, sandboxed iframes,
 *   data: documents) is never trusted.
 * - Present origins/referrers must be http(s) loopback on any port.
 */
function isAllowedLoopbackOrigin(headers = {}) {
    const origin = headers.origin || headers.referer || '';
    if (!origin) return true;
    if (origin === 'null') return false;
    try {
        const url = new URL(origin);
        return (url.protocol === 'http:' || url.protocol === 'https:') && isLoopbackHostname(url.hostname);
    } catch {
        return false;
    }
}

function hasLoopbackHost(headers = {}) {
    const host = hostnameFromHostHeader(headers.host || '');
    return !host || isLoopbackHostname(host);
}

function stateMutationGuard(req, res, next) {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        return next();
    }

    // Defence-in-depth against DNS rebinding: Host header must be loopback.
    // A missing Host is only possible for non-browser local tooling; any
    // supplied non-loopback Host (including DNS-rebinding names) is rejected.
    if (!hasLoopbackHost(req.headers)) {
        return res.status(403).json({
            error: 'Forbidden',
            details: 'State mutation is only allowed to a loopback host.'
        });
    }

    if (!isAllowedLoopbackOrigin(req.headers)) {
        return res.status(403).json({
            error: 'Forbidden',
            details: 'State mutation is not allowed from this origin.'
        });
    }

    next();
}

function sendInternalError(res, context, err) {
    const correlationId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    console.error(`[${context}] Error ${correlationId}:`, err && err.stack ? err.stack : err);
    return res.status(500).json({ error: 'Internal Server Error', correlationId });
}

module.exports = {
    securityHeaders,
    requestLogger,
    stateMutationGuard,
    isAllowedLoopbackOrigin,
    hasLoopbackHost,
    hostnameFromHostHeader,
    sendInternalError,
};
