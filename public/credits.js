// credits.js - extracted verbatim from credits.html (CSP Wave-2 batch). No behavior change.

// ═══════════ WARP STARFIELD ═══════════
const canvas = document.getElementById('starfield');
const ctx = canvas.getContext('2d');
let stars = [];
let mouseX = 0, mouseY = 0;
let isWarping = false;

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    sparkCanvas.width = window.innerWidth;
    sparkCanvas.height = window.innerHeight;
    initStars();
}

function initStars() {
    stars = [];
    for (let i = 0; i < 180; i++) {
        stars.push({
            x: (Math.random() - 0.5) * canvas.width,
            y: (Math.random() - 0.5) * canvas.height,
            z: Math.random() * canvas.width,
            color: Math.random() > 0.85 ? '#ff1e27' : '#ffffff'
        });
    }
}

window.addEventListener('mousemove', e => {
    mouseX = e.clientX - canvas.width / 2;
    mouseY = e.clientY - canvas.height / 2;
});

window.addEventListener('mousedown', () => { isWarping = true; });
window.addEventListener('mouseup', () => { isWarping = false; });

function drawStars() {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const speed = isWarping ? 20 : 3;

    stars.forEach(star => {
        star.z -= speed;
        if (star.z <= 0) {
            star.z = canvas.width;
            star.x = (Math.random() - 0.5) * canvas.width;
            star.y = (Math.random() - 0.5) * canvas.height;
        }
        const px = (star.x - mouseX * 0.08) * (canvas.width / star.z) + cx;
        const py = (star.y - mouseY * 0.08) * (canvas.width / star.z) + cy;
        const sz = (1 - star.z / canvas.width) * 3;

        if (px >= 0 && px < canvas.width && py >= 0 && py < canvas.height) {
            ctx.globalAlpha = 1 - star.z / canvas.width;
            ctx.fillStyle = star.color;
            ctx.fillRect(px, py, sz, sz);
        }
    });
    ctx.globalAlpha = 1;
    requestAnimationFrame(drawStars);
}

// ═══════════ CLICK SPARK PARTICLES ═══════════
const sparkCanvas = document.getElementById('sparkCanvas');
const sCtx = sparkCanvas.getContext('2d');
let sparks = [];
const sparkColors = ['#ff1e27','#ff0055','#ffcc00','#33ff00','#00ffff','#7f00ff','#ff00ff'];

window.addEventListener('click', e => {
    for (let i = 0; i < 20; i++) {
        sparks.push({
            x: e.clientX, y: e.clientY,
            vx: (Math.random() - 0.5) * 8,
            vy: (Math.random() - 0.5) * 8 - 3,
            size: Math.random() * 3 + 1,
            color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
            alpha: 1,
            decay: Math.random() * 0.03 + 0.02
        });
    }
});

function drawSparks() {
    sCtx.clearRect(0, 0, sparkCanvas.width, sparkCanvas.height);
    for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        sCtx.globalAlpha = s.alpha;
        sCtx.fillStyle = s.color;
        sCtx.fillRect(s.x, s.y, s.size, s.size);
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.1;
        s.alpha -= s.decay;
        if (s.alpha <= 0) sparks.splice(i, 1);
    }
    sCtx.globalAlpha = 1;
    requestAnimationFrame(drawSparks);
}

resize();
drawStars();
drawSparks();
window.addEventListener('resize', resize);

// ═══════════ TAB SWITCHING ═══════════
const tabs = document.querySelectorAll('.sidebar-tab');
const panels = document.querySelectorAll('.viewport-panel');

tabs.forEach(tab => {
    tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        panels.forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(`panel-${tab.dataset.tab}`).classList.add('active');
    });
});

// ═══════════ THEMES ═══════════
const themes = {
    red:     { accent: '#ff1e27', accentGlow: 'rgba(255,30,39,0.5)', text: '#e0e0e0', dim: '#555', muted: '#888' },
    green:   { accent: '#33ff00', accentGlow: 'rgba(51,255,0,0.5)',  text: '#e0e0e0', dim: '#555', muted: '#888' },
    cyan:    { accent: '#00ffff', accentGlow: 'rgba(0,255,255,0.5)', text: '#e0e0e0', dim: '#555', muted: '#888' },
    rainbow: { accent: '#ff00ff', accentGlow: 'rgba(255,0,255,0.5)', text: '#ffffff', dim: '#666', muted: '#ccc' }
};

function selectTheme(name) {
    const t = themes[name];
    if (!t) return;
    document.body.classList.add('theme-flash');
    setTimeout(() => document.body.classList.remove('theme-flash'), 120);
    const r = document.documentElement;
    r.style.setProperty('--accent', t.accent);
    r.style.setProperty('--accent-glow', t.accentGlow);
    r.style.setProperty('--text', t.text);
    r.style.setProperty('--dim', t.dim);
    r.style.setProperty('--muted', t.muted);

    document.getElementById('title-text').style.animation =
        name === 'rainbow' ? 'rainbow-text 3s linear infinite' : '';
}

document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectTheme(btn.dataset.theme);
    });
});

// ═══════════ BEAT SYNTH ═══════════
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const visualizerBars = document.querySelectorAll('.visualizer-bar');

function animateVisualizer() {
    visualizerBars.forEach(bar => {
        bar.style.height = `${Math.random() * 45 + 5}px`;
    });
}

document.querySelectorAll('.synth-pad').forEach(pad => {
    pad.addEventListener('click', () => {
        triggerSynthSound(pad.dataset.sound);
        let c = 0;
        const iv = setInterval(() => {
            animateVisualizer();
            if (++c > 10) {
                clearInterval(iv);
                visualizerBars.forEach(b => b.style.height = '4px');
            }
        }, 80);
    });
});

function triggerSynthSound(type) {
    try {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        const now = audioCtx.currentTime;

        if (type === 'laser') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(900, now);
            osc.frequency.exponentialRampToValueAtTime(150, now + 0.35);
            gain.gain.setValueAtTime(0.25, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
            osc.start(now); osc.stop(now + 0.35);
        } else if (type === 'coin') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(523.25, now);
            osc.frequency.setValueAtTime(659.25, now + 0.09);
            gain.gain.setValueAtTime(0.18, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
            osc.start(now); osc.stop(now + 0.3);
        } else if (type === 'rise') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(120, now);
            osc.frequency.linearRampToValueAtTime(1000, now + 0.5);
            gain.gain.setValueAtTime(0.2, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
            osc.start(now); osc.stop(now + 0.5);
        }
    } catch (e) {
        console.warn('AudioContext failed:', e);
    }
}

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
