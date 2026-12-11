
// input_editor.js
// Integrated with EventBus, SharedProjectState, and AssetManager

// Integration system references
let eventBus, projectState, assetManager;

function initializeInputIntegration() {
    if (typeof window !== 'undefined') {
        eventBus = window.RedglitchEventBus;
        projectState = window.RedglitchProjectState;
        assetManager = window.RedglitchAssetManager;
        
        if (eventBus) {
            console.log('[InputEditor] EventBus connected');
        }
    }
}

function broadcastInputUpdate(action = 'updated') {
    if (eventBus) {
        eventBus.emit(`input:${action}`, {
            inputMap: { ...inputMap },
            timestamp: Date.now()
        });
    }
    
    if (projectState) {
        projectState.set('input.map', {
            ...inputMap,
            lastModified: Date.now()
        });
    }
}

let inputMap = {
    "MoveUp": ["ArrowUp", "KeyW"],
    "MoveDown": ["ArrowDown", "KeyS"],
    "MoveLeft": ["ArrowLeft", "KeyA"],
    "MoveRight": ["ArrowRight", "KeyD"],
    "Jump": ["Space"],
    "Attack": ["KeyZ", "Click0"],
    "Interact": ["KeyE", "Enter"]
};

let activeAction = null;

// --- INIT ---
window.onload = async () => {
    // Initialize integration first
    initializeInputIntegration();
    
    await load();
    render();
    setupModal();
};

async function load() {
    try {
        const res = await fetch('/api/ide/read?file=data/input_map.json');
        if (res.ok) {
            inputMap = JSON.parse(await res.text());
        }
    } catch(e) { console.log("Using default inputs"); }
}

function render() {
    const container = document.getElementById('content');
    container.innerHTML = '';
    
    Object.keys(inputMap).forEach(action => {
        const card = document.createElement('div');
        card.className = 'action-card';
        
        // Header
        const header = document.createElement('div');
        header.className = 'action-header';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'action-name';
        nameSpan.textContent = action;
        header.appendChild(nameSpan);
        
        const delBtn = document.createElement('button');
        delBtn.innerText = 'DELETE';
        delBtn.style.cssText = "background:transparent; border:1px solid #e74c3c; color:#e74c3c; padding:4px 8px; font-size:0.8rem;";
        delBtn.onclick = () => deleteAction(action);
        header.appendChild(delBtn);
        
        card.appendChild(header);
        
        // Bindings
        const list = document.createElement('div');
        list.className = 'binding-list';
        
        inputMap[action].forEach((key, idx) => {
            const chip = document.createElement('div');
            chip.className = 'binding-chip';
            const keySpan = document.createElement('span');
            keySpan.textContent = formatKey(key);
            chip.appendChild(keySpan);
            
            const x = document.createElement('span');
            x.className = 'binding-remove';
            x.innerText = '×';
            x.onclick = () => removeBinding(action, idx);
            
            chip.appendChild(x);
            list.appendChild(chip);
        });
        
        // Add Btn
        const addBtn = document.createElement('div');
        addBtn.className = 'add-binding';
        addBtn.innerText = '+ Add Binding';
        addBtn.onclick = () => openBindModal(action);
        list.appendChild(addBtn);
        
        card.appendChild(list);
        container.appendChild(card);
    });
}

function formatKey(key) {
    return key.replace('Key', '').replace('Arrow', '');
}

// --- ACTIONS ---

function addAction() {
    const name = prompt("Action Name (e.g. Reload):");
    if (name && !inputMap[name]) {
        inputMap[name] = [];
        render();
    }
}

function deleteAction(name) {
    if(confirm(`Delete ${name}?`)) {
        delete inputMap[name];
        render();
    }
}

function removeBinding(action, idx) {
    inputMap[action].splice(idx, 1);
    render();
}

function openBindModal(action) {
    activeAction = action;
    document.getElementById('modal').style.display = 'flex';
    document.getElementById('detect-key').innerText = '...';
}

function setupModal() {
    window.addEventListener('keydown', (e) => {
        if (!activeAction) return;
        if (e.code === 'Escape') {
            activeAction = null;
            document.getElementById('modal').style.display = 'none';
            return;
        }
        
        // Bind
        e.preventDefault();
        bindKey(e.code);
    });
    
    window.addEventListener('mousedown', (e) => {
        if (!activeAction) return;
        bindKey(`Click${e.button}`);
    });
}

function bindKey(code) {
    if (!inputMap[activeAction].includes(code)) {
        inputMap[activeAction].push(code);
    }
    activeAction = null;
    document.getElementById('modal').style.display = 'none';
    render();
}

async function save(options = {}) {
    const silent = Boolean(options && options.silent);
    try {
        const res = await fetch('/api/ide/write', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                file: 'data/input_map.json',
                content: JSON.stringify(inputMap, null, 2)
            })
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        broadcastInputUpdate('updated');
        if (!silent) alert("Input Map Saved!");
    } catch(e) {
        console.error('[InputEditor] Save failed:', e);
        if (!silent) alert("Save Failed");
    }
}

window.save = save;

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
