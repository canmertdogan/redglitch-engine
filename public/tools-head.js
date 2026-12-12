// tools-head.js — extracted verbatim from tools.html (CSP Wave-2). No behavior change.

// --- Sidebar Management (In-Head to avoid ReferenceErrors) ---
window.toggleSidebar = function() {
    const sb = document.getElementById('sidebar');
    const handle = document.getElementById('sidebar-handle');
    if (!sb || !handle) return;
    sb.classList.toggle('collapsed');
    handle.innerText = sb.classList.contains('collapsed') ? '⏵' : '⏴';
};

window.toggleRightSidebar = function() {
    const sb = document.getElementById('right-sidebar');
    const handle = document.getElementById('right-sidebar-handle');
    if (!sb || !handle) return;
    sb.classList.toggle('collapsed');
    handle.innerText = sb.classList.contains('collapsed') ? '⏴' : '⏵';
};

window.switchRightSidebar = function(pane) {
    console.log('[Studio] Switching right sidebar to:', pane);
    document.querySelectorAll('.sidebar-tab').forEach(t => t.classList.remove('active'));
    const tab = document.getElementById(`tab-${pane}`);
    if (tab) tab.classList.add('active');

    document.querySelectorAll('.sidebar-content-pane').forEach(p => p.classList.add('hidden'));
    const paneEl = document.getElementById(`pane-${pane}`);
    if (paneEl) paneEl.classList.remove('hidden');
    
    if (pane === 'files' && typeof window.loadTree === 'function') {
        window.loadTree();
    }
};

// --- CSP Wave-2: delegated actions for the Studio shell (tools.html) ---
// Static HTML carries data-csp-event + data-action="call:<fn>[|modifier]"
// (+ data-arg). Resolution happens at event time (late binding), matching
// the former inline-handler semantics. Modifiers:
//   |this.value / |this.checked / |event   single dynamic arg
//   |argExpr:this.checked                  data-arg is arg1, expr is arg2
//   |thenClose                             also call closeAllDropdowns()
//   |event-brand                           toggleDropdown(event, 'brand-dropdown')
const _cspSpecials = {
    electronMinimize: () => { if (window.electronAPI) window.electronAPI.minimize(); },
    electronMaximize: () => { if (window.electronAPI) window.electronAPI.maximize(); },
    electronDevTools: () => { if (window.electronAPI) window.electronAPI.openDevTools(); },
    kaiToggleMode: () => { if (window.KAI) window.KAI.toggleMode(); },
    kaiSetModel: (v) => { if (window.KAI) window.KAI.setModel(v); },
    toggleRightDevops: () => { window.toggleRightSidebar(); window.switchRightSidebar('devops'); },
    openToolById: (id) => { const t = (window.tools || []).find(t => t.id === id); if (t) window.openWindow(t); },
    openLauncher: () => { window.open('http://localhost:3000/launcher.html', '_blank'); },
    openCredits: () => { window.open('credits.html', '_blank'); },
    openSettingsTool: () => { window.openWindow({ id: 'settings', title: 'Preferences', icon: '⚙️', src: 'preferences.html' }); },
    openDocsTool: () => { window.openWindow({ id: 'docs', title: "User's Manual", icon: '📘', src: 'docs.html', w: 900, h: 700 }); },
};

function _cspResolveCall(spec, el, event) {
    const bar = spec.indexOf('|');
    const fnName = bar >= 0 ? spec.slice(0, bar) : spec;
    const mod = bar >= 0 ? spec.slice(bar + 1) : null;
    const literal = el.dataset.arg !== undefined
        ? (/^-?\d+(\.\d+)?$/.test(el.dataset.arg) ? Number(el.dataset.arg) : el.dataset.arg)
        : undefined;

    const invoke = (fn, args) => {
        if (typeof fn !== 'function') {
            console.warn(`[Studio CSP] handler not found: ${fnName}`);
            return;
        }
        fn(...args);
    };

    if (mod === 'thenClose') {
        invoke(window[fnName], literal !== undefined ? [literal] : []);
        if (typeof window.closeAllDropdowns === 'function') window.closeAllDropdowns();
        return;
    }
    if (mod === 'event-brand') {
        invoke(window[fnName], [event, 'brand-dropdown']);
        return;
    }
    if (mod && mod.startsWith('argExpr:')) {
        const expr = mod.slice('argExpr:'.length);
        const dyn = expr === 'this.checked' ? el.checked : expr === 'this.value' ? el.value : event;
        invoke(window[fnName], [literal, dyn]);
        return;
    }
    if (mod === 'this.value') { invoke(window[fnName], [el.value]); return; }
    if (mod === 'this.checked') { invoke(window[fnName], [el.checked]); return; }
    if (mod === 'event') { invoke(window[fnName], [event]); return; }
    if (_cspSpecials[fnName]) { _cspSpecials[fnName](literal !== undefined ? literal : mod); return; }
    invoke(window[fnName], literal !== undefined ? [literal] : []);
}

['click', 'change', 'input'].forEach((evName) => {
    document.addEventListener(evName, (e) => {
        const el = e.target.closest && e.target.closest('[data-action^="call:"]');
        if (!el) return;
        if (el.dataset.cspEvent && el.dataset.cspEvent !== 'on' + evName) return;
        _cspResolveCall(el.dataset.action.slice('call:'.length), el, e);
    });
});
