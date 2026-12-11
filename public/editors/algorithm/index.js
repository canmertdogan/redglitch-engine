import { AlgorithmStudio } from './AlgorithmStudio.js';
import { StudioBridge } from '../../ai/studio-bridge.js';

window.studio = new AlgorithmStudio();
const algorithmBridge = new StudioBridge('logic', window.RedglitchEventBus);
algorithmBridge.register({
    name: 'generate',
    description: 'Apply a validated node and wire patch to the current algorithm graph.',
    securityLevel: 'high-risk',
    parameters: {
        type: 'object',
        properties: {
            nodes: { type: 'array', items: { type: 'object' } },
            wires: { type: 'array', items: { type: 'object' } }
        },
        required: ['nodes', 'wires']
    },
    execute: async ({ nodes, wires }) => {
        window.studio.applyAIPatch(nodes, wires);
        return { changedResources: ['algorithm:current'], nodeCount: nodes.length, wireCount: wires.length };
    }
});

// --- CSP Wave-2: delegated actions (formerly inline on* handlers) ---
(function installCspDelegator() {
    const SPECIALS = {
        goDashboard: () => { window.location.href = 'dashboard.html'; },
        clickBtnClear: () => document.getElementById('btn-clear')?.click(),
        clickBtnResize: () => document.getElementById('btn-resize')?.click(),
        clickBtnSaveAs: () => document.getElementById('btn-save-as')?.click(),
        clickBtnSaveServer: () => document.getElementById('btn-save-server')?.click(),
        clickShowCollision: () => document.getElementById('show-collision')?.click(),
        clickShowGrid: () => document.getElementById('show-grid')?.click(),
        resetZoomEditor: () => { window.changeZoom?.(-99); window.changeZoom?.(1.0); },
        newMapConfirm: () => {
            if (confirm('New Map? Unsaved changes will be lost.')) {
                window.initMap?.(30, 20);
                if (window.editorState) window.editorState.currentFilename = null;
                window.updateFilenameDisplay?.('level1');
            }
        },
        setFillRect: (v) => { if (window.editorState) window.editorState.fillRect = v; },
        syncLightRadius: (v) => { const el = document.getElementById('light-radius-val'); if (el) el.textContent = v; },
        syncLightIntensity: (v) => { const el = document.getElementById('light-intensity-val'); if (el) el.textContent = v; },
        clearConsoleLog: () => { const el = document.getElementById('console-log'); if (el) el.innerHTML = ''; window.studio?.updateConsoleBadge?.(); },
    };
    function resolveFn(name) {
        if (name.startsWith('window.')) return window[name.slice(7)];
        if (name.includes('.')) return name.split('.').reduce((o, k) => (o == null ? undefined : o[k]), window);
        return window[name];
    }
    function exprVal(expr, el, event) {
        if (expr === 'this.value') return el.value;
        if (expr === 'this.checked') return el.checked;
        if (expr === 'this') return el;
        if (expr === 'event') return event;
        if (expr.startsWith('parseInt:')) return parseInt(exprVal(expr.slice(9), el, event), 10);
        return undefined;
    }
    function resolveCall(spec, el, event) {
        const bar = spec.indexOf('|');
        const fnName = bar >= 0 ? spec.slice(0, bar) : spec;
        const mod = bar >= 0 ? spec.slice(bar + 1) : null;
        let args = [];
        if (el.dataset.args) {
            try {
                args = JSON.parse(el.dataset.args).map(a => (a && typeof a === 'object' && '__expr__' in a) ? exprVal(a.__expr__, el, event) : a);
            } catch (err) { console.warn('[CSP] bad data-args', err); return; }
        } else if (el.dataset.arg !== undefined) {
            args = [/^-?\d+(\.\d+)?$/.test(el.dataset.arg) ? Number(el.dataset.arg) : el.dataset.arg];
        }
        if (mod && mod.startsWith('then:')) {
            const first = SPECIALS[fnName] || resolveFn(fnName);
            if (typeof first === 'function') first(...args);
            const second = resolveFn(mod.slice(5));
            if (typeof second === 'function') second();
            return;
        }
        if (mod === 'thenClose') {
            const fn = SPECIALS[fnName] || resolveFn(fnName);
            if (typeof fn === 'function') fn(...args);
            if (typeof window.closeAllDropdowns === 'function') window.closeAllDropdowns();
            return;
        }
        if (mod && mod !== 'args') args = [exprVal(mod, el, event)];
        const fn = SPECIALS[fnName] || resolveFn(fnName);
        if (typeof fn !== 'function') { console.warn('[CSP] handler not found:', fnName); return; }
        fn(...args);
    }
    ['click', 'change', 'input'].forEach((evName) => {
        document.addEventListener(evName, (e) => {
            const el = e.target.closest && e.target.closest('[data-action^="call:"]');
            if (!el) return;
            if (el.dataset.cspEvent && el.dataset.cspEvent !== 'on' + evName) return;
            resolveCall(el.dataset.action.slice(5), el, e);
        });
    });
})();
