// editor3d-inline.js - extracted verbatim from editor3d.html (CSP Wave-2 batch). No behavior change.

    import Editor3DCore from '/engines/unified-3d/editor/Editor3DCore.js?v=cachebust14';

    // ── Mode panel registry ───────────────────────────────────────────
    const PANEL_REGISTRY = {
'fps-3d':        () => import('/engines/unified-3d/editor/FPSEditorPanel.js?v=cachebust13'),
'topdown-3d':    () => import('/engines/unified-3d/editor/TopDownEditorPanel.js?v=cachebust13'),
'platformer-3d': () => import('/engines/unified-3d/editor/PlatformerEditorPanel.js?v=cachebust13'),
'terrain':       () => import('/engines/unified-3d/editor/TerrainEditorPanel.js?v=cachebust13'),
'proplib':       () => import('/engines/unified-3d/editor/PropLibraryPanel.js?v=cachebust13'),
'playerstudio':  () => import('/engines/unified-3d/editor/PlayerStudioPanel.js?v=cachebust13'),
'npcstudio':     () => import('/engines/unified-3d/editor/NPCStudioPanel.js?v=cachebust13'),
'sculptstudio':  () => import('/engines/unified-3d/editor/SculptStudioPanel.js?v=cachebust13'),
    };

    const MODE_NAMES = {
'fps-3d':        'FPS 3D',
'topdown-3d':    'TOP-DOWN 3D',
'platformer-3d': 'PLATFORMER 3D',
'terrain':       'TERRAIN',
'proplib':       'PROP LIBRARY',
'playerstudio':  'PLAYER STUDIO',
'npcstudio':     'NPC STUDIO',
'sculptstudio':  'SCULPT STUDIO',
    };

    // ── URL params ────────────────────────────────────────────────────
    const params  = new URLSearchParams(window.location.search);
    const mode    = params.get('mode')    || 'fps-3d';
    const project = params.get('project') || '';
    const level   = params.get('level')   || '';

    // ── DOM refs ──────────────────────────────────────────────────────
    const modeSelector  = document.getElementById('mode-selector');
    const statusMode    = document.getElementById('status-mode');
    const statusProject = document.getElementById('status-project');
    const vpModeLabel   = document.getElementById('vp-mode-label');

    // ── Init editor ───────────────────────────────────────────────────
    const viewport = document.getElementById('viewport');
    const editor = new Editor3DCore(viewport, { mode, project, levelId: level });

    editor.init().then(async () => {
console.log('[Editor3D] Core initialised');
modeSelector.value = mode;
statusMode.textContent = MODE_NAMES[mode] || mode;
statusProject.textContent = project ? `Project: ${project}` : 'No project';
vpModeLabel.textContent = MODE_NAMES[mode] || mode;
await loadModePanel(mode);
if (project && level) {
    await editor.loadLevel(project, level);
} else {
    await editor.newLevel();
}

// ── Phase 9: Handle Drag and Drop Drops ───────────────────────────
if (window.RedglitchEventBus) {
    window.RedglitchEventBus.on('drag:drop', (e) => {
        if (e.data.targetId !== 'studio_3d') return;
        
        const payload = e.data.payload;
        if (!editor._levelData) return;
        
        const rect = editor.container.getBoundingClientRect();
        const mouseX = e.data.localX - rect.left;
        const mouseY = e.data.localY - rect.top;
        
        if (mouseX >= 0 && mouseX <= rect.width && mouseY >= 0 && mouseY <= rect.height) {
            const pseudoEvent = { clientX: e.data.localX, clientY: e.data.localY };
            const raycaster = editor._getRaycaster(pseudoEvent);
            
            const plane = new editor.THREE.Plane(new editor.THREE.Vector3(0, 1, 0), 0);
            const target = new editor.THREE.Vector3();
            let intersectPos = [0, 0, 0];
            
            if (raycaster.ray.intersectPlane(plane, target)) {
                intersectPos = [target.x, Math.max(0.5, target.y), target.z];
            }
            
            editor._pushUndo();
            
            if (payload.type === 'sprite' || payload.type === 'image') {
                const id = `geo_${Date.now().toString(36)}`;
                if (!editor._levelData.geometry) editor._levelData.geometry = [];
                editor._levelData.geometry.push({
                    id,
                    shape_type: 'box',
                    type: 'mesh',
                    width: 1, height: 1, depth: 1,
                    position: intersectPos,
                    rotation: [0, 0, 0, 1],
                    scale: [1, 1, 1],
                    colorHex: '#ffffff',
                    castShadow: true,
                    receiveShadow: true
                });
                console.log(`[Editor3D] Dropped Sprite at ${intersectPos}`);
            } else if (payload.type === 'prefab') {
                const id = `entity_${Date.now().toString(36)}`;
                if (!editor._levelData.entities) editor._levelData.entities = [];
                editor._levelData.entities.push({
                    id,
                    type: 'spawn',
                    prefab: payload.name,
                    position: intersectPos
                });
                console.log(`[Editor3D] Dropped Prefab at ${intersectPos}`);
            }
            
            editor._rebuildScene(editor._levelData);
            editor._markDirty();
        }
    });
    
    // --- Phase 10: Global AI Context Bounds ---
    window.RedglitchEventBus.on('ai:context_query', () => {
        let contextStr = '3D Studio is idle.';
        if (editor._levelData) {
            const levelName = editor._levelId || 'untitled';
            const numEntities = editor._levelData.entities ? editor._levelData.entities.length : 0;
            const numGeoms = editor._levelData.geometry ? editor._levelData.geometry.length : 0;
            contextStr = `Editing 3D level: ${levelName} (${numEntities} entities, ${numGeoms} geometry objects). Active tool: ${editor._activeTool}. Selected items: ${editor._selected.length}.`;
        }
        window.RedglitchEventBus.emit('ai:context_response', {
            source: '3D Studio',
            details: contextStr
        });
    });
}
    });

    // ── Mode switching ────────────────────────────────────────────────
    async function loadModePanel(modeId) {
const loader = PANEL_REGISTRY[modeId];
if (!loader) return;
const mod = await loader();
const PanelClass = mod.default;
editor.setModePanel(new PanelClass());
await editor.setMode(modeId);
    }

    // ── Custom tab buttons (visual-only, drive hidden select) ─────────
    document.querySelectorAll('.mode-pill-btn').forEach(btn => {
btn.addEventListener('click', async () => {
    document.querySelectorAll('.mode-pill-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const newMode = btn.dataset.mode;
    modeSelector.value = newMode;
    statusMode.textContent = MODE_NAMES[newMode] || newMode;
    vpModeLabel.textContent = MODE_NAMES[newMode] || newMode;
    await loadModePanel(newMode);
    const url = new URL(window.location);
    url.searchParams.set('mode', newMode);
    history.replaceState(null, '', url);
});
    });
    // sync initial state
    document.querySelectorAll('.mode-pill-btn').forEach(b => b.classList.remove('active'));
    const initTab = document.querySelector(`.mode-pill-btn[data-mode="${mode}"]`);
    if (initTab) initTab.classList.add('active');

    // ── Toolbar buttons ───────────────────────────────────────────────
    document.getElementById('btn-new')?.addEventListener('click', () => editor.newLevel());
    document.getElementById('btn-save')?.addEventListener('click', () => editor.saveLevel());
    document.getElementById('btn-undo')?.addEventListener('click', () => editor.undo());
    document.getElementById('btn-redo')?.addEventListener('click', () => editor.redo());
    document.getElementById('btn-playtest')?.addEventListener('click', () => editor.playtest());
    document.getElementById('btn-load')?.addEventListener('click', () => {
const proj = prompt('Project name:');
const lvl  = prompt('Level ID:');
if (proj && lvl) editor.loadLevel(proj, lvl);
    });
    // ── Import dropdown ────────────────────────────────────────────
    const importBtn = document.getElementById('btn-import');
    const importMenu = document.getElementById('import-menu');
    if (importBtn && importMenu) {
importBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const shown = importMenu.style.display !== 'none';
    importMenu.style.display = shown ? 'none' : 'block';
});
document.addEventListener('click', () => { importMenu.style.display = 'none'; }, { once: false });
importMenu.addEventListener('click', (e) => e.stopPropagation());
document.querySelectorAll('.import-opt').forEach(btn => {
    btn.addEventListener('click', () => {
        importMenu.style.display = 'none';
        const fmt = btn.dataset.format;
        if (fmt === 'gltf')  editor.importGLTF();
        else if (fmt === 'fbx')   editor.importFBX();
        else if (fmt === 'obj')   editor.importOBJ();
        else if (fmt === 'blend') editor.importBlend();
    });
});
    }

    // Keyboard shortcuts (Ctrl+S/Z/Y, F5, Delete) are handled inside Editor3DCore._onKeyDown.

    // Listen for global save
    if (window.parent && window.parent.RedglitchEventBus) {
window.parent.RedglitchEventBus.on('system:global_save', () => {
    if (editor && typeof editor.saveLevel === 'function') {
        editor.saveLevel();
    }
});
    }

    // ── Transform tool buttons (sidebar + viewport toolbar) ───────────

    // Sync UI buttons/HUD only — does NOT call editor.setActiveTool (avoids re-entry)
    function syncToolUI(tool) {

// Viewport mini toolbar
document.querySelectorAll('#vp-toolbar [data-tool]').forEach(b => {
    b.classList.toggle('active', b.dataset.tool === tool);
});
// HUD label
const icons  = { select:'mouse-pointer', move:'arrows-alt', rotate:'sync-alt', scale:'expand-arrows-alt', draw:'pencil-alt' };
const labels = { select:'SELECT', move:'MOVE', rotate:'ROTATE', scale:'SCALE', draw:'DRAW' };
const vpLabel = document.getElementById('vp-tool-label');
if (vpLabel) vpLabel.innerHTML = `<i class="fas fa-${icons[tool]||'mouse-pointer'}" style="font-size:9px;"></i> ${labels[tool]||tool.toUpperCase()}`;
    }

    // Called by button clicks — tells the editor AND syncs UI
    function activateTool(tool) {
editor.setActiveTool(tool); // fires _onToolChanged → syncToolUI (no loop)
    }


    document.querySelectorAll('#vp-toolbar [data-tool]').forEach(btn => {
btn.addEventListener('click', () => activateTool(btn.dataset.tool));
    });

    // Called by the editor when tool changes (keyboard shortcut, programmatic, etc.)
    // Must only call syncToolUI — NOT activateTool — to avoid infinite recursion
    editor._onToolChanged = (tool) => {
syncToolUI(tool);
if (tool !== 'draw') {
    document.querySelectorAll('#mode-tools .draw-btn, #mode-tools .tool-btn').forEach(btn => {
        btn.classList.remove('active');
    });
} else {
    const activeDraw = document.querySelector('#mode-tools .draw-btn.active');
    if (!activeDraw) {
        const pencilBtn = document.querySelector('#mode-tools [data-draw="pencil"]');
        if (pencilBtn) pencilBtn.classList.add('active');
    }
    const activeTool = document.querySelector('#mode-tools .tool-btn.active');
    if (!activeTool) {
        const drawRoomBtn = document.querySelector('#mode-tools [data-tool="draw-room"]');
        if (drawRoomBtn) drawRoomBtn.classList.add('active');
    }
}
    };

    // ── Live object count in status bar ──────────────────────────────
    const statusObjects = document.getElementById('status-objects');
    setInterval(() => {
const count = window.editor3d?.meshGroup?.children?.length ?? 0;
statusObjects.textContent = `${count} object${count !== 1 ? 's' : ''}`;
    }, 1000);

    // ── Expose for debugging ──────────────────────────────────────────
    window.editor3d = editor;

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
        toggleParentCollapsed: (cls, el) => { el?.parentElement?.classList.toggle(cls || 'collapsed'); },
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
        if (fnName === 'toggleParentCollapsed') { SPECIALS.toggleParentCollapsed(args[0], el); return; }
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
