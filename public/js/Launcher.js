/**
 * Redglitch Engine - Launcher UI Logic
 * Manages login, main menu, and initial transitions
 */
(function() {
    'use strict';

    // UI Helper for quitting
    window.quitGame = function() {
        if (typeof window !== 'undefined' && window.process && window.process.type) {
            // Electron environment
            try {
                const { ipcRenderer } = require('electron');
                ipcRenderer.send('window-close');
            } catch (e) {
                window.close();
            }
        } else {
            // Web environment - go back or close
            if (window.history.length > 1) {
                window.history.back();
            } else {
                window.close();
            }
        }
    };

    // Show main menu after login
    window.attemptLogin = function() {
        const input = document.getElementById('username-input');
        if (!input) return;
        
        const username = input.value.trim();
        if (!username) {
            if (window.showNotification) window.showNotification('Please enter a username', 'error');
            else alert('Please enter a username');
            return;
        }

        // Store username
        localStorage.setItem('redglitch_username', username);
        const display = document.getElementById('current-user-display');
        if (display) display.textContent = username;

        // Hide login, show main menu
        const loginScreen = document.getElementById('login-screen');
        const mainMenu = document.getElementById('main-menu');
        
        if (loginScreen) {
            loginScreen.classList.remove('active');
        }
        
        if (mainMenu) {
            mainMenu.classList.add('active');
        }

        // Play intro sound if available
        if (window.RedglitchEventBus) {
            window.RedglitchEventBus.emit('ui:login', { username });
        }
    };

    window.launchBetaProject = async function() {
        const projectName = 'Default Project';
        try {
            const res = await fetch('/api/projects/switch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: projectName })
            });

            if (!res.ok) {
                throw new Error(`Project switch failed: ${res.status}`);
            }

            window.location.href = 'tools.html';
        } catch (error) {
            console.error('[Launcher] Failed to open beta project:', error);
            if (window.showNotification) {
                window.showNotification('Could not open Default Project. Open My Projects from the dashboard.', 'error');
            } else {
                alert('Could not open Default Project. Open My Projects from the dashboard.');
            }
        }
    };

    // Auto-login and initialization
    window.addEventListener('load', () => {
        const input = document.getElementById('username-input');
        const display = document.getElementById('current-user-display');
        
        const savedUsername = localStorage.getItem('redglitch_username');
        if (savedUsername) {
            if (input) input.value = savedUsername;
            if (display) display.textContent = savedUsername;
        }

        // Allow Enter key on username input
        if (input) {
            input.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    window.attemptLogin();
                }
            });
        }

        // --- SPLASH SCREEN AUTO-HIDE ---
        // This is now handled by the BlackholeBackground onComplete callback
        // or by runtime-loader for static builds.
    });

})();

// --- CSP Wave-2: delegated actions (formerly inline on* handlers) ---
(function installCspDelegator() {
    const SPECIALS = {
        goTools: () => { window.location.href = 'tools.html'; },
        goDashboard: () => { window.location.href = 'dashboard.html'; },
        clickFileInput: () => document.getElementById('file-input')?.click(),
    };
    // Wave-2 batch B specials (no-op when host page lacks the feature)
    const BATCH_SPECIALS = {
        clickUpload: () => document.getElementById('upload')?.click(),
        toggleCollision: () => { if (window.editor) { window.editor.showCollision = !window.editor.showCollision; document.querySelector('[data-action^="call:toggleCollision"]')?.classList.toggle('active', window.editor.showCollision); window.editor.render?.(); } },
        openMonacoSite: () => window.open('https://microsoft.github.io/monaco-editor/', '_blank'),
        factoryResetPrefs: () => { if (confirm('Reset all prefs?')) localStorage.removeItem('redglitch_prefs'); location.reload(); },
        reloadLocation: () => location.reload(),
        confirmNewPrefabOnEnter: (e) => { if (e && e.key === 'Enter' && window.editor?.confirmNewPrefab) window.editor.confirmNewPrefab(); },
        toggleKasLeft: () => document.getElementById('kas-left')?.classList.toggle('expanded'),
        electronMinimizeSafe: () => { if (window.electronAPI) window.electronAPI.minimize(); },
        electronMaximizeSafe: () => { if (window.electronAPI) window.electronAPI.maximize(); },
        electronCloseSafe: () => { if (window.electronAPI) window.electronAPI.close(); }
    };
    Object.assign(SPECIALS, BATCH_SPECIALS);
    [0,1,2,3,4,8,9,10].forEach(n => { SPECIALS['setCollisionType_' + n] = () => { if (window.editor) { window.editor.selectedCollisionType = n; window.editor.updateCollisionUI?.(); } }; });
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
        if (expr === 'this.valueEqTrue') return el.value === 'true';
        if (expr.startsWith('parseInt:')) return parseInt(exprVal(expr.slice(9), el, event), 10);
        return undefined;
    }
    function resolveCall(spec, el, event) {
        const bar = spec.indexOf('|');
        const fnName = bar >= 0 ? spec.slice(0, bar) : spec;
        const mod = bar >= 0 ? spec.slice(bar + 1) : null;
        let args = [];
        if (el.dataset.args) {
            try { args = JSON.parse(el.dataset.args).map(a => (a && typeof a === 'object' && '__expr__' in a) ? exprVal(a.__expr__, el, event) : a); }
            catch (err) { console.warn('[CSP] bad data-args', err); return; }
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
        if (fnName.startsWith('editor3dToggle_')) {
            const method = fnName.slice('editor3dToggle_'.length);
            const target = window.editor3d;
            const toggled = target && typeof target[method] === 'function' ? target[method]() : undefined;
            // original: this.classList.toggle('active') with no force arg
            el.classList.toggle('active', toggled !== undefined ? !!toggled : undefined);
            return;
        }
        const fn = SPECIALS[fnName] || resolveFn(fnName);
        if (typeof fn !== 'function') { console.warn('[CSP] handler not found:', fnName); return; }
        fn(...args);
    }
    ['click', 'change', 'input', 'keyup', 'keydown'].forEach((evName) => {
        document.addEventListener(evName, (e) => {
            const el = e.target.closest && e.target.closest('[data-action^="call:"]');
            if (!el) return;
            if (el.dataset.cspEvent && el.dataset.cspEvent !== 'on' + evName) return;
            resolveCall(el.dataset.action.slice(5), el, e);
        });
    });
})();
