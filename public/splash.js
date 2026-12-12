// splash.js - extracted verbatim from splash.html (CSP Wave-2 batch). No behavior change.

// ═══════════════════════════════════════════
// WARP STARFIELD — Red Alive Edition
// ═══════════════════════════════════════════
(function () {
    const canvas = document.getElementById('warp-canvas');
    const ctx = canvas.getContext('2d');
    let w, h, stars = [];
    window.warpSpeed = 4.0;

    function resize() {
        w = canvas.width = window.innerWidth;
        h = canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    const COLORS = ['#ff2a5f', '#ff5e62', '#ffffff', '#aa0011'];

    class Star {
        constructor() { this.reset(true); }
        reset(randomZ) {
            this.x = (Math.random() - 0.5) * w * 2.0;
            this.y = (Math.random() - 0.5) * h * 2.0;
            this.z = randomZ ? Math.random() * 1000 : 1000;
            this.color = COLORS[Math.floor(Math.random() * COLORS.length)];
            this.speedMult = 0.5 + Math.random();
        }
        update(speed) {
            this.z -= speed * this.speedMult;
            if (this.z <= 0) this.reset(false);
        }
        draw() {
            const k = 280 / this.z;
            const px = this.x * k + w / 2;
            const py = this.y * k + h / 2;
            if (px < 0 || px > w || py < 0 || py > h) return;
            const size = Math.max(2, Math.floor(6 - (this.z / 200)));
            ctx.fillStyle = this.color;
            ctx.fillRect(Math.floor(px), Math.floor(py), size, size);
        }
    }

    for (let i = 0; i < 400; i++) stars.push(new Star());

    function draw() {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(0, 0, w, h);
        const speed = window.warpSpeed;
        for (const star of stars) {
            star.update(speed);
            star.draw();
        }
        requestAnimationFrame(draw);
    }
    draw();
})();

// ═══════════════════════════════════════════
// BOOT SEQUENCE LOGIC
// ═══════════════════════════════════════════
const bootLines = [
    "BIOS DATE 06/16/26 18:00:00 VER 7.00",
    "CPU: REDGLITCH NEURAL PROCESSOR",
    "Speed: 8.4 GHz",
    "Memory Test: 1048576K OK",
    "Initializing Virtual File System...",
    "Mounting /dev/core...",
    "Loading Modules: GFX, AUDIO, PHYSICS",
    "Establishing neural link...",
    "Link OK.",
    "Waking the ghost...",
    "SYSTEM READY."
];

let progress = 0;
const bar = document.getElementById('bar');
const pct = document.getElementById('pct');
const statusEl = document.getElementById('status-text');
const logContainer = document.getElementById('boot-log');

function appendLog(text) {
    const div = document.createElement('div');
    div.className = 'log-line';
    div.innerText = '> ' + text;
    logContainer.appendChild(div);
    if (logContainer.children.length > 5) {
        logContainer.removeChild(logContainer.firstChild);
    }
    logContainer.scrollTop = logContainer.scrollHeight;
}

let currentLineIndex = 0;
const lineInterval = setInterval(() => {
    if (currentLineIndex < bootLines.length) {
        appendLog(bootLines[currentLineIndex]);
        currentLineIndex++;
    } else {
        clearInterval(lineInterval);
    }
}, 700);

// Chip activation logic (Hidden but functional)
const chipCore = document.getElementById('chip-core');
const chipLink = document.getElementById('chip-link');
const chipUi = document.getElementById('chip-ui');
const chipMode = document.getElementById('chip-mode');
const fillCore = document.getElementById('fill-core');
const fillLink = document.getElementById('fill-link');
const fillUi = document.getElementById('fill-ui');
const fillMode = document.getElementById('fill-mode');

function updateChips(pct) {
    const activate = (chip, fill, threshold, active) => {
        chip.classList.toggle('active', active);
        if (fill) fill.style.width = active ? Math.min(100, ((pct - threshold) / (100 - threshold)) * 100) + '%' : '0%';
    };
    activate(chipCore, fillCore, 0, pct > 5);
    activate(chipLink, fillLink, 25, pct > 30);
    activate(chipUi, fillUi, 55, pct > 60);
    activate(chipMode, fillMode, 80, pct > 85);
}

function updateProgress() {
    if (progress < 100) {
        // Slower progress step to stretch out to ~10+ seconds
        let step = Math.random() * 0.5;
        
        // Add a chance for random "hangs" to simulate loading large assets
        if (Math.random() > 0.95) step = 0; 

        // Even slower at the very end
        if (progress > 85) step = 0.15;
        
        progress += step;
        if (progress > 100) progress = 100;

        if (bar) bar.style.width = progress + '%';
        if (pct) pct.innerText = Math.floor(progress) + '%';

        window.warpSpeed = 4.0 + (progress * progress * 0.02);
        updateChips(progress);

        if (progress >= 100) {
            statusEl.innerText = 'BOOT COMPLETE';
            setTimeout(() => {
                window.location.href = 'dashboard.html';
            }, 600);
            return;
        }
        setTimeout(updateProgress, 60);
    }
}

setTimeout(updateProgress, 500);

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
