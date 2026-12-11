
// localization_editor.js - Professional Localization Studio
// Algorithm Studio Design Language Integration
// Integrated with EventBus, SharedProjectState, and AssetManager

// Integration system references
let eventBus, projectState, assetManager;
const _escapeHtml = window.escapeHtml || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

function initializeLocalizationIntegration() {
    if (typeof window !== 'undefined') {
        eventBus = window.RedglitchEventBus;
        projectState = window.RedglitchProjectState;
        assetManager = window.RedglitchAssetManager;
        
        if (eventBus) {
            // Listen for dialogue updates to sync localization keys
            eventBus.on('dialogue:*', (event) => {
                console.log('[LocalizationEditor] Dialogue updated:', event.data);
            });
            
            console.log('[LocalizationEditor] EventBus connected');
        }
    }
}

function broadcastLocalizationUpdate(key, action = 'updated') {
    if (eventBus) {
        eventBus.emit(`localization:${action}`, {
            key: key,
            timestamp: Date.now()
        });
    }
    
    if (projectState) {
        projectState.set('localization.lastModified', Date.now());
    }
}

class LocalizationEditor {
    constructor() {
        // Localization data structure
        this.data = {
            // UI Elements
            "ui.start_game": { "EN": "START GAME", "TR": "OYUNA BAŞLA", "RU": "НАЧАТЬ ИГРУ" },
            "ui.continue": { "EN": "CONTINUE", "TR": "DEVAM ET", "RU": "ПРОДОЛЖИТЬ" },
            "ui.settings": { "EN": "SETTINGS", "TR": "AYARLAR", "RU": "НАСТРОЙКИ" },
            "ui.quit": { "EN": "QUIT", "TR": "ÇIKIŞ", "RU": "ВЫХОД" },
            
            // Game Messages
            "game.welcome": { "EN": "Welcome to the adventure!", "TR": "Maceraya hoş geldiniz!", "RU": "Добро пожаловать в приключение!" },
            "game.level_complete": { "EN": "Level Complete!", "TR": "Bölüm Tamamlandı!", "RU": "Уровень завершен!" },
            "game.game_over": { "EN": "Game Over", "TR": "Oyun Bitti", "RU": "Игра окончена" },
            
            // Character Dialogue
            "npc.merchant.greeting": { "EN": "Hello, traveler! What can I do for you?", "TR": "Merhaba yolcu! Size nasıl yardım edebilirim?", "RU": "Привет, путешественник! Чем могу помочь?" },
            "npc.guard.halt": { "EN": "Halt! Who goes there?", "TR": "Dur! Kim var orada?", "RU": "Стой! Кто идет?" }
        };
        
        // Supported languages with metadata
        this.languages = {
            "EN": { name: "English", flag: "🇺🇸", rtl: false },
            "TR": { name: "Türkçe", flag: "🇹🇷", rtl: false },
            "RU": { name: "Русский", flag: "🇷🇺", rtl: false },
            "AR": { name: "العربية", flag: "🇸🇦", rtl: true },
            "DE": { name: "Deutsch", flag: "🇩🇪", rtl: false },
            "FR": { name: "Français", flag: "🇫🇷", rtl: false },
            "ES": { name: "Español", flag: "🇪🇸", rtl: false },
            "IT": { name: "Italiano", flag: "🇮🇹", rtl: false },
            "JA": { name: "日本語", flag: "🇯🇵", rtl: false },
            "KO": { name: "한국어", flag: "🇰🇷", rtl: false }
        };
        
        this.activeLanguages = ["EN", "TR", "RU"]; // Currently enabled languages
        this.selectedLanguages = new Set(this.activeLanguages); // For filtering
        this.searchQuery = "";
        this.isDirty = false; // Track unsaved changes
        this._savePromise = null;
        this._storedLanguages = this._loadStoredLanguages();
        
        // DOM references
        this.dom = {
            headerRow: document.getElementById('header-row'),
            tableBody: document.getElementById('table-body'),
            langList: document.getElementById('lang-list'),
            searchInput: document.getElementById('search-input'),
            statusText: document.getElementById('status-text'),
            keyCount: document.getElementById('key-count'),
            langCount: document.getElementById('lang-count'),
            totalKeys: document.getElementById('total-keys'),
            totalLangs: document.getElementById('total-langs'),
            completionRate: document.getElementById('completion-rate')
        };
        
        this.init();
    }
    
    async init() {
        console.log("Localization Studio initializing...");
        
        // Initialize integration first
        initializeLocalizationIntegration();
        
        // Load existing localization data
        await this.loadProject();
        
        // Setup event listeners
        this.setupEventListeners();
        
        // Apply stored languages if saved (uppercased)
        if (this._storedLanguages && this._storedLanguages.length > 0) {
            const merged = [...new Set([...this._storedLanguages, ...this.activeLanguages])];
            this.activeLanguages = merged;
            this.selectedLanguages = new Set(this._storedLanguages);
        }

        // Initial render
        this.render();
        
        console.log("Localization Studio ready");
        this.updateStatus("LOCALIZATION STUDIO READY");
    }

    _loadStoredLanguages() {
        try {
            const raw = localStorage.getItem('redglitch_localization_langs');
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return null;
            const normalized = parsed
                .map(s => String(s || '').trim().toUpperCase())
                .filter(code => code && this.languages[code]);
            return normalized.length ? [...new Set(normalized)] : null;
        } catch (e) {
            return null;
        }
    }

    _saveStoredLanguages(langs) {
        try {
            const normalized = langs.map(s => String(s || '').trim().toUpperCase()).filter(Boolean);
            localStorage.setItem('redglitch_localization_langs', JSON.stringify([...new Set(normalized)]));
        } catch (e) {}
    }

    setupEventListeners() {
        // Global Studio Save listener
        const globalBus = (window.parent && window.parent !== window && window.parent.RedglitchEventBus) || eventBus;
        if (globalBus) {
            globalBus.on('system:global_save', () => {
                if (this.isDirty) {
                    this.saveProject();
                }
            });
        }

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey) {
                switch (e.key.toLowerCase()) {
                    case 's':
                        e.preventDefault();
                        this.saveProject();
                        break;
                    case 'n':
                        e.preventDefault();
                        this.newProject();
                        break;
                    case 'o':
                        e.preventDefault();
                        this.loadProject();
                        break;
                    case 'k':
                        e.preventDefault();
                        this.addKey();
                        break;
                    case 'l':
                        e.preventDefault();
                        this.addLanguage();
                        break;
                }
            }
        });
        
        // Auto-save on changes
        setInterval(() => {
            if (this.isDirty) {
                this.autoSave();
            }
        }, 30000); // Auto-save every 30 seconds
    }
    
    async loadProject() {
        try {
            // Try to load from Redglitch project structure
            const response = await fetch('/dunyalar/definitions/locales.json');
            if (response.ok) {
                const loadedData = await response.json();
                this.data = loadedData;
                
                // Extract active languages from data (normalized uppercase)
                const foundLangs = new Set();
                Object.values(this.data).forEach(translations => {
                    Object.keys(translations || {}).forEach(lang => {
                        const code = String(lang || '').trim().toUpperCase();
                        if (code) foundLangs.add(code);
                    });
                });
                const stored = this._loadStoredLanguages();
                const merged = stored ? [...new Set([...stored, ...foundLangs])] : Array.from(foundLangs);
                this.activeLanguages = merged.length ? merged : ["EN"];
                this.selectedLanguages = new Set(stored || this.activeLanguages);
                
                this.updateStatus("PROJECT LOADED SUCCESSFULLY");
            } else {
                this.updateStatus("USING DEFAULT LOCALIZATION DATA");
            }
        } catch (error) {
            console.warn("Could not load project localization:", error);
            this.updateStatus("USING DEFAULT LOCALIZATION DATA");
        }
    }
    
    async saveProject() {
        if (this._savePromise) return this._savePromise;
        this._savePromise = (async () => {
            try {
                // Save to Redglitch project structure
                const response = await fetch('/api/ide/write', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        file: 'dunyalar/definitions/locales.json',
                        content: JSON.stringify(this.data, null, 2)
                    })
                });
                
                if (response.ok) {
                    this.isDirty = false;
                    this.updateStatus("PROJECT SAVED SUCCESSFULLY");
                    broadcastLocalizationUpdate(null, 'saved');
                } else {
                    throw new Error("Save failed");
                }
            } catch (error) {
                console.error("Save error:", error);
                this.updateStatus("ERROR: COULD NOT SAVE PROJECT");
            }
        })();
        try {
            return await this._savePromise;
        } finally {
            this._savePromise = null;
        }
    }

    async save() {
        return this.saveProject();
    }

    exit() {
        if (this.isDirty && !confirm('Unsaved localization changes will be lost. Close anyway?')) {
            return;
        }
        if (window.parent && typeof window.parent.closeWindow === 'function') {
            window.parent.closeWindow('win-loc');
        } else {
            window.close();
        }
    }
    
    autoSave() {
        // Perform auto-save without user notification
        this.saveProject().then(() => {
            console.log("Auto-saved localization data");
        });
    }
    
    newProject() {
        if (this.isDirty && !confirm("UNSAVED CHANGES WILL BE LOST. CONTINUE?")) {
            return;
        }
        
        this.data = {
            "ui.start_game": { "EN": "START GAME" },
            "ui.continue": { "EN": "CONTINUE" },
            "ui.settings": { "EN": "SETTINGS" }
        };
        
        this.activeLanguages = ["EN"];
        this.selectedLanguages = new Set(["EN"]);
        this.isDirty = true;
        this.render();
        this.updateStatus("NEW PROJECT CREATED");
    }
    
    render() {
        this.renderLanguageList();
        this.renderTable();
        this.updateStatistics();
    }
    
    renderLanguageList() {
        this.dom.langList.innerHTML = '';
        
        this.activeLanguages.forEach(langCode => {
            const langInfo = this.languages[langCode];
            const item = document.createElement('div');
            item.className = 'lang-item';
            if (this.selectedLanguages.has(langCode)) {
                item.classList.add('active');
            }
            
            const completionRate = this.calculateLanguageCompletion(langCode);
            
            item.innerHTML = `
                <div class="lang-flag">${_escapeHtml(langInfo?.flag || '🏳️')}</div>
                <div style="flex: 1;">
                    <div>${_escapeHtml(langCode)}</div>
                    <div style="font-size: 0.8rem; color: #666;">${_escapeHtml(langInfo?.name || langCode)}</div>
                </div>
                <div class="lang-stats">${completionRate}%</div>
            `;
            
            item.onclick = () => this.toggleLanguageFilter(langCode);
            this.dom.langList.appendChild(item);
        });
    }
    
    renderTable() {
        // Render header
        this.renderTableHeader();
        
        // Render rows
        this.dom.tableBody.innerHTML = '';
        
        const filteredKeys = this.getFilteredKeys();
        filteredKeys.forEach(key => {
            this.renderTableRow(key);
        });
    }
    
    renderTableHeader() {
        let headerHtml = '<th class="key-header">TRANSLATION KEY</th>';
        
        this.activeLanguages.forEach(langCode => {
            if (this.selectedLanguages.has(langCode)) {
                const langInfo = this.languages[langCode];
                headerHtml += `
                    <th class="lang-header">
                        ${_escapeHtml(langInfo?.flag || '🏳️')} ${_escapeHtml(langCode)}
                        <div style="font-size: 0.8rem; color: #666; text-transform: none;">${_escapeHtml(langInfo?.name || langCode)}</div>
                    </th>
                `;
            }
        });
        
        headerHtml += '<th class="action-header">ACTION</th>';
        this.dom.headerRow.innerHTML = headerHtml;
    }
    
    renderTableRow(key) {
        const row = document.createElement('tr');
        row.className = 'table-row';
        
        // Key cell
        const keyCell = document.createElement('td');
        keyCell.className = 'key-cell';
        keyCell.textContent = key;
        keyCell.title = key;
        row.appendChild(keyCell);
        
        // Language cells
        this.activeLanguages.forEach(langCode => {
            if (this.selectedLanguages.has(langCode)) {
                const textCell = document.createElement('td');
                textCell.className = 'text-cell';
                
                const input = document.createElement('textarea');
                input.className = 'text-input';
                input.value = this.data[key]?.[langCode] || '';
                input.rows = 1;
                
                // Handle RTL languages
                if (this.languages[langCode]?.rtl) {
                    input.classList.add('rtl');
                }
                
                // Mark missing translations
                if (!input.value.trim()) {
                    input.classList.add('missing');
                }
                
                // Auto-resize textarea
                input.addEventListener('input', (e) => {
                    e.target.style.height = 'auto';
                    e.target.style.height = Math.max(40, e.target.scrollHeight) + 'px';
                    
                    // Update data
                    if (!this.data[key]) this.data[key] = {};
                    this.data[key][langCode] = e.target.value;
                    this.isDirty = true;
                    
                    // Update missing class
                    if (e.target.value.trim()) {
                        e.target.classList.remove('missing');
                    } else {
                        e.target.classList.add('missing');
                    }
                    
                    this.updateStatistics();
                });
                
                textCell.appendChild(input);
                row.appendChild(textCell);
            }
        });
        
        // Action cell
        const actionCell = document.createElement('td');
        actionCell.className = 'action-cell';
        actionCell.innerHTML = '<i class="fas fa-trash"></i>';
        actionCell.title = 'Delete Key';
        actionCell.onclick = () => this.deleteKey(key);
        row.appendChild(actionCell);
        
        this.dom.tableBody.appendChild(row);
    }
    
    getFilteredKeys() {
        let keys = Object.keys(this.data);
        
        // Apply search filter
        if (this.searchQuery.trim()) {
            const query = this.searchQuery.toLowerCase();
            keys = keys.filter(key => 
                key.toLowerCase().includes(query) ||
                Object.values(this.data[key] || {}).some(text => 
                    text.toLowerCase().includes(query)
                )
            );
        }
        
        return keys.sort();
    }
    
    calculateLanguageCompletion(langCode) {
        const totalKeys = Object.keys(this.data).length;
        if (totalKeys === 0) return 100;
        
        const translatedKeys = Object.keys(this.data).filter(key => {
            const translation = this.data[key]?.[langCode];
            return translation && translation.trim().length > 0;
        }).length;
        
        return Math.round((translatedKeys / totalKeys) * 100);
    }
    
    toggleLanguageFilter(langCode) {
        if (this.selectedLanguages.has(langCode)) {
            this.selectedLanguages.delete(langCode);
        } else {
            this.selectedLanguages.add(langCode);
        }
        this.render();
    }
    
    filterKeys(query) {
        this.searchQuery = query;
        this.renderTable();
        this.updateStatistics();
    }
    
    updateStatistics() {
        const totalKeys = Object.keys(this.data).length;
        const totalLangs = this.activeLanguages.length;
        
        // Calculate overall completion
        let totalTranslations = 0;
        let completedTranslations = 0;
        
        Object.keys(this.data).forEach(key => {
            this.activeLanguages.forEach(lang => {
                totalTranslations++;
                if (this.data[key]?.[lang]?.trim()) {
                    completedTranslations++;
                }
            });
        });
        
        const completionRate = totalTranslations > 0 ? 
            Math.round((completedTranslations / totalTranslations) * 100) : 100;
        
        // Update DOM
        this.dom.keyCount.textContent = totalKeys;
        this.dom.langCount.textContent = totalLangs;
        this.dom.totalKeys.textContent = totalKeys;
        this.dom.totalLangs.textContent = totalLangs;
        this.dom.completionRate.textContent = completionRate + '%';
    }
    
    updateStatus(message) {
        this.dom.statusText.textContent = message;
        console.log("Localization Studio:", message);
    }
    
    // Menu Actions
    addKey() {
        const key = prompt("ENTER TRANSLATION KEY (e.g., ui.menu.start):");
        if (!key || key.trim() === '') return;
        
        const cleanKey = key.trim();
        
        if (this.data[cleanKey]) {
            alert("KEY ALREADY EXISTS!");
            return;
        }
        
        this.data[cleanKey] = {};
        this.isDirty = true;
        this.render();
        this.updateStatus(`KEY ADDED: ${cleanKey.toUpperCase()}`);
    }
    
    deleteKey(key) {
        if (!confirm(`DELETE KEY '${key}'?`)) return;
        
        delete this.data[key];
        this.isDirty = true;
        this.render();
        this.updateStatus(`KEY DELETED: ${key.toUpperCase()}`);
    }
    
    addLanguage() {
        const availableLangs = Object.keys(this.languages).filter(lang => 
            !this.activeLanguages.includes(lang)
        );
        
        if (availableLangs.length === 0) {
            alert("ALL SUPPORTED LANGUAGES ARE ALREADY ADDED!");
            return;
        }
        
        const langCode = prompt(`ENTER LANGUAGE CODE:\nAvailable: ${availableLangs.join(', ')}`);
        if (!langCode) return;
        
        const cleanLangCode = langCode.trim().toUpperCase();
        
        if (!this.languages[cleanLangCode]) {
            alert("UNSUPPORTED LANGUAGE CODE!");
            return;
        }
        
        if (this.activeLanguages.includes(cleanLangCode)) {
            alert("LANGUAGE ALREADY EXISTS!");
            return;
        }
        
        this.activeLanguages.push(cleanLangCode);
        this.selectedLanguages.add(cleanLangCode);
        this._saveStoredLanguages(this.activeLanguages);
        this.isDirty = true;
        this.render();
        this.updateStatus(`LANGUAGE ADDED: ${cleanLangCode}`);
    }
    
    findMissingTranslations() {
        const missing = [];
        
        Object.keys(this.data).forEach(key => {
            this.activeLanguages.forEach(lang => {
                if (!this.data[key]?.[lang]?.trim()) {
                    missing.push({ key, lang });
                }
            });
        });
        
        if (missing.length === 0) {
            alert("NO MISSING TRANSLATIONS FOUND!");
            return;
        }
        
        const report = missing.map(item => `${item.key} (${item.lang})`).join('\n');
        alert(`MISSING TRANSLATIONS (${missing.length}):\n\n${report}`);
    }
    
    validateAll() {
        let issues = 0;
        
        // Check for empty keys
        Object.keys(this.data).forEach(key => {
            this.activeLanguages.forEach(lang => {
                if (!this.data[key]?.[lang]?.trim()) {
                    issues++;
                }
            });
        });
        
        if (issues === 0) {
            alert("ALL TRANSLATIONS ARE VALID!");
        } else {
            alert(`VALIDATION COMPLETE\n\nIssues found: ${issues} missing translations`);
        }
        
        this.updateStatus(`VALIDATION COMPLETE: ${issues} ISSUES FOUND`);
    }
    
    exportToCSV() {
        let csv = 'Key,' + this.activeLanguages.join(',') + '\n';
        
        Object.keys(this.data).sort().forEach(key => {
            const row = [key];
            this.activeLanguages.forEach(lang => {
                const text = this.data[key]?.[lang] || '';
                row.push(`"${text.replace(/"/g, '""')}"`);
            });
            csv += row.join(',') + '\n';
        });
        
        // Download CSV
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'localization.csv';
        a.click();
        URL.revokeObjectURL(url);
        
        this.updateStatus("EXPORTED TO CSV");
    }
    
    importFromCSV() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.csv';
        input.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    this.parseCSV(event.target.result);
                    this.updateStatus("IMPORTED FROM CSV");
                } catch (error) {
                    alert("ERROR IMPORTING CSV: " + error.message);
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }
    
    parseCSV(csvText) {
        const normalized = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const lines = normalized.split('\n').filter(line => line.trim());
        if (lines.length < 2) throw new Error("Invalid CSV format");
        
        const headers = this.parseCSVLine(lines[0]).map(h => h.trim());
        const languages = headers.slice(1).map(l => l.toUpperCase()).filter(Boolean); // Skip 'Key' column
        if (languages.length === 0) throw new Error("CSV missing language columns");
        
        // Update active languages
        this.activeLanguages = languages;
        this.selectedLanguages = new Set(languages);
        
        // Parse data
        const newData = {};
        for (let i = 1; i < lines.length; i++) {
            const cells = this.parseCSVLine(lines[i]);
            if (cells.length >= 1 && cells[0]) {
                const key = cells[0];
                newData[key] = {};
                
                for (let j = 1; j < cells.length && j <= languages.length; j++) {
                    newData[key][languages[j-1]] = cells[j];
                }
            }
        }
        
        this.data = newData;
        this.isDirty = true;
        this.render();
    }
    
    parseCSVLine(line) {
        const cleanLine = String(line || '').replace(/\r$/, '');
        const result = [];
        let current = '';
        let inQuotes = false;
        
        for (let i = 0; i < cleanLine.length; i++) {
            const char = cleanLine[i];
            if (inQuotes) {
                if (char === '"') {
                    if (cleanLine[i + 1] === '"') {
                        current += '"';
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    current += char;
                }
            } else {
                if (char === '"') {
                    inQuotes = true;
                } else if (char === ',') {
                    result.push(current.trim());
                    current = '';
                } else {
                    current += char;
                }
            }
        }
        result.push(current.trim());
        return result;
    }
    
    generateReport() {
        const report = {
            totalKeys: Object.keys(this.data).length,
            totalLanguages: this.activeLanguages.length,
            completionByLanguage: {}
        };
        
        this.activeLanguages.forEach(lang => {
            report.completionByLanguage[lang] = this.calculateLanguageCompletion(lang);
        });
        
        const reportText = `LOCALIZATION REPORT
        
Total Keys: ${report.totalKeys}
Total Languages: ${report.totalLanguages}

Completion by Language:
${Object.entries(report.completionByLanguage)
    .map(([lang, completion]) => `${lang}: ${completion}%`)
    .join('\n')}`;
        
        alert(reportText);
    }
    
    async bulkTranslate() {
        // Functional bulk: prompt find/replace applied to ALL languages/keys, with confirm + save.
        const find = prompt('Bulk translate — Find text (exact match, e.g. START GAME):');
        if (!find) return;
        const repl = prompt('Replace with:', '');
        if (repl === null) return;
        let count = 0;
        Object.keys(this.data).forEach(k => {
            const entry = this.data[k];
            if (!entry || typeof entry !== 'object') return;
            this.activeLanguages.forEach(lang => {
                if (typeof entry[lang] === 'string' && entry[lang].includes(find)) {
                    entry[lang] = entry[lang].replaceAll(find, repl);
                    count++;
                }
            });
        });
        if (count === 0) { alert('No matches found for: ' + find); return; }
        this.isDirty = true;
        this.render?.();
        if (confirm(`Replaced ${count} cell(s). Save now?`)) {
            await this.saveProject();
        }
        alert(`Bulk replace done: ${count} cell(s) updated.`);
    }
    
    settings() {
        // Functional settings: edit active languages, persistence, export/import.
        const current = this.activeLanguages.join(', ');
        const next = prompt('Active languages (comma-separated, must exist in language list):', current);
        if (!next) return;
        const langs = [...new Set(next.split(',').map(s => s.trim().toUpperCase()).filter(s => this.languages[s]))];
        if (!langs.length) { alert('No valid languages. Use codes like EN, TR, RU, DE.'); return; }
        this.activeLanguages = langs;
        this.selectedLanguages = new Set(langs);
        this._saveStoredLanguages(langs);
        // Export/import: offer to export JSON
        if (confirm('Settings saved for ' + langs.join(', ') + '. Export translations JSON now?')) {
            const blob = new Blob([JSON.stringify(this.data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = 'localization-export.json'; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        }
        this.render?.();
    }
}

// Initialize the localization editor
window.addEventListener('DOMContentLoaded', () => {
    window.editor = new LocalizationEditor();
    window.save = () => window.editor?.saveProject();
});

console.log("LOCALIZATION STUDIO LOADED");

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
