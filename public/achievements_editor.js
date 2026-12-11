// achievements_editor.js - ACHIEVEMENT STUDIO PRO v2.1
// Logic Core (Compact Edition)
const _escapeHtml = window.escapeHtml || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

class AchievementEditor {
    constructor() {
        this.data = [];
        this.selectedId = null;
        this.icons = ["🏆", "⚔️", "🛡️", "💰", "💀", "💎", "📜", "🔑", "❤️", "⭐", "🔥", "💧", "🌿", "🏹", "🧙‍♂️", "🐉"];
        
        this.dom = {
            list: document.getElementById('ach-list'),
            form: document.getElementById('editor-form'),
            previewHeader: document.getElementById('preview-header'),
            empty: document.getElementById('empty-state'),
            inputs: {
                id: document.getElementById('inp-id'),
                title: document.getElementById('inp-title'),
                desc: document.getElementById('inp-desc'),
                trigger: document.getElementById('inp-trigger'),
                target: document.getElementById('inp-target'),
                secret: document.getElementById('inp-secret'),
                prereq: document.getElementById('inp-prereq'),
                rewardType: document.getElementById('inp-reward-type'),
                rewardValue: document.getElementById('inp-reward-value')
            },
            preview: {
                icon: document.getElementById('prev-icon'),
                title: document.getElementById('prev-title'),
                desc: document.getElementById('prev-desc')
            },
            iconPicker: document.getElementById('icon-picker')
        };

        this.init();
    }

    async init() {
        this.setupInputs();
        this.renderIconPicker();
        await this.loadData();
    }

    async loadData() {
        try {
            let rawRes = await fetch('/dunyalar/definitions/achievements.json');
            if (rawRes.ok) {
                this.data = await rawRes.json();
            } else {
                this.data = [];
            }
        } catch (e) {
            console.warn("No achievements found, starting fresh.");
            this.data = [];
        }
        this.renderList();
    }

    setupInputs() {
        const update = () => {
            if (this.selectedId === null || this.selectedId === undefined) return;
            const oldId = this.selectedId;
            const item = this.data.find(a => a.id === oldId);
            if (!item) return;

            const newId = this.dom.inputs.id.value;
            item.id = newId;
            item.title = this.dom.inputs.title.value;
            item.desc = this.dom.inputs.desc.value;
            item.trigger = this.dom.inputs.trigger.value;
            item.target = this.dom.inputs.target.value;
            item.secret = this.dom.inputs.secret.checked;
            item.prereq = this.dom.inputs.prereq.value;
            item.rewardType = this.dom.inputs.rewardType.value;
            item.rewardValue = this.dom.inputs.rewardValue.value;

            if (newId !== oldId) {
                const oldEl = this.dom.list.querySelector(`.ach-item[data-id="${CSS.escape(String(oldId))}"]`);
                if (oldEl) {
                    oldEl.dataset.id = newId;
                    oldEl.onclick = () => this.select(item.id);
                }
                this.selectedId = newId;
            }

            this.updatePreview(item);
            this.renderListItem(item);
        };

        Object.values(this.dom.inputs).forEach(inp => {
            const evt = inp.type === 'checkbox' ? 'change' : 'input';
            inp.addEventListener(evt, update);
        });
    }

    renderIconPicker() {
        this.dom.iconPicker.innerHTML = '';
        this.icons.forEach(icon => {
            const btn = document.createElement('div');
            btn.className = 'icon-btn';
            btn.innerText = icon;
            btn.onclick = () => {
                if (!this.selectedId) return;
                const item = this.data.find(a => a.id === this.selectedId);
                item.icon = icon;
                this.updatePreview(item);
                this.renderListItem(item);
                this.highlightIcon(icon);
            };
            this.dom.iconPicker.appendChild(btn);
        });
    }

    highlightIcon(currentIcon) {
        Array.from(this.dom.iconPicker.children).forEach(btn => {
            if (btn.innerText === currentIcon) btn.classList.add('selected');
            else btn.classList.remove('selected');
        });
    }

    renderList() {
        this.dom.list.innerHTML = '';
        this.data.forEach(item => {
            const el = document.createElement('div');
            el.className = 'ach-item';
            el.dataset.id = item.id;
            el.innerHTML = `
                <div class="ach-item-icon">${_escapeHtml(item.icon || '🏆')}</div>
                <div style="flex:1; overflow:hidden;">
                    <div style="font-weight:bold; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${_escapeHtml(item.title || 'Untitled')}</div>
                    <div style="font-size:0.7rem; color:#444">${_escapeHtml(item.id)}</div>
                </div>
            `;
            el.onclick = () => this.select(item.id);
            this.dom.list.appendChild(el);
        });
    }

    renderListItem(item) {
        const el = this.dom.list.querySelector(`.ach-item[data-id="${CSS.escape(String(item.id))}"]`);
        if (el) {
            el.innerHTML = `
                <div class="ach-item-icon">${_escapeHtml(item.icon || '🏆')}</div>
                <div style="flex:1; overflow:hidden;">
                    <div style="font-weight:bold; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${_escapeHtml(item.title || 'Untitled')}</div>
                    <div style="font-size:0.7rem; color:#444">${_escapeHtml(item.id)}</div>
                </div>
            `;
        }
    }

    select(id) {
        this.selectedId = id;
        
        this.dom.form.style.display = 'grid';
        this.dom.previewHeader.style.display = 'flex';
        this.dom.empty.style.display = 'none';
        
        document.querySelectorAll('.ach-item').forEach(el => el.classList.remove('active'));
        const activeEl = this.dom.list.querySelector(`.ach-item[data-id="${CSS.escape(String(id))}"]`);
        if (activeEl) activeEl.classList.add('active');

        const item = this.data.find(a => a.id === id);
        this.dom.inputs.id.value = item.id;
        this.dom.inputs.title.value = item.title;
        this.dom.inputs.desc.value = item.desc;
        const trigVal = item.trigger || 'MANUAL';
        if (trigVal && !Array.from(this.dom.inputs.trigger.options).some(o => o.value === trigVal)) {
            const opt = document.createElement('option');
            opt.value = trigVal;
            opt.textContent = trigVal;
            this.dom.inputs.trigger.appendChild(opt);
        }
        this.dom.inputs.trigger.value = trigVal;
        this.dom.inputs.target.value = item.target || '';
        this.dom.inputs.secret.checked = !!item.secret;
        this.dom.inputs.prereq.value = item.prereq || '';
        this.dom.inputs.rewardType.value = item.rewardType || 'NONE';
        this.dom.inputs.rewardValue.value = item.rewardValue || '';
        
        this.highlightIcon(item.icon);
        this.updatePreview(item);
    }

    updatePreview(item) {
        this.dom.preview.icon.innerText = item.icon || '🏆';
        this.dom.preview.title.innerText = item.title || 'ACHIEVEMENT NAME';
        this.dom.preview.desc.innerText = item.desc || 'Description preview...';
    }

    create() {
        const id = `ach_${Date.now().toString().slice(-4)}`;
        const newItem = {
            id: id,
            title: "New Achievement",
            desc: "Description...",
            icon: "🏆",
            trigger: "MANUAL",
            target: "",
            secret: false,
            prereq: "",
            rewardType: "NONE",
            rewardValue: ""
        };
        this.data.push(newItem);
        this.renderList();
        this.select(id);
    }

    delete() {
        if (!this.selectedId) return;
        if (confirm("Delete this achievement?")) {
            this.data = this.data.filter(a => a.id !== this.selectedId);
            this.selectedId = null;
            this.dom.form.style.display = 'none';
            this.dom.previewHeader.style.display = 'none';
            this.dom.empty.style.display = 'block';
            this.renderList();
        }
    }

    async save(options = {}) {
        const silent = Boolean(options && options.silent);
        try {
            const content = JSON.stringify(this.data, null, 2);
            const res = await fetch('/api/ide/write', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    file: 'dunyalar/definitions/achievements.json',
                    content: content
                })
            });

            if (res.ok) {
                if (window.RedglitchEventBus) {
                    window.RedglitchEventBus.emit('achievements:updated', this.data);
                }
                if (!silent) alert("DATABASE UPDATED.");
            } else if (!silent) {
                alert("SAVE FAILED.");
            }
            
        } catch (e) {
            console.error(e);
            if (!silent) alert("ERROR SAVING");
        }
    }
}

window.editor = new AchievementEditor();
window.save = (options) => window.editor.save(options);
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
