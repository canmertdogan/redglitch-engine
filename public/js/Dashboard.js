/**
 * Redglitch Engine - Main Studio Dashboard Logic
 * Handles project management, the creation wizard, and view switching.
 */

const View = {
    show: (id) => {
        document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
        const target = document.getElementById(`view-${id}`);
        if (target) {
            target.classList.add('active');
            // Update sidebar active state
            document.querySelectorAll('.nav-btn').forEach(btn => {
                btn.classList.remove('active');
                const btnView = btn.getAttribute('onclick');
                if (btnView && btnView.includes(`'${id}'`)) {
                    btn.classList.add('active');
                }
            });
            // Load specific content
            if (id === 'projects') loadProjects();
            if (id === 'create') Wizard.reset();
            if (id === 'settings') {
                const savedName = localStorage.getItem('redglitch_username') || '';
                document.getElementById('dev-name-input').value = savedName;
            }
        }
    }
};

async function loadProjects() {
    const list = document.getElementById('project-list');
    try {
        const res = await fetch('/api/projects');
        const projects = await res.json();
        if (!projects || projects.length === 0) {
            list.innerHTML = '<div style="padding:30px; color:#666; text-align:center; grid-column:1/-1;"><i class="fas fa-folder-open" style="font-size:48px; opacity:0.3; margin-bottom:10px;"></i><br>No projects found. Create your first game!</div>';
            return;
        }
        
        list.innerHTML = '';
        
        projects.forEach(p => {
            const engineIcon = getEngineIcon(p.engineType || 'rpg-topdown');
            const lastModified = p.lastModified ? new Date(p.lastModified).toLocaleDateString() : 'Unknown';
            
            const card = document.createElement('div');
            card.className = 'project-card';
            card.onclick = () => launchProject(p.name);
            
            card.innerHTML = `
                <div class="project-actions" onclick="event.stopPropagation()">
                    <div class="project-action-btn" title="Reveal in Finder">
                        <i class="fas fa-folder-open"></i>
                    </div>
                    <div class="project-action-btn danger" title="Delete Project">
                        <i class="fas fa-trash"></i>
                    </div>
                </div>
                <div class="p-icon"><i class="${engineIcon}"></i></div>
                ${p.name === 'Default Project' ? '<div class="beta-badge"><i class="fas fa-rocket"></i> Beta path</div>' : ''}
                <div class="p-title">${escapeHtml(p.name)}</div>
                <div class="p-path">${escapeHtml(p.path || p.name)}</div>
                <div class="p-meta">
                    <span><i class="fas fa-gamepad"></i> ${escapeHtml(p.engineType || 'RPG')}</span>
                    <span><i class="far fa-clock"></i> ${lastModified}</span>
                </div>
            `;
            
            const actionBtns = card.querySelectorAll('.project-action-btn');
            actionBtns[0].onclick = (e) => { e.stopPropagation(); revealProject(p.name); };
            actionBtns[1].onclick = (e) => { e.stopPropagation(); deleteProject(p.name); };
            
            list.appendChild(card);
        });
    } catch(e) { 
        console.error('Failed to load projects:', e);
        list.innerHTML = '<div style="padding:20px; color:#e74c3c;">⚠️ Error loading projects. Check server connection.</div>'; 
    }
}

function getEngineIcon(engineType) {
    const icons = {
        'rpg-topdown':   'fas fa-map',
        'platformer-2d': 'fas fa-running',
        'iso-pixel':     'fas fa-cubes',
        'topdown-3d':    'fas fa-street-view',
        'fps-3d':        'fas fa-crosshairs',
        'platformer-3d': 'fas fa-layer-group',
    };
    return icons[engineType] || 'fas fa-gamepad';
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

async function launchProject(name) {
    try {
        // Disable all cards to prevent multiple clicks
        document.querySelectorAll('.project-card').forEach(card => {
            card.style.pointerEvents = 'none';
            card.style.opacity = '0.6';
        });
        
        // Show loading state on the clicked card
        const projectList = document.getElementById('project-list');
        const allCards = projectList.querySelectorAll('.project-card');
        allCards.forEach(card => {
            if (card.querySelector('.p-title')?.textContent.includes(name)) {
                card.style.opacity = '1';
                card.style.borderColor = 'var(--accent)';
            }
        });
        
        console.log(`[Dashboard] Launching project: ${name}`);
        const res = await fetch('/api/projects/switch', { 
            method: 'POST', 
            headers: {'Content-Type': 'application/json'}, 
            body: JSON.stringify({ name }) 
        });
        
        if (!res.ok) {
            throw new Error(`API error: ${res.status} ${res.statusText}`);
        }
        
        const data = await res.json();
        console.log(`[Dashboard] Project switched to: ${data.active}`);
        
        // Verify the project was switched before navigating
        // Use a longer delay to ensure server state is updated
        await new Promise(resolve => setTimeout(resolve, 300));
        
        // Double-check the project was switched
        const verifyRes = await fetch('/api/projects/current');
        if (verifyRes.ok) {
            const verifyData = await verifyRes.json();
            console.log(`[Dashboard] Verified active project: ${verifyData.name}`);
        }
        
        // Navigate to studio
        window.location.href = 'tools.html';
    } catch (error) {
        console.error('[Dashboard] Error launching project:', error);
        // Re-enable cards on error
        document.querySelectorAll('.project-card').forEach(card => {
            card.style.pointerEvents = 'auto';
            card.style.opacity = '1';
            card.style.borderColor = '';
        });
        alert(`Failed to launch project: ${error.message}`);
    }
}

async function launchBetaProject() {
    return launchProject('Default Project');
}

// --- PROJECT WIZARD ---
const Wizard = {
    currentStep: 1,
    TOTAL_STEPS: 5,
    IS_3D_ENGINE: ['unified-3d', 'topdown-3d', 'fps-3d', 'platformer-3d'],
    data: {
        name: '',
        author: '',
        engineType: 'rpg-topdown',
        template: 'blank',
        renderQuality: 'medium',
        physics3D: true,
        shadowQuality: true,
    },
    
    init() {
        const savedAuthor = localStorage.getItem('redglitch_username') || '';
        const authorInput = document.getElementById('wizard-author');
        if (authorInput) authorInput.value = savedAuthor;
    },

    is3D() { return this.IS_3D_ENGINE.includes(this.data.engineType); },
    
    selectEngine(type, mode) {
        this.data.engineType = type;
        this.data.mode = mode; // optional mode for unified-3d
        document.querySelectorAll('.engine-card').forEach(el => el.classList.remove('selected'));
        if (event && event.target) {
            const card = event.target.closest('.engine-card');
            if (card) card.classList.add('selected');
        }
        
        const q3d = document.getElementById('quality-3d-section');
        const q2d = document.getElementById('quality-2d-section');
        if (q3d) q3d.style.display = this.is3D() ? '' : 'none';
        if (q2d) q2d.style.display = this.is3D() ? 'none' : '';
    },

    selectQuality(level) {
        this.data.renderQuality = level;
        document.querySelectorAll('.quality-card').forEach(el => el.classList.remove('selected'));
        if (event && event.target) {
            const card = event.target.closest('.quality-card');
            if (card) card.classList.add('selected');
        }
    },
    
    selectTemplate(type) {
        this.data.template = type;
        document.querySelectorAll('.template-card').forEach(el => el.classList.remove('selected'));
        if (event && event.target) {
            const card = event.target.closest('.template-card');
            if (card) card.classList.add('selected');
        }
    },
    
    next() {
        if (this.currentStep === 1) {
            this.data.name = document.getElementById('wizard-proj-name').value.trim();
            this.data.author = document.getElementById('wizard-author').value.trim();
            if (!this.data.name) { showToast('⚠️ Please enter a project name', 'warning'); return; }
        }
        if (this.currentStep === 2 && !this.data.engineType) {
            showToast('⚠️ Please select an engine type', 'warning'); return;
        }
        if (this.currentStep < this.TOTAL_STEPS) {
            this.currentStep++;
            this.updateUI();
        }
    },
    
    prev() {
        if (this.currentStep > 1) {
            this.currentStep--;
            this.updateUI();
        }
    },
    
    updateUI() {
        document.querySelectorAll('.wizard-step').forEach(step => {
            const stepNum = parseInt(step.dataset.step);
            step.classList.remove('active', 'completed');
            if (stepNum === this.currentStep) step.classList.add('active');
            if (stepNum < this.currentStep) step.classList.add('completed');
        });
        
        document.querySelectorAll('.wizard-page').forEach(page => {
            page.classList.remove('active');
            if (parseInt(page.dataset.page) === this.currentStep) page.classList.add('active');
        });

        if (this.currentStep === 3) {
            const q3d = document.getElementById('quality-3d-section');
            const q2d = document.getElementById('quality-2d-section');
            if (q3d) q3d.style.display = this.is3D() ? '' : 'none';
            if (q2d) q2d.style.display = this.is3D() ? 'none' : '';
        }
        
        document.getElementById('wizard-prev-btn').style.display = this.currentStep > 1 ? 'block' : 'none';
        document.getElementById('wizard-next-btn').style.display = this.currentStep < this.TOTAL_STEPS ? 'block' : 'none';
        document.getElementById('wizard-create-btn').style.display = this.currentStep === this.TOTAL_STEPS ? 'block' : 'none';
        
        if (this.currentStep === this.TOTAL_STEPS) {
            if (this.is3D()) {
                this.data.physics3D      = document.getElementById('opt-physics3d')?.checked ?? true;
                this.data.shadowQuality  = document.getElementById('opt-shadows')?.checked ?? true;
            }
            document.getElementById('confirm-name').textContent     = this.data.name;
            document.getElementById('confirm-author').textContent   = this.data.author || 'Anonymous';
            document.getElementById('confirm-engine').textContent   = this.data.engineType.toUpperCase().replace(/-/g, ' ');
            document.getElementById('confirm-template').textContent = this.data.template === 'blank' ? 'Blank Project' : 'Demo Project';
            const qRow = document.getElementById('confirm-quality-row');
            const qVal = document.getElementById('confirm-quality');
            if (this.is3D()) {
                if (qRow) qRow.style.display = 'flex';
                if (qVal) qVal.textContent = this.data.renderQuality.toUpperCase() + (this.data.shadowQuality ? ' + Shadows' : '');
            } else {
                if (qRow) qRow.style.display = 'none';
            }
        }
    },
    
    async create() {
        try {
            const payload = {
                name:     this.data.name,
                author:   this.data.author || 'Anonymous',
                template: this.data.template,
                engineType: this.data.engineType,
            };
            if (this.data.mode) payload.mode = this.data.mode;
            if (this.is3D()) {
                payload.renderQuality  = this.data.renderQuality;
                payload.physics3D      = this.data.physics3D;
                payload.shadowQuality  = this.data.shadowQuality;
            }
            const res = await fetch('/api/projects/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            
            if (res.ok) {
                showToast('✅ Project created successfully!', 'success');
                this.reset();
                View.show('projects');
            } else {
                const error = await res.text();
                showToast(`❌ Failed: ${error}`, 'error');
            }
        } catch(e) {
            console.error('Create project error:', e);
            showToast('❌ Error creating project', 'error');
        }
    },
    
    reset() {
        this.currentStep = 1;
        this.data = { name: '', author: '', engineType: 'rpg-topdown', template: 'blank', renderQuality: 'medium', physics3D: true, shadowQuality: true };
        const nameInput = document.getElementById('wizard-proj-name');
        if (nameInput) nameInput.value = '';
        document.querySelectorAll('.engine-card').forEach(el => el.classList.remove('selected'));
        document.querySelectorAll('.template-card').forEach((el, i) => {
            el.classList.remove('selected');
            if (i === 0) el.classList.add('selected');
        });
        document.querySelectorAll('.quality-card').forEach((el, i) => {
            el.classList.toggle('selected', i === 1);
        });
        this.updateUI();
    }
};

// --- PROJECT MANAGEMENT ---
async function deleteProject(name) {
    if (!window.ConfirmModal) {
        if (!confirm(`Delete project "${name}"?`)) return;
    } else {
        ConfirmModal.show(
            'Delete Project',
            `Are you sure you want to delete "<strong>${escapeHtml(name)}</strong>"?<br><br>
            <span style="color:var(--danger);">⚠️ This action cannot be undone!</span>`,
            async () => {
                try {
                    const res = await fetch(`/api/projects/${encodeURIComponent(name)}`, { method: 'DELETE' });
                    if (res.ok) {
                        showToast('✅ Project deleted successfully', 'success');
                        loadProjects();
                    } else {
                        const error = await res.text();
                        showToast(`❌ Failed to delete: ${error}`, 'error');
                    }
                } catch(e) {
                    console.error('Delete error:', e);
                    showToast('❌ Error deleting project', 'error');
                }
            }
        );
        return;
    }
    
    // Simple fallback
    try {
        const res = await fetch(`/api/projects/${encodeURIComponent(name)}`, { method: 'DELETE' });
        if (res.ok) loadProjects();
    } catch(e) {}
}

async function revealProject(name) {
    try {
        const res = await fetch('/api/projects/reveal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        });
        if (!res.ok) {
            const error = await res.text();
            showToast(`❌ Failed to reveal: ${error}`, 'error');
        }
    } catch(e) {
        console.error('Reveal error:', e);
        showToast('❌ Error revealing project', 'error');
    }
}

// --- LOG MODAL ---
const LogManager = {
    logs: [],
    init: () => {
        const originalError = console.error;
        console.error = (...args) => { originalError.apply(console, args); LogManager.add('error', args.join(' ')); };
    },
    add: (type, msg) => {
        const entry = { time: new Date().toLocaleTimeString(), type, msg };
        LogManager.logs.push(entry);
        const ind = document.getElementById('status-indicator');
        if (ind && type === 'error') { ind.style.display = 'flex'; document.getElementById('status-text').innerText = 'ERR'; }
    },
    clear: () => { LogManager.logs = []; LogManager.renderAll(); },
    show: () => { document.getElementById('log-modal').classList.add('active'); LogManager.renderAll(); },
    hide: () => { document.getElementById('log-modal').classList.remove('active'); },
    renderAll: () => {
        const list = document.getElementById('log-list');
        if (list) {
            list.innerHTML = LogManager.logs.map(l => {
                const safeMsg = escapeHtml(l.msg);
                const safeTime = escapeHtml(l.time);
                return `<div class="log-entry ${l.type}"><span style="color:#666">[${safeTime}]</span> ${safeMsg}</div>`;
            }).join('');
        }
    }
};

// --- CONFIRMATION MODAL ---
const ConfirmModal = {
    callback: null,
    show(title, content, onConfirm) {
        document.getElementById('confirm-modal-title').textContent = title;
        document.getElementById('confirm-modal-content').innerHTML = content;
        this.callback = onConfirm;
        document.getElementById('confirm-modal').classList.add('active');
    },
    hide() {
        document.getElementById('confirm-modal').classList.remove('active');
        this.callback = null;
    },
    confirm() {
        if (this.callback) this.callback();
        this.hide();
    }
};

function saveSettings() {
    const devName = document.getElementById('dev-name-input').value.trim();
    if (devName) {
        localStorage.setItem('redglitch_username', devName);
        showToast('✅ Settings saved!', 'success');
        location.reload();
    }
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i> ${message}`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

function updateClock() {
    const clock = document.getElementById('clock');
    if (clock) clock.innerText = new Date().toLocaleTimeString();
}

// Typing brand animation
function startTypingBrand() {
    const savedName = localStorage.getItem('redglitch_username') || 'Architect';
    const brandText = `REDGLITCH STUDIO - ${savedName}`;
    let charIndex = 0;
    const brandEl = document.getElementById('typing-brand');
    if (!brandEl) return;
    
    function typeChar() {
        if (charIndex < brandText.length) {
            brandEl.textContent += brandText.charAt(charIndex);
            charIndex++;
            setTimeout(typeChar, 80);
        }
    }
    typeChar();
}

// Boot Dashboard
window.addEventListener('DOMContentLoaded', () => {
    LogManager.init();
    setInterval(updateClock, 1000);
    updateClock();
    loadProjects();
    Wizard.init();
    startTypingBrand();
});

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
