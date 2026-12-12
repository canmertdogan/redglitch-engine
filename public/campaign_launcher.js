// campaign_launcher.js - extracted verbatim from campaign_launcher.html (CSP Wave-2 batch). No behavior change.

class CampaignLauncher {
    constructor() {
        this.campaigns = [];
        this.selectedCampaign = null;
        this.selectedSlot = 1;
        this.username = localStorage.getItem('redglitch_username') || 'guest';
        this.campaignState = null;
        
        this.init();
    }

    async init() {
        // Display username
        document.getElementById('current-username').textContent = this.username.toUpperCase();
        
        // Load campaigns
        await this.loadCampaigns();
        
        // Setup event listeners
        this.setupListeners();
        
        // Load save state for current slot
        await this.loadSaveState();
    }

    async loadCampaigns() {
        try {
            // GET /api/campaigns already returns full metadata for
            // every campaign (no N+1 fetches). Engine badges need
            // node types, so fetch bodies only when metadata lacks them.
            const res = await fetch('/api/campaigns');
            if (res.ok) {
                const list = await res.json();
                this.campaigns = await Promise.all((Array.isArray(list) ? list : []).map(async (c) => {
                    const id = (c.file || '').replace(/\.json$/i, '');
                    let nodes = c.nodes || [];
                    if (!nodes.length) {
                        try {
                            const r = await fetch(`/api/campaigns/${encodeURIComponent(id)}`);
                            if (r.ok) nodes = (await r.json()).nodes || [];
                        } catch (e) { /* badges just stay empty */ }
                    }
                    return { id, ...c, nodes };
                }));
                this.renderCampaigns();
            } else {
                this.renderEmpty('Failed to load campaigns');
            }
        } catch (e) {
            console.error('Error loading campaigns:', e);
            this.renderEmpty('Error loading campaigns');
        }
    }

    renderCampaigns() {
        const container = document.getElementById('campaign-list');
        
        if (this.campaigns.length === 0) {
            this.renderEmpty('No campaigns available');
            return;
        }
        
        container.innerHTML = this.campaigns.map(campaign => {
            const metadata = campaign.metadata || {};
            const nodes = campaign.nodes || [];
            
            // Detect engine types used
            const engineTypes = new Set();
            nodes.forEach(node => {
                if (node.type === 'level' && node.engineType) {
                    engineTypes.add(node.engineType);
                }
            });
            
            // Get progress if available
            let progress = '';
            if (this.campaignState && this.campaignState.campaignId === campaign.id) {
                const completed = this.campaignState.completedNodes.length;
                const total = nodes.length;
                const percent = Math.round((completed / total) * 100);
                progress = `${percent}%`;
            }
            
            const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            return `
                <div class="campaign-card" data-campaign="${esc(campaign.id)}">
                    ${progress ? `<div class="campaign-progress">${esc(progress)}</div>` : ''}
                    <div class="campaign-name">${esc(metadata.name || campaign.id)}</div>
                    <div class="campaign-description">${esc(metadata.description || 'No description available')}</div>
                    <div class="campaign-engines">
                        ${Array.from(engineTypes).map(engine => {
                            const badge = engine === 'rpg-topdown' ? 'RPG' :
                                          engine === 'iso-pixel' ? 'ISO' :
                                          engine === 'platformer-2d' ? 'PLT' :
                                          engine === 'fps-3d' ? '3D FPS' :
                                          engine === 'topdown-3d' ? '3D TD' :
                                          engine === 'platformer-3d' ? '3D PLT' :
                                          engine === 'unified-3d' ? '3D' : engine.toUpperCase();
                            return `<span class="engine-badge ${esc(engine)}">${esc(badge)}</span>`;
                        }).join('')}
                    </div>
                    <div class="campaign-meta">
                        <span>By: ${esc(metadata.author || 'Unknown')}</span>
                        <span>Nodes: ${nodes.length}</span>
                        <span>v${esc(metadata.version || '1.0.0')}</span>
                    </div>
                </div>
            `;
        }).join('');
        
        // Add click handlers
        container.querySelectorAll('.campaign-card').forEach(card => {
            card.addEventListener('click', () => {
                this.selectCampaign(card.dataset.campaign);
            });
        });
    }

    renderEmpty(message) {
        const container = document.getElementById('campaign-list');
        container.innerHTML = `
            <div class="empty-state">
                <p>${message}</p>
                <p>Create campaigns in the Campaign Editor</p>
            </div>
        `;
    }

    selectCampaign(campaignId) {
        this.selectedCampaign = campaignId;
        
        // Update UI
        document.querySelectorAll('.campaign-card').forEach(card => {
            card.classList.remove('selected');
            if (card.dataset.campaign === campaignId) {
                card.classList.add('selected');
            }
        });
        
        // Enable buttons
        document.getElementById('btn-start').disabled = false;
        
        // Check if there's a save for this campaign
        const hasSave = this.campaignState && this.campaignState.campaignId === campaignId;
        document.getElementById('btn-continue').disabled = !hasSave;
        document.getElementById('btn-delete-save').disabled = !hasSave;
    }

    async loadSaveState() {
        // Progress comes from the SELECTED SLOT (server/localStorage
        // via SlotManager), falling back to the per-user campaign
        // state file for the Continue button only.
        try {
            const slot = await SlotManager.getSlot(this.selectedSlot || 1);
            if (slot && !slot.isEmpty && slot.campaign) {
                this.campaignState = {
                    campaignId: slot.campaign.file,
                    completedNodes: slot.campaign.completedNodes || [],
                };
            }
        } catch (e) { this.campaignState = null; }
        if (!this.campaignState) {
            try {
                const res = await fetch(`/api/campaign-state/${encodeURIComponent(this.username)}`);
                if (res.ok) this.campaignState = await res.json();
            } catch (e) {
                console.log('No saved campaign state');
            }
        }
        if (this.campaigns.length > 0) this.renderCampaigns();
    }

    setupListeners() {
        // Slot selection
        document.querySelectorAll('.slot-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.slot-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.selectedSlot = parseInt(btn.dataset.slot);
                this.loadSaveState();
            });
        });
        
        // Start button
        document.getElementById('btn-start').addEventListener('click', () => {
            if (this.selectedCampaign) {
                this.startCampaign(false);
            }
        });
        
        // Continue button
        document.getElementById('btn-continue').addEventListener('click', () => {
            if (this.selectedCampaign && this.campaignState) {
                this.startCampaign(true);
            }
        });
        
        // Delete save button: clears the SELECTED SLOT plus the
        // per-user campaign-state file (real DELETE, no {} tombstone).
        document.getElementById('btn-delete-save').addEventListener('click', async () => {
            if (!confirm('Delete save data for this campaign? This cannot be undone.')) {
                return;
            }
            try {
                await SlotManager.deleteSlot(this.selectedSlot || 1).catch(() => {});
                await fetch(`/api/campaign-state/${encodeURIComponent(this.username)}`, { method: 'DELETE' }).catch(() => {});
                this.campaignState = null;
                alert('Save data deleted');
                this.loadSaveState();
                this.renderCampaigns();
            } catch (e) {
                console.error('Failed to delete save:', e);
                alert('Failed to delete save data');
            }
        });
    }

    async startCampaign(continueMode) {
        if (!this.selectedCampaign) return;
        // Store campaign info in sessionStorage for compatibility
        sessionStorage.setItem('redglitch_campaign_id', this.selectedCampaign);
        sessionStorage.setItem('redglitch_campaign_continue', continueMode ? '1' : '0');
        sessionStorage.setItem('redglitch_save_slot', this.selectedSlot.toString());

        // Ensure the selected slot is initialized for campaign_runtime.html
        try {
            const slotId = this.selectedSlot || 1;
            const campaign = this.campaigns.find(c => c.id === this.selectedCampaign);
            const campaignId = this.selectedCampaign.replace(/\.json$/i, '');
            let slot = await SlotManager.getSlot(slotId);
            if (!continueMode || slot.isEmpty || slot.campaign?.file !== campaignId) {
                const nodes = Array.isArray(campaign?.nodes) ? campaign.nodes : [];
                const startNode = nodes.find(n => n.type === 'start')?.id || 'start';
                slot = new CampaignSlot(slotId);
                slot.load(campaignId, {
                    name: campaign?.metadata?.name || campaign?.name || campaignId,
                    description: campaign?.metadata?.description || '',
                    startNode,
                    nodes
                }, this.username || 'Player');
                await SlotManager.saveSlot(slot);
            }
        } catch (err) {
            console.warn('[CampaignLauncher] Slot setup warning:', err);
        }

        // Launch campaign runtime cleanly
        window.location.href = `campaign_runtime.html?slot=${encodeURIComponent(this.selectedSlot)}&campaign=${encodeURIComponent(this.selectedCampaign)}`;
    }
}

// Initialize on load
window.addEventListener('DOMContentLoaded', () => {
    new CampaignLauncher();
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
