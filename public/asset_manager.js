// asset_manager.js - extracted verbatim from asset_manager.html (CSP Wave-2 batch). No behavior change.

let assetManager = window.RedglitchAssetManager;
let allAssets = [];
let currentFilter = 'all';
let searchQuery = '';
let selectedAsset = null;

async function init() {
    // Wait for AssetManager to initialize if needed
    if (!assetManager.assets.size) {
        await assetManager.loadAssetRegistry();
    }
    allAssets = Array.from(assetManager.assets.values());
    updateCounts();
    render();
    
    // Generate thumbnails for images in background
    generateThumbnails();
}

async function generateThumbnails() {
    const images = allAssets.filter(a => a.type === 'image');
    for (const img of images) {
        if (!img.metadata.thumbnail) {
            await assetManager.generateThumbnail(img.id);
            // Update only the specific card if rendered
            render(); 
        }
    }
}

async function scanAssets() {
    const overlay = document.getElementById('loading-overlay');
    const fill = document.getElementById('loading-fill');
    const text = document.getElementById('loading-text');
    
    overlay.style.display = 'flex';
    fill.style.width = '20%';
    text.innerText = "Scanning filesystem...";

    try {
        const res = await fetch('/api/assets/rebuild', { method: 'POST' });
        if(res.ok) {
            fill.style.width = '60%';
            text.innerText = "Rebuilding registry...";
            await assetManager.loadAssetRegistry();
            allAssets = Array.from(assetManager.assets.values());
            updateCounts();
            render();
            fill.style.width = '100%';
            setTimeout(() => overlay.style.display = 'none', 500);
            generateThumbnails();
        } else { throw new Error("Server Error"); }
    } catch(e) {
        text.innerText = "ERROR: " + e.message;
        text.style.color = "#e74c3c";
        setTimeout(() => overlay.style.display = 'none', 2000);
    }
}

function updateCounts() {
    const types = ['all', 'sprite', 'audio', 'prefab', 'data'];
    types.forEach(t => {
        const count = t === 'all' ? allAssets.length : allAssets.filter(a => a.type === t || (t === 'sprite' && a.type === 'image')).length;
        document.getElementById(`count-${t}`).innerText = count;
    });
}

function filter(type) {
    currentFilter = type;
    document.querySelectorAll('.filter-item').forEach(el => el.classList.remove('active'));
    // Find element that contains the type in its onclick
    const clicked = Array.from(document.querySelectorAll('.filter-item')).find(el => {
        const attr = el.getAttribute('onclick');
        return attr && attr.includes(`'${type}'`);
    });
    if(clicked) clicked.classList.add('active');
    render();
}

function filterSearch(q) {
    searchQuery = q.toLowerCase();
    render();
}

function render() {
    const grid = document.getElementById('asset-grid');
    grid.innerHTML = '';
    
    const filtered = allAssets.filter(a => {
        const typeMatch = currentFilter === 'all' || a.type === currentFilter || (currentFilter === 'sprite' && a.type === 'image');
        const nameMatch = a.name.toLowerCase().includes(searchQuery);
        return typeMatch && nameMatch;
    });

    filtered.forEach(asset => {
        const card = document.createElement('div');
        card.className = 'asset-card';
        if (selectedAsset && selectedAsset.id === asset.id) card.classList.add('selected');
        
        card.onmousedown = (e) => {
            selectAsset(asset);
            let startX = e.clientX;
            let startY = e.clientY;
            
            function onMouseMove(moveEvent) {
                if (Math.abs(moveEvent.clientX - startX) > 5 || Math.abs(moveEvent.clientY - startY) > 5) {
                    if (window.RedglitchEventBus) {
                        window.RedglitchEventBus.emit('drag:start', {
                            payload: { type: asset.type, path: asset.path, name: asset.name, id: asset.id },
                            label: `+ ${asset.name}`,
                            clientX: moveEvent.clientX,
                            clientY: moveEvent.clientY
                        });
                    }
                    cleanup();
                }
            }
            
            function onMouseUp() {
                cleanup();
            }
            
            function cleanup() {
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            }
            
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        };
        
        let visual = '';
        if (asset.type === 'image' || asset.type === 'sprite') {
            const src = asset.metadata.thumbnail || asset.path;
            visual = `<img src="${src}" class="asset-preview">`;
        } else if (asset.type === 'audio') {
            visual = `<div class="asset-preview" style="display:flex;align-items:center;justify-content:center;"><i class="fas fa-music asset-icon" style="font-size:32px;margin:0;"></i></div>`;
        } else if (asset.type === 'prefab') {
            visual = `<div class="asset-preview" style="display:flex;align-items:center;justify-content:center;color:#2ecc71;"><i class="fas fa-cube asset-icon" style="font-size:32px;margin:0;color:inherit;"></i></div>`;
        } else {
            visual = `<div class="asset-preview" style="display:flex;align-items:center;justify-content:center;"><i class="fas fa-file-code asset-icon" style="font-size:32px;margin:0;"></i></div>`;
        }

        card.innerHTML = `
            ${visual}
            <div class="asset-name">${asset.name}</div>
            <div class="asset-tag">${asset.type.toUpperCase().substring(0,3)}</div>
        `;
        grid.appendChild(card);
    });
}

function selectAsset(asset) {
    selectedAsset = asset;
    render(); 
    showInspector(asset);
}

function showInspector(asset) {
    const inspector = document.getElementById('inspector');
    const content = document.getElementById('inspector-content');
    inspector.classList.add('active');
    
    let preview = '';
    if (asset.type === 'image' || asset.type === 'sprite') {
        preview = `<div class="preview-box"><img src="${asset.path}" class="preview-img"></div>`;
    } else {
        const icon = asset.type === 'audio' ? 'music' : (asset.type === 'prefab' ? 'cube' : 'file-code');
        preview = `<div class="preview-box"><i class="fas fa-${icon}" style="font-size:64px; color:#555;"></i></div>`;
    }

    // Get dependencies
    const deps = assetManager.getDependencies(asset.id);
    const dependents = assetManager.getDependents(asset.id);

    content.innerHTML = `
        ${preview}
        <div class="detail-row">
            <span class="detail-label">Name</span>
            <span class="detail-val" style="color:var(--accent); font-weight:bold;">${asset.name}</span>
        </div>
        <div class="detail-row">
            <span class="detail-label">Type</span>
            <span class="detail-val">${asset.type.toUpperCase()}</span>
        </div>
        <div class="detail-row">
            <span class="detail-label">Size</span>
            <span class="detail-val">${(asset.size / 1024).toFixed(1)} KB</span>
        </div>
        
        ${deps.length ? `
        <div class="detail-row">
            <span class="detail-label">Depends On</span>
            <div style="font-size:0.8rem; color:#888;">${deps.join(', ')}</div>
        </div>
        ` : ''}

        ${dependents.length ? `
        <div class="detail-row">
            <span class="detail-label">Used By</span>
            <div style="font-size:0.8rem; color:#888;">${dependents.join(', ')}</div>
        </div>
        ` : ''}

        <div class="action-grid">
            ${getActions(asset)}
        </div>
    `;
}

async function handleImport(event) {
    const files = event.target.files;
    if (!files.length) return;

    const overlay = document.getElementById('loading-overlay');
    overlay.style.display = 'flex';
    
    for (const file of files) {
        try {
            document.getElementById('loading-text').innerText = `Importing ${file.name}...`;
            
            // Convert file to base64
            const reader = new FileReader();
            const dataPromise = new Promise(resolve => {
                reader.onload = () => resolve(reader.result);
            });
            reader.readAsDataURL(file);
            const data = await dataPromise;

            const res = await fetch('/api/assets/import', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: file.name,
                    data: data,
                    type: getAssetType(file.name)
                })
            });

            if (res.ok) {
                const result = await res.json();
                assetManager.registerAsset(result.asset);
            }
        } catch (e) {
            console.error("Import failed for " + file.name, e);
        }
    }

    allAssets = Array.from(assetManager.assets.values());
    updateCounts();
    render();
    overlay.style.display = 'none';
}

document.getElementById('upload').addEventListener('change', handleImport);

function getAssetType(filename) {
    const ext = filename.split('.').pop().toLowerCase();
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'image';
    if (['mp3', 'wav', 'ogg'].includes(ext)) return 'audio';
    if (['json', 'js'].includes(ext)) return 'data';
    return 'other';
}

function getActions(asset) {
    // CSP Wave-2: delegated actions with JSON data-args (no inline
    // handlers; asset paths can no longer break out of the attribute).
    const act = (fn, args, label, cls, style) =>
        `<button class="btn${cls ? ' ' + cls : ''}" data-csp-event="onclick" data-action="call:${fn}|args" data-args='${JSON.stringify(args)}'${style ? ` style="${style}"` : ''}>${label}</button>`;
    let btns = act('copyPath', [asset.path], 'COPY PATH');
    if (asset.type === 'sprite') {
        btns += act('openTool', ['pixel_editor', asset.path], 'EDIT PIXELS');
        btns += act('createPrefab', [asset.path], '+ CREATE PREFAB', '', 'grid-column:span 2; border-color:#2ecc71;');
    } else if (asset.type === 'audio') {
        btns += act('openTool', ['audio_tool', asset.path], 'EDIT AUDIO');
    } else if (asset.type === 'prefab') {
        btns += act('openTool', ['prefab_editor', asset.path], 'EDIT PREFAB');
    } else {
        btns += act('openTool', ['script_editor', asset.path], 'EDIT CODE');
    }
    btns += act('deleteAsset', [asset.name], 'DELETE FILE', 'danger', 'grid-column:span 2;');
    return btns;
}

function copyPath(path) {
    navigator.clipboard.writeText(path);
    alert("Path copied to clipboard!");
}

function openTool(tool, path) {
    // Logic to open tool with param - usually handled by parent
    if (window.parent && window.parent.openWindow) {
        // Find tool definition
        // This is a bit hacky, normally we'd pass an ID
        alert(`Opening ${tool} with ${path} (Integration Pending)`);
    } else {
        alert("Tool integration requires Studio Parent.");
    }
}

function createPrefab(path) {
    if(confirm("Create new Entity Prefab using this sprite?")) {
        window.location.href = `prefab_editor.html?sprite=${encodeURIComponent(path)}`;
    }
}

function deleteAsset(name) {
    if(confirm(`Permanently delete ${name}?`)) {
        alert("Delete logic not linked to file system yet (Safety Mode).");
    }
}

init();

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
