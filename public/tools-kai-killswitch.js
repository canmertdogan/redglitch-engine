// tools-kai-killswitch.js — extracted verbatim from tools.html (CSP Wave-2). No behavior change.

// AI Killswitch: reflect the real bridge/backend state on the toolbar button
// (off / connecting / online / thinking / offline) instead of a static ON/OFF label,
// and let it double as an abort button while a response is being generated.
(function setupAIKillswitch() {
    const btn = document.getElementById('parent-kai-mode-toggle');
    if (!btn) return;
    const icon = btn.querySelector('i');
    const label = btn.querySelector('span');

    const STATES = {
        off:        { icon: 'fas fa-brain',                label: 'AI: OFF',      title: 'AI Assistant is disabled. Click to enable.' },
        connecting: { icon: 'fas fa-circle-notch fa-spin',  label: 'AI: LINKING',  title: 'Connecting to the local AI backend...' },
        online:     { icon: 'fas fa-brain',                 label: 'AI: ON',       title: 'AI Assistant is active. Click to disable.' },
        thinking:   { icon: 'fas fa-stop',                  label: 'STOP',         title: 'AI is generating a response. Click to abort it.' },
        offline:    { icon: 'fas fa-plug-circle-xmark',     label: 'AI: NO LINK',  title: 'AI is enabled but the local backend is unreachable. Click to disable.' }
    };

    const modelSelect = document.getElementById('parent-kai-model-select');

    function setState(state) {
        const cfg = STATES[state] || STATES.off;
        btn.classList.remove('off', 'connecting', 'online', 'thinking', 'offline');
        btn.classList.add(state);
        if (icon) icon.className = cfg.icon;
        if (label) label.textContent = cfg.label;
        btn.title = cfg.title;
        // Can't swap the backend mid-generation.
        if (modelSelect) modelSelect.disabled = (state === 'thinking');
    }

    // Reflect whatever provider is already saved, without waiting for the Kai panel to load.
    if (modelSelect) {
        try {
            const saved = JSON.parse(localStorage.getItem('kai_settings') || '{}');
            if (saved.provider) modelSelect.value = saved.provider;
        } catch (_) {}
    }

    function attachBridgeHooks(irab) {
        if (!irab || irab.__killswitchHooked) return;
        irab.__killswitchHooked = true;
        const prevStateChange = irab.onStateChange;
        irab.onStateChange = (state) => {
            if (prevStateChange) prevStateChange(state);
            const s = String(state || '').toUpperCase();
            if (s === 'ONLINE' || s === 'IDLE') setState('online');
            else if (s === 'CONNECTING') setState('connecting');
            else if (s === 'OFFLINE') setState('offline');
            else if (s === 'THINKING') setState('thinking');
        };
    }

    // Wrap the bridge lifecycle so the button always reflects reality,
    // regardless of whether it was toggled from here or from the Kai panel itself.
    const rawEnsure = window.ensureIrabBridge;
    window.ensureIrabBridge = function (...args) {
        const hadBridge = !!window.irab;
        if (!hadBridge) setState('connecting');
        const result = rawEnsure ? rawEnsure.apply(this, args) : undefined;
        attachBridgeHooks(window.irab);
        // Reusing an already-connected bridge won't re-fire onopen/onStateChange,
        // so reflect its real current state immediately instead of showing a
        // "connecting" spinner that would otherwise never resolve.
        if (hadBridge && window.irab) setState(window.irab.isConnected ? 'online' : 'connecting');
        return result;
    };

    function syncState() {
        const rawAiEnabled = localStorage.getItem('kai_ai_enabled');
        const isEnabled = rawAiEnabled === 'true' || rawAiEnabled === 'easy';
        let currentProvider = 'openrouter';
        try {
            currentProvider = JSON.parse(localStorage.getItem('kai_settings') || '{}').provider || 'openrouter';
        } catch (_) {}

        if (!isEnabled) {
            setState('off');
        } else if (currentProvider !== 'native') {
            setState('online');
        } else if (window.irab) {
            attachBridgeHooks(window.irab);
            setState(window.irab.isConnected ? 'online' : 'connecting');
        } else {
            setState('connecting');
        }
    }

    if (window.KAI) window.KAI.syncStatus = syncState;

    const rawDestroy = window.destroyIrabBridge;
    window.destroyIrabBridge = function (...args) {
        if (rawDestroy) rawDestroy.apply(this, args);
        syncState();
    };

    syncState();
})();
