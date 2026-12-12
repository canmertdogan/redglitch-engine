// script_editor.js - Redglitch Code Forge Logic
// Integrated with EventBus, SharedProjectState, and AssetManager

// Integration system references
let eventBus, projectState, assetManager, studioBridge;
const _escapeHtml = window.escapeHtml || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function initializeScriptIntegration() {
    if (typeof window !== 'undefined') {
        eventBus = window.RedglitchEventBus;
        projectState = window.RedglitchProjectState;
        assetManager = window.RedglitchAssetManager;
        
        if (eventBus) {
            // Initialize StudioBridge for IRAB
            if (window.StudioBridge) {
                studioBridge = new window.StudioBridge('code', eventBus);
                registerCodeTools();
            }

            // Listen for script requests from other editors
            eventBus.on('script:request', (event) => {
                const targetPath = event?.data?.scriptPath || event?.scriptPath;
                console.log('[ScriptEditor] Script requested:', targetPath);
                if (targetPath && typeof openFile === 'function') {
                    openFile(targetPath);
                }
            });

            // --- AI INTEGRATION: Code Injection (Legacy Support) ---
            eventBus.on('ai:inject-code', (data) => {
                injectCodeAtBottom(data.code);
            });
            
            // --- Phase 10: Global AI Context Bounds ---
            eventBus.on('ai:context_query', () => {
                let contextStr = 'Code Forge is idle. No file open.';
                if (window.currentFile) {
                    contextStr = `Editing file: ${window.currentFile}`;
                    if (window.editor) {
                        const code = window.editor.getValue();
                        contextStr += `\nSnippet (first 100 chars): ${code.substring(0, 100).replace(/\n/g, ' ')}...`;
                    }
                }
                eventBus.emit('ai:context_response', {
                    source: 'Code Forge',
                    details: contextStr
                });
            });
            
            console.log('[ScriptEditor] EventBus connected');
        }
    }
}

/**
 * Register IRAB tools for Code Forge
 */
function registerCodeTools() {
    // editor.open
    studioBridge.register({
        name: 'open',
        description: 'Open a specific file in the code editor.',
        securityLevel: 'safe',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Path to the file to open.' }
            },
            required: ['path']
        },
        execute: async (args) => {
            await openFile(args.path);
            return { success: true, message: `Opened ${args.path}` };
        }
    });

    // editor.insert
    studioBridge.register({
        name: 'insert',
        description: 'Insert code at the current cursor position or at the end of the file.',
        securityLevel: 'low-risk',
        parameters: {
            type: 'object',
            properties: {
                content: { type: 'string', description: 'The code to insert.' },
                atEnd: { type: 'boolean', description: 'If true, inserts at the end of the file.', default: false }
            },
            required: ['content']
        },
        execute: async (args) => {
            if (args.atEnd) {
                injectCodeAtBottom(args.content);
            } else {
                insertCodeAtCursor(args.content);
            }
            return { success: true };
        }
    });

    // editor.replace
    studioBridge.register({
        name: 'replace',
        description: 'Replace a specific range of code or the entire file content.',
        securityLevel: 'low-risk',
        parameters: {
            type: 'object',
            properties: {
                content: { type: 'string', description: 'The new code content.' },
                range: { 
                    type: 'object', 
                    description: 'Optional range to replace. If omitted, replaces entire file.',
                    properties: {
                        startLine: { type: 'number' },
                        startCol: { type: 'number' },
                        endLine: { type: 'number' },
                        endCol: { type: 'number' }
                    }
                }
            },
            required: ['content']
        },
        execute: async (args) => {
            if (!editor) throw new Error("Editor not ready");
            const model = editor.getModel();
            
            let range;
            if (args.range) {
                range = new monaco.Range(args.range.startLine, args.range.startCol, args.range.endLine, args.range.endCol);
            } else {
                range = model.getFullModelRange();
            }

            const op = { range: range, text: args.content, forceMoveMarkers: true };
            editor.executeEdits("IRAB-Replace", [op]);
            return { success: true };
        }
    });

    // code.document
    studioBridge.register({
        name: 'document',
        description: 'Add JSDoc documentation to the code.',
        securityLevel: 'low-risk',
        parameters: {
            type: 'object',
            properties: {
                documentation: { type: 'string', description: 'The JSDoc string to insert.' },
                line: { type: 'number', description: 'The line number to insert documentation above.' }
            },
            required: ['documentation', 'line']
        },
        execute: async (args) => {
            if (!editor) throw new Error("Editor not ready");
            const range = new monaco.Range(args.line, 1, args.line, 1);
            const op = { range: range, text: args.documentation + "\n", forceMoveMarkers: true };
            editor.executeEdits("IRAB-Doc", [op]);
            return { success: true };
        }
    });
}

function injectCodeAtBottom(code) {
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    const lineCount = model.getLineCount();
    const range = new monaco.Range(lineCount + 1, 1, lineCount + 1, 1);
    const text = "\n\n// --- AI Generated Snippet ---\n" + code + "\n";
    
    const op = {
        range: range,
        text: text,
        forceMoveMarkers: true
    };
    
    editor.executeEdits("AI-Injector", [op]);
    editor.revealLine(model.getLineCount());
    console.log('[ScriptEditor] Code Injected at bottom.');
}

function insertCodeAtCursor(code) {
    if (!editor) return;
    const selection = editor.getSelection();
    const op = {
        range: selection,
        text: code,
        forceMoveMarkers: true
    };
    editor.executeEdits("AI-Injector", [op]);
}

// --- State ---
let editor = null;
let fileTreeData = [];
const openTabs = []; // { path, model, viewState }
let activeTabPath = null;
const expandedPaths = new Set();
let autoSaveTimer = null;
let currentProject = null; // Track active project for path correction

async function loadProjectInfo() {
    try {
        const res = await fetch('/api/projects/current');
        const data = await res.json();
        currentProject = data.name;
        console.log('[ScriptEditor] Active Project:', currentProject);
    } catch(e) {
        console.warn('Failed to load project info', e);
    }
}

// --- Settings Manager ---
const SettingsManager = {
    defaults: {
        theme: 'vs-dark',
        fontFamily: "'JetBrains Mono', Consolas, monospace",
        fontSize: 14,
        wordWrap: false,
        minimap: true,
        autoSave: false
    },
    current: {},
    
    init() {
        const stored = localStorage.getItem('codeForgeSettings');
        if (stored) {
            try {
                this.current = { ...this.defaults, ...JSON.parse(stored) };
            } catch (e) {
                console.warn('[ScriptEditor] Failed to parse codeForgeSettings from localStorage:', e);
                this.current = { ...this.defaults };
            }
        } else {
            this.current = { ...this.defaults };
        }
        this.applyUI();
    },

    save() {
        localStorage.setItem('codeForgeSettings', JSON.stringify(this.current));
    },

    update(key, value) {
        this.current[key] = value;
        this.save();
        this.applyToEditor();
        this.applyUI();
    },

    applyToEditor() {
        if (!editor) return;
        
        monaco.editor.setTheme(this.current.theme);
        editor.updateOptions({
            fontFamily: this.current.fontFamily,
            fontSize: parseInt(this.current.fontSize),
            wordWrap: this.current.wordWrap ? 'on' : 'off',
            minimap: { enabled: this.current.minimap }
        });
        
        // Handle Auto-Save logic update
        if (this.current.autoSave) {
            startAutoSave();
        } else {
            stopAutoSave();
        }
    },

    applyUI() {
        // Update modal inputs to match state
        const setVal = (id, val) => {
            const el = document.getElementById(id);
            if (el) {
                if (el.type === 'checkbox') el.checked = val;
                else el.value = val;
            }
        };

        setVal('set-theme', this.current.theme);
        setVal('set-font', this.current.fontFamily);
        setVal('set-fontsize', this.current.fontSize);
        setVal('set-wordwrap', this.current.wordWrap);
        setVal('set-minimap', this.current.minimap);
        setVal('set-autosave', this.current.autoSave);
        
        // Update Status Bar info (Indentation is usually hardcoded to spaces:4 for now, but could be dynamic)
        const indentEl = document.getElementById('indent-status');
        if (indentEl) indentEl.innerText = "Spaces: 4"; 
    }
};

// --- Monaco Setup ---
require.config({ paths: { 'vs': 'lib/monaco/vs'}});

window.onload = async () => {
    // Initialize integration first
    initializeScriptIntegration();
    SettingsManager.init();
    
    // Load Project Info for path fix
    await loadProjectInfo();
    
    require(['vs/editor/editor.main'], function() {
        // Create Editor
        editor = monaco.editor.create(document.getElementById('monaco-editor'), {
            theme: SettingsManager.current.theme,
            automaticLayout: true,
            fontFamily: SettingsManager.current.fontFamily,
            fontSize: SettingsManager.current.fontSize,
            fontLigatures: true,
            minimap: { enabled: SettingsManager.current.minimap },
            wordWrap: SettingsManager.current.wordWrap ? 'on' : 'off',
            padding: { top: 15 },
            scrollBeyondLastLine: false,
            renderWhitespace: "selection",
            cursorBlinking: "phase",
            cursorSmoothCaretAnimation: true,
            smoothScrolling: true
        });

        // Add custom save command
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
            saveActiveFile();
            if (window.parent && window.parent.RedglitchEventBus) {
                window.parent.RedglitchEventBus.emit('system:project:save_request');
            }
        });

        // Add AI Chat toggle command
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => {
            if (window.parent && window.parent.RedglitchEventBus) {
                window.parent.RedglitchEventBus.emit('ai:toggle_chat');
            }
        });

        // Cursor Position Update
        editor.onDidChangeCursorPosition(e => {
            document.getElementById('cursor-pos').innerText = `LN ${e.position.lineNumber}, COL ${e.position.column}`;
            if (window.parent && window.parent.RedglitchEventBus) {
                window.parent.RedglitchEventBus.emit('editor:cursor:moved', { line: e.position.lineNumber, col: e.position.column });
            }
        });
        
        // Auto-Save Hook (Debounced)
        editor.onDidChangeModelContent(() => {
            if (window.parent && window.parent.RedglitchEventBus && activeTabPath) {
                window.parent.RedglitchEventBus.emit('editor:file:changed', { path: activeTabPath });
            }
            if (SettingsManager.current.autoSave) {
                if (autoSaveTimer) clearTimeout(autoSaveTimer);
                autoSaveTimer = setTimeout(() => {
                    saveActiveFile(true); // silent save
                }, 2000);
            }
        });

        // Initial Load
        loadTree();
        
        // Default expand useful folders
        expandedPaths.add('public');
        expandedPaths.add('public/base_game');

        // Auto-open file requested via URL query parameter (?file=...)
        const urlParams = new URLSearchParams(window.location.search);
        const initialFile = urlParams.get('file');
        if (initialFile && typeof openFile === 'function') {
            openFile(initialFile);
        }
        
        // Apply Welcome Screen Logic
        updateLayoutState();

        // --- AI Ghost Text Provider ---
        monaco.languages.registerInlineCompletionsProvider('javascript', {
            provideInlineCompletions: async (model, position, context, token) => {
                // Only trigger if RedglitchAIInstance is ready (local or parent Studio shell)
                const ai = window.RedglitchAIInstance || window.parent?.RedglitchAIInstance;
                if (!ai || !ai.isInitialized || typeof ai.suggest !== 'function') return { items: [] };
                
                // Debounce simple typing for 500ms
                if (context.triggerKind === monaco.languages.InlineCompletionTriggerKind.Automatic) {
                    await new Promise(resolve => setTimeout(resolve, 500));
                    if (token.isCancellationRequested) {
                        return { items: [] };
                    }
                }

                const textUntilPosition = model.getValueInRange({
                    startLineNumber: 1, startColumn: 1,
                    endLineNumber: position.lineNumber, endColumn: position.column
                });
                
                const textAfterPosition = model.getValueInRange({
                    startLineNumber: position.lineNumber, startColumn: position.column,
                    endLineNumber: model.getLineCount(), endColumn: model.getLineMaxColumn(model.getLineCount())
                });

                try {
                    const suggestion = await ai.suggest(textUntilPosition, textAfterPosition, activeTabPath || 'script.js');
                    if (suggestion && !token.isCancellationRequested) {
                        return {
                            items: [{
                                insertText: suggestion,
                                range: new monaco.Range(
                                    position.lineNumber, position.column,
                                    position.lineNumber, position.column
                                )
                            }]
                        };
                    }
                } catch (e) {
                    console.warn('[GhostText] Failed:', e);
                }
                return { items: [] };
            },
            freeInlineCompletions: () => {}
        });
    });
};

// --- File Explorer ---

async function loadTree() {
    try {
        const res = await fetch('/api/ide/tree');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        fileTreeData = Array.isArray(data) ? data : (data?.tree || []);
        renderTree();
    } catch (e) {
        console.error(e);
        document.getElementById('status-msg').innerText = "TREE LOAD FAILED";
        document.getElementById('status-msg').style.color = '#e74c3c';
    }
}

function renderTree() {
    const container = document.getElementById('file-tree');
    container.innerHTML = '';

    function sortNodes(nodes) {
        if (!Array.isArray(nodes)) return [];
        return nodes.sort((a,b) => {
            if (a.type === b.type) return a.name.localeCompare(b.name);
            return a.type === 'dir' ? -1 : 1;
        });
    }

    function build(node, depth) {
        // Skip hidden/system folders
        if (node.name === 'node_modules' || node.name === '.git' || node.name === '.gemini') return;

        const div = document.createElement('div');
        div.className = 'tree-node';
        if (node.path === activeTabPath) div.classList.add('active');
        div.style.paddingLeft = `${10 + depth * 15}px`;

        // Icons
        let icon = '';
        let arrow = '';
        if (node.type === 'dir') {
            const isExpanded = expandedPaths.has(node.path);
            icon = isExpanded ? '📂' : '📁';
            // Pixel arrow
            arrow = `<span style="font-size:12px; width:12px; display:inline-block; color:#666;">${isExpanded ? '▼' : '▶'}</span>`;
        } else {
            icon = getIconForFile(node.name);
            arrow = `<span style="width:12px; display:inline-block;"></span>`; // spacer
        }

        div.innerHTML = `${arrow} <span class="icon">${icon}</span><span>${escapeHtml(node.name)}</span>`;

        // Interactions
        if (node.type === 'dir') {
            div.onclick = (e) => {
                e.stopPropagation();
                if (expandedPaths.has(node.path)) {
                    expandedPaths.delete(node.path);
                } else {
                    expandedPaths.add(node.path);
                }
                renderTree();
            };
        } else {
            div.onclick = () => openFile(node.path);
        }

        container.appendChild(div);

        // Render Children if expanded
        if (node.type === 'dir' && expandedPaths.has(node.path) && node.children) {
            sortNodes(node.children).forEach(c => build(c, depth + 1));
        }
    }

    sortNodes(fileTreeData).forEach(n => build(n, 0));
}

function getIconForFile(name) {
    if (name.endsWith('.js')) return '📄'; // JS
    if (name.endsWith('.html')) return '🌐'; // HTML
    if (name.endsWith('.css')) return '#'; // CSS
    if (name.endsWith('.json')) return '{}'; // JSON
    if (name.endsWith('.md')) return 'ℹ️'; // MD
    return '📄';
}

// --- Tab System ---

async function openFile(path) {
    // Check if already open
    const existing = openTabs.find(t => t.path === path);
    if (existing) {
        setActiveTab(path);
        return;
    }

    // Fix for project paths when active project is set
    let requestPath = path;
    if (currentProject && path.startsWith(`projects/${currentProject}/`)) {
        requestPath = path.replace(`projects/${currentProject}/`, '');
        console.log(`[ScriptEditor] Adjusted path: ${path} -> ${requestPath}`);
    }

    // Load Content
    try {
        const res = await fetch(`/api/ide/read?file=${encodeURIComponent(requestPath)}`);
        if (!res.ok) throw new Error("Load failed");
        const text = await res.text();

        // Create Model
        const ext = path.split('.').pop();
        const lang = getMonacoLanguage(ext);
        const model = monaco.editor.createModel(text, lang);

        openTabs.push({ path, model, viewState: null });
        renderTabs();
        setActiveTab(path);
    } catch (e) {
        setStatus("ERROR LOADING FILE", true);
    }
}

function setActiveTab(path) {
    if (activeTabPath === path) return;

    // Save view state of current
    const currentTab = openTabs.find(t => t.path === activeTabPath);
    if (currentTab) {
        currentTab.viewState = editor.saveViewState();
    }

    activeTabPath = path;
    window.currentFile = path;
    const newTab = openTabs.find(t => t.path === path);
    
    if (newTab) {
        editor.setModel(newTab.model);
        if (newTab.viewState) editor.restoreViewState(newTab.viewState);
        editor.focus();
        
        setStatus(`EDITING: ${path}`);
        
        // Update Lang Status
        const ext = path.split('.').pop().toUpperCase();
        document.getElementById('lang-status').innerText = ext || 'TXT';

        if (window.parent && window.parent.RedglitchEventBus) {
            window.parent.RedglitchEventBus.emit('editor:file:opened', { path: path });
        }
    }

    renderTabs();
    updateLayoutState();
    
    // Update Tree Highlight
    document.querySelectorAll('.tree-node').forEach(n => n.classList.remove('active'));
    renderTree(); 
}

function closeTab(path, e) {
    if (e) e.stopPropagation();
    
    const idx = openTabs.findIndex(t => t.path === path);
    if (idx === -1) return;

    const tab = openTabs[idx];
    tab.model.dispose(); // Cleanup model
    openTabs.splice(idx, 1);

    if (activeTabPath === path) {
        // Switch to neighbor
        if (openTabs.length > 0) {
            const next = openTabs[Math.max(0, idx - 1)];
            setActiveTab(next.path);
        } else {
            activeTabPath = null;
            editor.setModel(null);
            setStatus("READY");
        }
    }
    renderTabs();
    updateLayoutState();
}

function closeAllTabs() {
    // Close in reverse to avoid index issues
    for (let i = openTabs.length - 1; i >= 0; i--) {
        openTabs[i].model.dispose();
    }
    openTabs.length = 0;
    activeTabPath = null;
    editor.setModel(null);
    setStatus("READY");
    renderTabs();
    updateLayoutState();
}

function closeActiveTab() {
    if (activeTabPath) closeTab(activeTabPath);
}

function renderTabs() {
    const container = document.getElementById('tabs');
    container.innerHTML = '';

    openTabs.forEach(t => {
        const div = document.createElement('div');
        div.className = `tab ${t.path === activeTabPath ? 'active' : ''}`;
        div.onclick = () => setActiveTab(t.path);
        
        const name = t.path.split(/[/\\]/).pop();
        const safePath = t.path.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        div.innerHTML = `
            <span>${_escapeHtml(name)}</span>
            <span class="tab-close" onclick="window.scriptEditor.closeTab('${safePath}', event)">×</span>
        `;
        container.appendChild(div);
    });
}

function updateLayoutState() {
    const welcome = document.getElementById('welcome-screen');
    const hasTabs = openTabs.length > 0;
    
    if (hasTabs) {
        welcome.style.display = 'none';
        if (editor) editor.layout(); // Refresh layout when showing
    } else {
        welcome.style.display = 'flex';
    }
}

// --- Actions ---

async function saveActiveFile(silent = false) {
    if (!activeTabPath) return;
    
    const tab = openTabs.find(t => t.path === activeTabPath);
    const content = tab.model.getValue();

    if (!silent) setStatus("SAVING...", false, true);

    try {
        const res = await fetch('/api/ide/write', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ file: activeTabPath, content })
        });
        
        if (res.ok) {
            if (!silent) setStatus("SAVED SUCCESSFULLY");
        } else throw new Error("Save failed");
    } catch (e) {
        setStatus("SAVE FAILED", true);
        console.error(e);
    }
}

async function saveAllFiles(silent = false) {
    if (openTabs.length === 0) return;
    if (!silent) setStatus("SAVING ALL...", false, true);
    let successCount = 0;
    
    for (const tab of openTabs) {
        try {
            const content = tab.model.getValue();
            const res = await fetch('/api/ide/write', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ file: tab.path, content })
            });
            if (res.ok) successCount++;
            else console.error(`Failed to save ${tab.path}`);
        } catch (e) {
            console.error(`Failed to save ${tab.path}`, e);
        }
    }
    
    if (successCount === openTabs.length) {
        if (!silent) setStatus("ALL SAVED SUCCESSFULLY");
    } else {
        setStatus(`SAVED ${successCount}/${openTabs.length}`, true);
    }
}

function triggerEditorAction(actionId) {
    if (!editor) return;
    
    if (actionId === 'undo') editor.trigger('keyboard', 'undo', null);
    else if (actionId === 'redo') editor.trigger('keyboard', 'redo', null);
    else {
        const action = editor.getAction(actionId);
        if (action) action.run();
    }
}

function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const isHidden = sidebar.style.display === 'none';
    sidebar.style.display = isHidden ? 'flex' : 'none';
    if (editor) editor.layout();
}

function showSettings() {
    document.getElementById('settings-modal').classList.add('active');
    document.getElementById('modal-overlay').classList.add('active');
}

function closeSettings() {
    document.getElementById('settings-modal').classList.remove('active');
    document.getElementById('modal-overlay').classList.remove('active');
}

// Global update setting function called by HTML inputs
window.updateSetting = function(key, value) {
    SettingsManager.update(key, value);
};

window.toggleMinimap = function() {
    updateSetting('minimap', !SettingsManager.current.minimap);
};

window.toggleWordWrap = function() {
    updateSetting('wordWrap', !SettingsManager.current.wordWrap);
};

window.changeFontSize = function(delta) {
    const newSize = Math.max(8, Math.min(32, parseInt(SettingsManager.current.fontSize) + delta));
    updateSetting('fontSize', newSize);
};

window.showShortcuts = function() {
    editor.getAction('editor.action.showAccessibilityHelp').run();
};

function startAutoSave() {
    // Logic handled in model change listener
}

function stopAutoSave() {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
}

function setStatus(msg, isError = false, isWarn = false) {
    const el = document.getElementById('status-msg');
    el.innerText = msg;
    el.style.color = isError ? '#e74c3c' : (isWarn ? '#ff0000' : 'var(--accent)');
}

function getMonacoLanguage(ext) {
    switch (ext) {
        case 'js': return 'javascript';
        case 'html': return 'html';
        case 'css': return 'css';
        case 'json': return 'json';
        case 'md': return 'markdown';
        case 'xml': return 'xml';
        default: return 'plaintext';
    }
}

// Global hook
window.scriptEditor = { closeTab };
window.loadTree = loadTree;
window.saveActiveFile = saveActiveFile;
window.saveAllFiles = saveAllFiles;
window.closeActiveTab = closeActiveTab;
window.closeAllTabs = closeAllTabs;
window.triggerEditorAction = triggerEditorAction;
window.toggleSidebar = toggleSidebar;
window.showSettings = showSettings;
window.closeSettings = closeSettings;

// Listen for global save
if (window.parent && window.parent.RedglitchEventBus) {
    window.parent.RedglitchEventBus.on('system:global_save', () => {
        if (typeof saveAllFiles === 'function') {
            saveAllFiles(true);
        }
    });

    window.parent.RedglitchEventBus.on('ai:command:request', (payload) => {
        const req = payload?.data || payload;
        const method = req?.method;
        const params = req?.params || {};
        if (method === 'insert' && editor && typeof params.content === 'string') {
            const content = params.content;
            const position = editor.getPosition() || { lineNumber: 1, column: 1 };
            
            // Execute the edit operation
            editor.executeEdits("ai-assistant", [{
                range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column),
                text: content,
                forceMoveMarkers: true
            }]);
            
            // Format document optionally
            editor.getAction('editor.action.formatDocument')?.run();
            editor.focus();
        }
    });
}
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
