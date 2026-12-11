
class Terminal {
    constructor() {
        this.input = document.getElementById('input');
        this.output = document.getElementById('output');
        this.history = (() => {
            try {
                const stored = localStorage.getItem('redglitch_terminal_history');
                return stored ? JSON.parse(stored) : [];
            } catch (e) {
                console.warn('[Terminal] Failed to parse history from localStorage:', e);
                return [];
            }
        })();
        this.historyIdx = this.history.length;

        this.init();
        
        // Expose API for parent window
        window.logSystem = this;
    }

    init() {
        this.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const cmd = this.input.value.trim();
                if (cmd) {
                    this.history.push(cmd);
                    if (this.history.length > 100) this.history.shift();
                    localStorage.setItem('redglitch_terminal_history', JSON.stringify(this.history));
                    this.historyIdx = this.history.length;
                    this.execute(cmd);
                    this.input.value = '';
                }
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (this.historyIdx > 0) {
                    this.historyIdx--;
                    this.input.value = this.history[this.historyIdx];
                }
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (this.historyIdx < this.history.length - 1) {
                    this.historyIdx++;
                    this.input.value = this.history[this.historyIdx];
                } else {
                    this.historyIdx = this.history.length;
                    this.input.value = '';
                }
            }
        });

        // Focus input on click anywhere
        document.addEventListener('click', () => this.input.focus());
    }

    // New Enhanced Log Method
    log(msg, type = 'info', source = 'SYS') {
        const line = document.createElement('div');
        line.className = `line ${type}`;
        
        const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
        let icon = '';
        
        switch(type) {
            case 'error': icon = '<i class="fas fa-times-circle"></i>'; break;
            case 'warning': icon = '<i class="fas fa-exclamation-triangle"></i>'; break;
            case 'success': icon = '<i class="fas fa-check-circle"></i>'; break;
            case 'system': icon = '<i class="fas fa-cog"></i>'; break;
            case 'input-line': icon = '<i class="fas fa-chevron-right"></i>'; break;
            default: icon = '<i class="fas fa-info-circle"></i>';
        }

        // If message is an object, stringify it
        if (typeof msg === 'object') {
            try { msg = JSON.stringify(msg, null, 2); } catch(e) {}
        }

        const ts = document.createElement('span');
        ts.className = 'ts';
        ts.textContent = `[${timestamp}]`;
        const src = document.createElement('span');
        src.className = 'src';
        src.textContent = `[${source}]`;
        const iconEl = document.createElement('span');
        iconEl.className = 'icon';
        iconEl.innerHTML = icon;
        const message = document.createElement('span');
        message.className = 'msg';
        message.textContent = String(msg);
        line.appendChild(ts);
        line.appendChild(src);
        line.appendChild(iconEl);
        line.appendChild(message);
        
        this.output.appendChild(line);
        this.output.scrollTop = this.output.scrollHeight;
    }

    async execute(raw) {
        this.log(raw, 'input-line', 'USR');

        if (raw.toLowerCase() === 'help') {
            this.log("AVAILABLE COMMANDS:", "system");
            this.log("  help          - Show this help");
            this.log("  clear         - Clear terminal buffer");
            this.log("  sh [cmd]      - Execute system shell command (NodeJS)");
            this.log("  [js code]     - Execute JS in IDE context");
            this.log("  exit          - Close console window");
            return;
        }

        if (raw.toLowerCase() === 'clear') {
            this.output.innerHTML = '';
            return;
        }

        if (raw.toLowerCase() === 'exit') {
            if (window.parent && window.parent.closeWindow) {
                window.parent.closeWindow('win-console');
            } else {
                window.close();
            }
            return;
        }

        // System Shell Command
        if (raw.startsWith('sh ')) {
            const parts = raw.substring(3).trim().split(/\s+/).filter(Boolean);
            const command = parts[0] || '';
            const args = parts.slice(1);
            if (!command) {
                this.log('Usage: sh <command> [args...]', 'warning', 'SHELL');
                return;
            }
            try {
                const res = await fetch('/api/ide/terminal', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ command, args })
                });
                
                if (!res.ok) {
                    this.log(`Backend error: ${res.status} ${res.statusText}`, "error");
                    if (res.status === 404) this.log("TIP: Restart the NodeJS server to activate new endpoints.", "warning");
                    return;
                }

                const data = await res.json();
                if (data.stdout) this.log(data.stdout, 'info', 'SHELL');
                if (data.stderr) this.log(data.stderr, 'warning', 'SHELL');
                if (data.error) this.log(data.error, 'error', 'SHELL');
            } catch (e) {
                this.log("CRITICAL: Could not reach backend logic.", "error");
                this.log("Ensure the local server is running and you have restarted it since the terminal update.", "warning");
            }
            return;
        }

        // JavaScript Execution
        try {
            let parentDebugEnabled = false;
            let sameOriginParent = false;
            if (window.parent && window.parent !== window) {
                try {
                    sameOriginParent = window.parent.location.origin === window.location.origin;
                    if (sameOriginParent) parentDebugEnabled = Boolean(window.parent.__DEBUG_CONSOLE_ENABLED);
                } catch (_) {
                    sameOriginParent = false;
                }
            }
            if (!window.__DEBUG_CONSOLE_ENABLED && !parentDebugEnabled) {
                this.log('JS eval is disabled. Enable with window.__DEBUG_CONSOLE_ENABLED = true in DevTools.', 'warning', 'SYS');
                return;
            }
            const result = (sameOriginParent && typeof window.parent.eval === 'function')
                ? window.parent.eval(raw)
                : window.eval(raw);
            if (result !== undefined) {
                this.log(String(result), 'success', 'JS');
            }
        } catch (e) {
            this.log(e.message, 'error', 'JS');
        }
    }
}

const terminal = new Terminal();

// Listen for messages from parent
window.addEventListener('message', (e) => {
    const data = e.data;
    if (data && data.type === 'log') {
        terminal.log(data.message, data.level, data.source);
    }
});

// --- CSP Wave-2: delegated actions (formerly inline on* handlers) ---
(function installCspDelegator() {
    const SPECIALS = {
        goTools: () => { window.location.href = 'tools.html'; },
        goDashboard: () => { window.location.href = 'dashboard.html'; },
        clickFileInput: () => document.getElementById('file-input')?.click(),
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
        const fn = SPECIALS[fnName] || resolveFn(fnName);
        if (typeof fn !== 'function') { console.warn('[CSP] handler not found:', fnName); return; }
        fn(...args);
    }
    ['click', 'change', 'input', 'keyup'].forEach((evName) => {
        document.addEventListener(evName, (e) => {
            const el = e.target.closest && e.target.closest('[data-action^="call:"]');
            if (!el) return;
            if (el.dataset.cspEvent && el.dataset.cspEvent !== 'on' + evName) return;
            resolveCall(el.dataset.action.slice(5), el, e);
        });
    });
})();
