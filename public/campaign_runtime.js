// Campaign Runtime — page bootstrap + HUD/inventory/pause UI.
// Extracted verbatim from campaign_runtime.html (CSP pilot, Phase 2):
// the page now loads with script-src 'self' blob: (no 'unsafe-inline').
// CAMPAIGN_RUNTIME_MODE is set at the top of this file (previously a
// one-line inline <script> before the engine bootstraps).

window.CAMPAIGN_RUNTIME_MODE = true;

// Global variables
let campaignController = null;
let powerSelector = null;
let slotId = null;
let autoSaveInterval = null;

/**
 * Initialize runtime
 */
async function init() {
    console.log('[Runtime] Initializing campaign runtime...');

    // Load item definitions FIRST
    console.log('[Runtime] Loading item definitions...');
    await window.ItemDefinitions.load();
    console.log(`[Runtime] Loaded ${window.ItemDefinitions.getCount()} items`);

    // Get slot ID or playtest flags from URL
    const urlParams = new URLSearchParams(window.location.search);
    const isPlaytest = urlParams.get('playtest') === 'true';
    const playtestRaw = sessionStorage.getItem('redglitch_playtest_data');
    const requestedLevel = urlParams.get('level');

    if (isPlaytest || (requestedLevel && !urlParams.get('slot'))) {
        try {
            updateLoadingBar(25, 'Initializing playtest session...');

            let levelData = null;
            if (playtestRaw) {
                levelData = JSON.parse(playtestRaw);
            } else if (requestedLevel) {
                const res = await fetch(`dunyalar/${encodeURIComponent(requestedLevel)}.json`);
                if (!res.ok) throw new Error('Level not found');
                levelData = await res.json();
            }

            const rawType = urlParams.get('engine') || levelData?.engineType || levelData?.type || 'rpg-topdown';
            const playtestEngine = (rawType === 'isometric' || rawType === 'iso') ? 'iso-pixel' : rawType;

            campaignController = new CampaignController();
            window.campaignController = campaignController;
            await campaignController.initialize(localStorage.getItem('redglitch_username') || 'DEV_TESTER', null);
            await campaignController._switchEngine(playtestEngine);
            const adapter = campaignController.currentAdapter;

            updateLoadingBar(70, 'Loading level...');
            if (levelData && playtestEngine === 'rpg-topdown' && typeof adapter.engine.loadLevelFromData === 'function') {
                await adapter.engine.loadLevelFromData(levelData);
                if (!adapter.engine || campaignController.currentAdapter !== adapter) return;
                adapter.engine.currentLevelId = levelData.name || requestedLevel || 'playtest';
                adapter.isLoaded = true;
                adapter.levelCompleteCallback = () => {
                    showNotification('Playtest level complete! Press Retry or close tab to return to editor.', 'success');
                    adapter.stop();
                };
                adapter._startExitMonitoring();
            } else if (levelData && playtestEngine === 'iso-pixel') {
                adapter.engine.levelMetadata = levelData;
                adapter.engine.map = levelData;
                await adapter.engine.init();
                if (!adapter.engine || campaignController.currentAdapter !== adapter) return;
                adapter.engine.initialized = true;
                adapter.isLoaded = true;
                if (typeof adapter._startCompletionMonitoring === 'function') adapter._startCompletionMonitoring();
                adapter.levelCompleteCallback = () => {
                    showNotification('Playtest level complete! Press Retry or close tab to return to editor.', 'success');
                    adapter.stop();
                };
            } else {
                await adapter.loadLevel(requestedLevel || 'level1');
                if (!adapter.engine || campaignController.currentAdapter !== adapter) return;
            }

            adapter.start();
            updateHUD();
            updateLoadingBar(100, 'Ready!');

            document.getElementById('loading-screen')?.classList.add('hidden');
            document.getElementById('game-container')?.classList.add('active');
            setupRuntimeControls();
            powerSelector = new PowerSelector(campaignController);
            setInterval(updateHotbar, 500);
            updateHotbar();
            return;
        } catch (error) {
            console.error('[Runtime] Playtest failed:', error);
            showError('Playtest failed: ' + error.message);
            return;
        }
    }

    slotId = parseInt(urlParams.get('slot'));

    if (!slotId || slotId < 1 || slotId > 5) {
        showError('Invalid slot ID');
        setTimeout(() => {
            window.location.href = 'slot_selection.html';
        }, 2000);
        return;
    }

    updateLoadingBar(20, 'Loading slot data...');

    try {
        // Load slot
        const slot = await SlotManager.getSlot(slotId);

        if (slot.isEmpty) {
            showError('Slot is empty');
            setTimeout(() => {
                window.location.href = 'slot_selection.html';
            }, 2000);
            return;
        }

        updateLoadingBar(40, 'Initializing campaign controller...');

        // Initialize campaign controller
        campaignController = new CampaignController();
        window.campaignController = campaignController;
        await campaignController.initialize(slot.player.name, slotId);

        updateLoadingBar(60, `Loading campaign: ${slot.campaign.name}...`);

        // Honor ?campaign= when the caller (editor Test Run, browser,
        // launcher) requested a specific campaign: if it disagrees
        // with the slot, fail loudly instead of silently playing
        // whatever campaign the slot happens to hold.
        const requestedCampaign = urlParams.get('campaign');
        if (requestedCampaign && requestedCampaign.replace(/\.json$/i, '') !== String(slot.campaign.file || '').replace(/\.json$/i, '')) {
            throw new Error(`Slot ${slotId} holds "${slot.campaign.file}", but campaign "${requestedCampaign}" was requested. Pick the campaign in the browser/launcher, or clear the slot.`);
        }

        // Load campaign
        await campaignController.loadCampaign(slot.campaign.file);

        updateLoadingBar(80, 'Starting campaign...');

        // Update HUD
        updateHUD();

        // Start campaign
        await campaignController.start();

        updateLoadingBar(100, 'Ready!');

        // Show game container immediately once engine starts
        document.getElementById('loading-screen').classList.add('hidden');
        document.getElementById('game-container').classList.add('active');

        startAutoSave();
        startHUDUpdate();
        startPlayerStatsUpdate();
        setupRuntimeControls();

        powerSelector = new PowerSelector(campaignController);
        setInterval(updateHotbar, 500);
        updateHotbar();

        // Starter items ONLY on a brand-new slot (fresh save count).
        // Previously granted on every launch = infinite duplication.
        const freshSlot = !slot.metadata || !slot.metadata.saves || slot.metadata.saves <= 1;
        if (freshSlot) {
            campaignController.giveItem('health_potion', 5, { silentAchievement: true });
            campaignController.giveItem('iron_sword', 1, { silentAchievement: true });
            campaignController.giveItem('mana_potion', 3, { silentAchievement: true });
            campaignController.manualSave().catch(() => {});
        }

        if (document.getElementById('inventory-modal').classList.contains('active')) {
            refreshInventoryUI();
        }

    } catch (error) {
        console.error('[Runtime] Failed to initialize:', error);
        showError('Failed to load campaign: ' + error.message);
        setTimeout(() => {
            window.location.href = 'slot_selection.html';
        }, 3000);
    }
}

/**
 * Update loading bar
 */
function updateLoadingBar(percent, text) {
    const bar = document.getElementById('loading-bar');
    const statusEl = document.getElementById('loading-status');
    
    if (bar) bar.style.width = percent + '%';
    if (statusEl) statusEl.textContent = text;
}

/**
 * Update HUD
 */
function updateHUD() {
    if (!campaignController) return;

    document.getElementById('hud-slot').textContent = `#${slotId}`;
    document.getElementById('hud-campaign').textContent = 
        campaignController.campaignMetadata?.name || campaignController.campaignId;
    document.getElementById('hud-node').textContent = 
        campaignController.currentNodeId || 'N/A';
    
    const progress = campaignController.getProgress();
    document.getElementById('hud-progress').textContent = 
        `${progress.percentComplete}%`;
    
    document.getElementById('hud-playtime').textContent = 
        campaignController.getPlayTimeFormatted();
}

/**
 * Start HUD update interval
 */
function startHUDUpdate() {
    setInterval(updateHUD, 1000); // Update every second
}

/**
 * Start auto-save
 */
function startAutoSave() {
    autoSaveInterval = setInterval(async () => {
        if (campaignController) {
            try {
                await campaignController.autoSave();
                console.log('[Runtime] Auto-save completed');
            } catch (error) {
                console.error('[Runtime] Auto-save failed:', error);
            }
        }
    }, 120000); // Every 2 minutes
}

/**
 * Manual save
 */
async function manualSave() {
    if (!campaignController) return;
    
    showNotification('Saving...', 'warning');
    
    try {
        await campaignController.manualSave();
        showNotification('Game Saved!', 'success');
    } catch (error) {
        console.error('[Runtime] Manual save failed:', error);
        showNotification('Save Failed!', 'error');
    }
}

/**
 * Return to slot selection
 */
async function returnToSlots() {
    if (campaignController) {
        // Save before exit
        await campaignController.manualSave();
        
        // Clean up
        campaignController.destroy();
        
        // Stop auto-save
        if (autoSaveInterval) {
            clearInterval(autoSaveInterval);
        }
    }

    window.location.href = 'slot_selection.html';
}

/**
 * Show notification
 */
function showNotification(message, type = 'info') {
    const container = document.getElementById('notification-container');
    
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    
    container.appendChild(notification);
    
    setTimeout(() => {
        notification.remove();
    }, 3000);
}

/**
 * Update Player Stats HUD
 */
function updatePlayerStatsHUD() {
    if (!campaignController || !campaignController.currentAdapter) return;
    
    try {
        const playerData = campaignController.currentAdapter.getPlayerData();
        if (!playerData) return;

        // Update HP
        const hp = playerData.hp || 100;
        const maxHp = playerData.maxHp || 100;
        const hpPercent = (hp / maxHp) * 100;
        document.getElementById('hp-current').textContent = Math.floor(hp);
        document.getElementById('hp-max').textContent = Math.floor(maxHp);
        document.getElementById('hp-bar').style.width = `${hpPercent}%`;

        // Update Stamina
        const stamina = playerData.stamina || 100;
        const maxStamina = playerData.maxStamina || 100;
        const staminaPercent = (stamina / maxStamina) * 100;
        document.getElementById('stamina-current').textContent = Math.floor(stamina);
        document.getElementById('stamina-max').textContent = Math.floor(maxStamina);
        document.getElementById('stamina-bar').style.width = `${staminaPercent}%`;

        // Update Mana
        const mana = playerData.mana || 50;
        const maxMana = playerData.maxMana || 50;
        const manaPercent = (mana / maxMana) * 100;
        document.getElementById('mana-current').textContent = Math.floor(mana);
        document.getElementById('mana-max').textContent = Math.floor(maxMana);
        document.getElementById('mana-bar').style.width = `${manaPercent}%`;
    } catch (error) {
        console.warn('[HUD] Failed to update player stats:', error);
    }
}

/**
 * Start player stats HUD update loop
 */
function startPlayerStatsUpdate() {
    // Update at 10 FPS (smoother than 1 second intervals)
    setInterval(updatePlayerStatsHUD, 100);
}

/**
 * Setup fullscreen button
 */
function setupFullscreenButton() {
    const btn = document.getElementById('fullscreen-btn');
    const icon = btn.querySelector('i');
    
    btn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(err => {
                console.error('Failed to enter fullscreen:', err);
            });
        } else {
            document.exitFullscreen();
        }
    });

    // Update icon on fullscreen change
    document.addEventListener('fullscreenchange', () => {
        if (document.fullscreenElement) {
            icon.className = 'fas fa-compress';
        } else {
            icon.className = 'fas fa-expand';
        }
    });
}

/**
 * Setup mobile touch controls
 */
function setupMobileControls() {
    const dpadButtons = document.querySelectorAll('.dpad-btn');
    const actionButtons = document.querySelectorAll('.action-btn');

    // Helper to simulate keyboard event
    const simulateKey = (key, type) => {
        const event = new KeyboardEvent(type, {
            key: key,
            code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
            bubbles: true,
            cancelable: true
        });
        document.dispatchEvent(event);
    };

    // D-Pad controls
    dpadButtons.forEach(btn => {
        const key = btn.getAttribute('data-key');
        
        btn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            simulateKey(key, 'keydown');
        });

        btn.addEventListener('touchend', (e) => {
            e.preventDefault();
            simulateKey(key, 'keyup');
        });
    });

    // Action buttons
    actionButtons.forEach(btn => {
        const key = btn.getAttribute('data-key');
        
        btn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            simulateKey(key, 'keydown');
        });

        btn.addEventListener('touchend', (e) => {
            e.preventDefault();
            simulateKey(key, 'keyup');
        });
    });
}

let isGamePaused = false;

function setupRuntimeControls() {
    setupFullscreenButton();
    setupMobileControls();
    setupPauseButton();
    setupAchievementsButton();
    setupInventoryButton();
    setupPowersButton();
    setupInventoryTabs();
    setupKeyboardShortcuts();
    setupSearch();
    setupSort();
}

function setupPauseButton() {
    const btn = document.getElementById('pause-btn');
    if (btn) btn.addEventListener('click', togglePause);
}

function setupAchievementsButton() {
    const btn = document.getElementById('achievements-btn');
    if (btn) btn.addEventListener('click', openAchievements);
}

function pauseGame() {
    isGamePaused = true;
    document.getElementById('pause-modal')?.classList.add('active');
    try { campaignController?.currentAdapter?.pause?.(); } catch (e) { console.warn('[Runtime] pause warning:', e); }
}

function resumeGame() {
    isGamePaused = false;
    document.getElementById('pause-modal')?.classList.remove('active');
    try { campaignController?.currentAdapter?.resume?.(); } catch (e) { console.warn('[Runtime] resume warning:', e); }
}

function togglePause() {
    if (isGamePaused || document.getElementById('pause-modal')?.classList.contains('active')) {
        resumeGame();
    } else {
        pauseGame();
    }
}

function closePauseAndOpen(target) {
    document.getElementById('pause-modal')?.classList.remove('active');
    isGamePaused = false;
    try { campaignController?.currentAdapter?.resume?.(); } catch (_) {}
    if (target === 'inventory') openInventory();
    else if (target === 'powers') openPowers();
}

function refreshAchievementsUI() {
    const grid = document.getElementById('achievements-grid');
    const countEl = document.getElementById('ach-count');
    if (!grid) return;
    const achSys = campaignController?.achievementSystem || campaignController?.currentAdapter?.engine?.achievementSystem;
    if (!achSys || typeof achSys.getDisplayList !== 'function') {
        if (countEl) countEl.textContent = '0/0';
        grid.innerHTML = '<div style="color:#94a3b8;padding:14px;">Achievement system unavailable.</div>';
        return;
    }
    const { unlockedCount, totalCount, items } = achSys.getDisplayList();
    if (countEl) countEl.textContent = `${unlockedCount}/${totalCount}`;
    if (!items.length) {
        grid.innerHTML = '<div style="color:#94a3b8;padding:14px;">No achievements defined yet. Create trophies in Achievement Studio!</div>';
        return;
    }
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    grid.innerHTML = items.map(a => `
        <div class="rg-ach-card ${a.unlocked ? 'unlocked' : ''}">
            <div style="font-size:32px;line-height:1;">${esc(a.icon)}</div>
            <div style="flex:1;min-width:0;">
                <div style="font-size:20px;color:${a.unlocked ? '#ffd36a' : '#e2e8f0'};">${esc(a.title)}</div>
                <div style="font-size:15px;color:#94a3b8;">${esc(a.desc)}</div>
            </div>
            <div style="font-size:14px;color:${a.unlocked ? '#62ff9a' : '#64748b'};font-weight:bold;">${a.unlocked ? 'UNLOCKED' : 'LOCKED'}</div>
        </div>
    `).join('');
}

function openAchievements() {
    document.getElementById('pause-modal')?.classList.remove('active');
    document.getElementById('achievements-modal')?.classList.add('active');
    isGamePaused = true;
    try { campaignController?.currentAdapter?.pause?.(); } catch (_) {}
    refreshAchievementsUI();
}

function closeAchievements() {
    document.getElementById('achievements-modal')?.classList.remove('active');
    isGamePaused = false;
    try { campaignController?.currentAdapter?.resume?.(); } catch (_) {}
}

async function resetAchievementsProgress() {
    const achSys = campaignController?.achievementSystem;
    if (!achSys) return;
    await achSys.reset();
    campaignController.achievements = [];
    refreshAchievementsUI();
}

window.togglePause = togglePause;
window.pauseGame = pauseGame;
window.resumeGame = resumeGame;
window.openAchievements = openAchievements;
window.closeAchievements = closeAchievements;
// GameHUD (engines/shared) drives these via window.* globals; the inline
// onclick handlers they used to back are now data-action delegation below.
window.manualSave = manualSave;
window.returnToSlots = returnToSlots;
window.closeInventory = closeInventory;
window.closePauseAndOpen = closePauseAndOpen;
window.resetAchievementsProgress = resetAchievementsProgress;

window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'redglitch:runtime-pause-toggle') {
        togglePause();
    }
});
window.addEventListener('redglitch:achievement-unlocked', refreshAchievementsUI);
window.addEventListener('redglitch:achievements-changed', refreshAchievementsUI);

/**
 * Setup inventory button
 */
function setupInventoryButton() {
    const btn = document.getElementById('inventory-btn');
    
    btn.addEventListener('click', () => {
        openInventory();
    });
}

/**
 * Setup powers button
 */
function setupPowersButton() {
    const btn = document.getElementById('powers-btn');
    
    btn.addEventListener('click', () => {
        openPowers();
    });
}

/**
 * Open power selector
 */
function openPowers() {
    if (powerSelector) {
        powerSelector.show();
    }
}

/**
 * Open inventory modal
 */
function openInventory() {
    if (!campaignController) return;
    
    document.getElementById('inventory-modal').classList.add('active');
    refreshInventoryUI();
}

/**
 * Close inventory modal
 */
function closeInventory() {
    document.getElementById('inventory-modal').classList.remove('active');
    // Clear new flags when closing
    if (campaignController) {
        campaignController.inventorySystem.clearNewFlags();
    }
}

/**
 * Select inventory item
 */
function selectInventoryItem(itemId) {
    if (!campaignController) return;
    
    const item = campaignController.inventorySystem.getItem(itemId);
    if (!item) return;
    
    // Update selection
    document.querySelectorAll('.inventory-slot').forEach(slot => {
        if (slot.dataset.itemId === itemId) {
            slot.classList.add('selected');
        } else {
            slot.classList.remove('selected');
        }
    });
    
    // Update info panel (all interpolated values escaped; action
    // buttons use data-action + delegation, never inline onclick).
    const panel = document.getElementById('inventory-info');
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    panel.innerHTML = `
        <div class="item-info-name" style="color: ${window.InventorySystem.getRarityColor(item.rarity)}">
            ${esc(item.name)}
        </div>
        <div class="item-info-type">${esc(item.type)}</div>
        <div class="item-info-description">${esc(item.description)}</div>
        ${item.quantity > 1 ? `<div style="color: #ffd700; font-size: 20px;">Quantity: ${item.quantity}</div>` : ''}
        <div class="item-actions">
            ${item.type === 'consumable' ?
                `<div class="item-action-btn" data-action="use" data-item-id="${esc(item.id)}">USE</div>` : ''}
            ${item.type !== 'key' && item.type !== 'quest' ?
                `<div class="item-action-btn danger" data-action="drop" data-item-id="${esc(item.id)}">DROP</div>` : ''}
            <div class="item-action-btn" data-action="inspect" data-item-id="${esc(item.id)}">INSPECT</div>
        </div>
    `;
    panel.querySelectorAll('.item-action-btn[data-action]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.itemId;
            const act = btn.dataset.action;
            if (act === 'use') useItem(id);
            else if (act === 'drop') dropItem(id);
            else if (act === 'inspect') inspectItem(id);
        });
    });
}

/**
 * Use item
 */
function useItem(itemId) {
    if (!campaignController) return;
    
    const success = campaignController.useInventoryItem(itemId);
    if (success) {
        showNotification('Item used!', 'success');
        refreshInventoryUI();
    }
}

/**
 * Drop item
 */
function dropItem(itemId) {
    if (!campaignController) return;
    
    if (confirm('Drop this item?')) {
        const success = campaignController.dropInventoryItem(itemId);
        if (success) {
            showNotification('Item dropped', 'info');
            refreshInventoryUI();
            document.getElementById('inventory-info').innerHTML = 
                '<div class="item-info-empty">SELECT AN ITEM</div>';
        }
    }
}

/**
 * Inspect item
 */
function inspectItem(itemId) {
    if (!campaignController) return;
    
    const item = campaignController.inventorySystem.getItem(itemId);
    if (item) {
        showNotification(`${item.name}: ${item.description}`, 'info');
    }
}

/**
 * Get emoji for item type
 */
function getItemEmoji(type) {
    const emojis = {
        consumable: '🧪',
        equipment: '⚔️',
        key: '🔑',
        quest: '📜',
        material: '💎',
        misc: '📦'
    };
    return emojis[type] || '❓';
}

/**
 * Setup inventory tabs
 */
function setupInventoryTabs() {
    const tabs = document.querySelectorAll('.inventory-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            // Update active tab
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            
            // Refresh UI with filter
            refreshInventoryUI();
            
            // Clear selection
            document.getElementById('inventory-info').innerHTML = 
                '<div class="item-info-empty">SELECT AN ITEM</div>';
        });
    });
}

/**
 * Setup keyboard shortcuts
 */
function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        const invActive = document.getElementById('inventory-modal')?.classList.contains('active');
        const achActive = document.getElementById('achievements-modal')?.classList.contains('active');
        const pauseActive = document.getElementById('pause-modal')?.classList.contains('active');
        const powersActive = document.getElementById('power-selector-modal')?.style?.display?.includes('flex') || Boolean(powerSelector?.visible);

        if (e.key === 'Escape') {
            e.preventDefault();
            if (achActive) {
                closeAchievements();
            } else if (invActive) {
                closeInventory();
            } else if (!powersActive) {
                togglePause();
            }
            return;
        }

        if (pauseActive || achActive) return;

        // E or Tab to open inventory
        if ((e.key === 'e' || e.key === 'E' || e.key === 'Tab') && !invActive && !powersActive) {
            e.preventDefault();
            openInventory();
            return;
        }
        
        // P to open power selector
        if ((e.key === 'p' || e.key === 'P') && !invActive && !powersActive) {
            e.preventDefault();
            openPowers();
            return;
        }

        if (invActive || powersActive) return;

        // Hotbar keys (1-4)
        if (e.key >= '1' && e.key <= '4') {
            const slotIndex = parseInt(e.key) - 1;
            useHotbarSlot(slotIndex);
        }
        
        // Ability keys (Q, F, R, T)
        const abilityKeys = { 'q': 0, 'Q': 0, 'f': 1, 'F': 1, 'r': 2, 'R': 2, 't': 3, 'T': 3 };
        if (abilityKeys[e.key] !== undefined) {
            const slotIndex = abilityKeys[e.key];
            useAbilitySlot(slotIndex);
        }
    });
    
    // Mouse click for primary ability
    const canvas = document.getElementById('gameCanvas');
    if (canvas) {
        canvas.addEventListener('click', (e) => {
            handleAbilityClick(e);
        });
    }
}

/**
 * Handle mouse click to cast ability
 */
function handleAbilityClick(event) {
    if (!campaignController || !campaignController.currentAdapter) return;
    
    // Get mouse position relative to canvas
    const canvas = document.getElementById('gameCanvas');
    const rect = canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    
    // Get canvas center (player position in screen space)
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    
    // Calculate screen-space direction vector from center to mouse
    const screenDX = mouseX - centerX;
    const screenDY = mouseY - centerY;
    const length = Math.sqrt(screenDX * screenDX + screenDY * screenDY);
    
    if (length > 0) {
        let dirX, dirY;
        
        // Convert screen direction to world direction for iso-pixel engine
        if (campaignController.currentEngineType === 'iso-pixel') {
            // Isometric screen-to-world: rotate 45 degrees back
            dirX = (screenDX + screenDY * 2) / length;
            dirY = (-screenDX + screenDY * 2) / length;
            // Re-normalize
            const wLen = Math.sqrt(dirX * dirX + dirY * dirY);
            if (wLen > 0) { dirX /= wLen; dirY /= wLen; }
        } else {
            dirX = screenDX / length;
            dirY = screenDY / length;
        }
        
        // Use primary equipped ability (slot 0)
        const abilityId = campaignController.equippedAbilities[0];
        if (abilityId) {
            const success = campaignController.currentAdapter.useAbility(abilityId, dirX, dirY);
            if (success) {
                console.log('[Campaign] Used ability:', abilityId);
            }
        }
    }
}

/**
 * Use ability from slot (Q, F, R, T keys)
 */
function useAbilitySlot(slotIndex) {
    if (!campaignController || !campaignController.currentAdapter) return;
    
    const abilityId = campaignController.equippedAbilities[slotIndex];
    if (!abilityId) {
        console.log('[Campaign] No ability in slot', slotIndex);
        return;
    }
    
    // For keyboard-triggered abilities, use player's last direction or default
    // In a real implementation, you'd track the last movement direction
    // For now, just shoot right
    const dirX = 1;
    const dirY = 0;
    
    const success = campaignController.currentAdapter.useAbility(abilityId, dirX, dirY);
    if (success) {
        console.log('[Campaign] Used ability:', abilityId, 'from slot', slotIndex);
    }
}

/**
 * Hotbar Functions
 */

/**
 * Update hotbar display
 */
function updateHotbar() {
    if (!campaignController) return;

    for (let i = 0; i < 4; i++) {
        const slot = document.querySelector(`.hotbar-slot[data-hotbar-slot="${i}"]`);
        const item = campaignController.inventorySystem.getHotbarItem(i);

        if (item) {
            slot.classList.remove('empty');
            slot.classList.add('has-item');
            
            const icon = slot.querySelector('.hotbar-icon');
            icon.textContent = getItemEmoji(item.type);
            icon.style.color = window.InventorySystem.getRarityColor(item.rarity);

            // Update/add quantity
            let quantityEl = slot.querySelector('.hotbar-quantity');
            if (!quantityEl) {
                quantityEl = document.createElement('div');
                quantityEl.className = 'hotbar-quantity';
                slot.appendChild(quantityEl);
            }
            quantityEl.textContent = item.quantity;
        } else {
            slot.classList.add('empty');
            slot.classList.remove('has-item');
            const icon = slot.querySelector('.hotbar-icon');
            icon.textContent = '';
            const quantityEl = slot.querySelector('.hotbar-quantity');
            if (quantityEl) quantityEl.remove();
        }
    }
}

/**
 * Use hotbar slot
 */
function useHotbarSlot(slotIndex) {
    if (!campaignController) return;

    const success = campaignController.inventorySystem.useHotbarItem(slotIndex, (item) => {
        // Apply item effect
        if (campaignController.currentAdapter && campaignController.currentAdapter.applyItemEffect) {
            campaignController.currentAdapter.applyItemEffect(item);
        }
        showNotification(`Used ${item.name}`, 'success');
    });

    if (success) {
        updateHotbar();
        // Update inventory if open
        if (document.getElementById('inventory-modal').classList.contains('active')) {
            refreshInventoryUI();
        }
    }
}

/**
 * Assign item to hotbar (right-click in inventory)
 */
function assignToHotbar(itemId) {
    if (!campaignController) return;

    const item = campaignController.inventorySystem.getItem(itemId);
    if (!item || item.type !== 'consumable') {
        showNotification('Only consumables can be added to hotbar', 'warning');
        return;
    }

    // Find first empty slot
    for (let i = 0; i < 4; i++) {
        if (!campaignController.inventorySystem.getHotbarItem(i)) {
            campaignController.inventorySystem.assignToHotbar(i, itemId);
            showNotification(`Assigned to hotbar slot ${i + 1}`, 'success');
            updateHotbar();
            return;
        }
    }

    showNotification('Hotbar is full', 'warning');
}

/**
 * Setup search functionality
 */
function setupSearch() {
    const searchInput = document.getElementById('inventory-search-input');
    if (!searchInput) return;

    searchInput.addEventListener('input', (e) => {
        if (!campaignController) return;
        campaignController.inventorySystem.searchQuery = e.target.value;
        refreshInventoryUI();
    });
}

/**
 * Setup sort functionality
 */
function setupSort() {
    const sortSelect = document.getElementById('inventory-sort-select');
    if (!sortSelect) return;

    sortSelect.addEventListener('change', (e) => {
        if (!campaignController) return;
        campaignController.inventorySystem.sortInventory(e.target.value);
        refreshInventoryUI();
    });
}

/**
 * Enhanced refresh inventory UI (with search and drag-drop)
 */
function refreshInventoryUI() {
    if (!campaignController) return;
    
    const inventory = campaignController.inventorySystem;
    const searchQuery = document.getElementById('inventory-search-input')?.value || '';
    const items = searchQuery ? 
        inventory.searchItems(searchQuery) : 
        inventory.getItems(inventory.currentFilter);
    
    // Update grid
    const grid = document.getElementById('inventory-grid');
    grid.innerHTML = '';
    
    // Fill slots (48 total)
    for (let i = 0; i < inventory.maxSlots; i++) {
        const slot = document.createElement('div');
        slot.className = 'inventory-slot';
        slot.dataset.slotIndex = i;
        
        if (items[i]) {
            const item = items[i];
            slot.classList.add('has-item');
            slot.dataset.itemId = item.id;
            slot.setAttribute('draggable', 'true');
            
            // Icon
            const icon = document.createElement('div');
            icon.className = 'item-icon';
            icon.textContent = getItemEmoji(item.type);
            icon.style.color = window.InventorySystem.getRarityColor(item.rarity);
            slot.appendChild(icon);
            
            // Quantity
            if (item.stackable && item.quantity > 1) {
                const quantity = document.createElement('div');
                quantity.className = 'item-quantity';
                quantity.textContent = item.quantity;
                slot.appendChild(quantity);
            }
            
            // New badge
            if (item.metadata && item.metadata.isNew) {
                const badge = document.createElement('div');
                badge.className = 'item-new-badge';
                slot.appendChild(badge);
            }
            
            // Click handlers
            slot.addEventListener('click', () => selectInventoryItem(item.id));
            slot.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                if (item.type === 'consumable') {
                    assignToHotbar(item.id);
                }
            });

            // Drag handlers
            slot.addEventListener('dragstart', handleDragStart);
            slot.addEventListener('dragend', handleDragEnd);
        } else {
            slot.classList.add('empty');
        }

        // Drop handlers (all slots can receive)
        slot.addEventListener('dragover', handleDragOver);
        slot.addEventListener('dragleave', handleDragLeave);
        slot.addEventListener('drop', handleDrop);
        
        grid.appendChild(slot);
    }
    
    // Update stats
    document.getElementById('inventory-slot-count').textContent = 
        `${inventory.getItemCount()}/${inventory.maxSlots}`;
    document.getElementById('inventory-item-count').textContent = 
        inventory.getTotalQuantity();
}

/**
 * Drag and Drop Handlers
 */
let draggedItem = null;
let draggedFromSlot = null;

function handleDragStart(e) {
    const slot = e.currentTarget;
    draggedItem = slot.dataset.itemId;
    draggedFromSlot = parseInt(slot.dataset.slotIndex);
    slot.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', draggedItem);
}

function handleDragEnd(e) {
    e.currentTarget.classList.remove('dragging');
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    e.currentTarget.classList.add('drag-over');
}

function handleDragLeave(e) {
    e.currentTarget.classList.remove('drag-over');
}

function handleDrop(e) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    
    const dropSlot = e.currentTarget;
    const dropIndex = parseInt(dropSlot.dataset.slotIndex);
    
    if (dropIndex === draggedFromSlot) return; // Same slot
    
    if (!campaignController || !draggedItem) return;
    
    const inventory = campaignController.inventorySystem;
    const items = inventory.getItems(inventory.currentFilter);
    
    // Get items at both positions
    const draggedItemObj = items[draggedFromSlot];
    const targetItemObj = items[dropIndex];
    
    if (!draggedItemObj) return;
    
    // Remove both items
    inventory.removeItem(draggedItemObj.id, draggedItemObj.quantity);
    if (targetItemObj) {
        inventory.removeItem(targetItemObj.id, targetItemObj.quantity);
    }
    
    // Re-add in swapped positions (this is a simplified approach)
    // In a real implementation, you'd directly manipulate the items array
    const allItems = inventory.items.slice();
    
    // Swap
    const temp = allItems[draggedFromSlot];
    allItems[draggedFromSlot] = allItems[dropIndex];
    allItems[dropIndex] = temp;
    
    inventory.items = allItems;
    
    refreshInventoryUI();
    draggedItem = null;
    draggedFromSlot = null;
}

/**
 * Show error. Writes into the loading screen status (visible during
 * boot failures) AND the notification toast — previously errors went
 * only to the hidden #notification-container and were invisible.
 */
function showError(message) {
    const statusEl = document.getElementById('loading-status');
    if (statusEl) {
        statusEl.textContent = message;
        statusEl.style.color = '#ff5555';
    }
    document.getElementById('loading-screen')?.classList.remove('hidden');
    showNotification(message, 'error');
}

// Delegated actions for static HTML buttons (formerly inline onclick;
// the page CSP no longer allows 'unsafe-inline'). One listener at the
// document level covers every data-action button, present and future.
document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    switch (action) {
        case 'manualSave': manualSave(); break;
        case 'returnToSlots': returnToSlots(); break;
        case 'retryLevel': retryLevel(); break;
        case 'quitToMenu': quitToMenu(); break;
        case 'replayCampaign': replayCampaign(); break;
        case 'returnToLauncher': returnToLauncher(); break;
        case 'closeInventory': closeInventory(); break;
        case 'resumeGame': resumeGame(); break;
        case 'openAchievements': openAchievements(); break;
        case 'closePauseAndOpen': closePauseAndOpen(el.dataset.arg); break;
        case 'resetAchievementsProgress': resetAchievementsProgress(); break;
        case 'closeAchievements': closeAchievements(); break;
    }
});

// Initialize on load
/**
 * Show game over screen
 */
function showGameOver() {
    const screen = document.getElementById('gameover-screen');
    if (!screen) return;

    // Populate stats
    const timeEl = document.getElementById('gameover-time');
    const progressEl = document.getElementById('gameover-progress');

    if (campaignController) {
        if (timeEl) timeEl.textContent = campaignController.getPlayTimeFormatted();
        const prog = campaignController.getProgress();
        if (progressEl) progressEl.textContent = prog.percentComplete + '%';
    }

    screen.classList.remove('hidden');
}

/**
 * Retry from game over
 */
function retryLevel() {
    const screen = document.getElementById('gameover-screen');
    if (screen) screen.classList.add('hidden');

    if (campaignController && campaignController.currentAdapter) {
        try {
            campaignController.currentAdapter.restart();
        } catch (e) {
            console.warn('[GameOver] Restart not supported, reloading...');
            window.location.reload();
        }
    } else {
        window.location.reload();
    }
}

/**
 * Quit to menu from game over
 */
function quitToMenu() {
    window.location.href = 'slot_selection.html';
}

// Expose showGameOver & showCampaignComplete globally so engines / CampaignController can call them
function showCampaignComplete() {
    const screen = document.getElementById('campaign-complete-screen');
    if (!screen) return;

    const timeEl = document.getElementById('victory-time');
    const progressEl = document.getElementById('victory-progress');
    if (campaignController) {
        if (timeEl) timeEl.textContent = campaignController.getPlayTimeFormatted();
        const prog = campaignController.getProgress();
        if (progressEl) progressEl.textContent = prog.percentComplete + '%';
    }
    screen.classList.remove('hidden');
}

async function replayCampaign() {
    const screen = document.getElementById('campaign-complete-screen');
    if (screen) screen.classList.add('hidden');
    if (campaignController) {
        campaignController.currentNodeId = null;
        campaignController.completedNodes = new Set();
        await campaignController.saveCampaignState();
        await campaignController.start();
    } else {
        window.location.reload();
    }
}

function returnToLauncher() {
    window.location.href = 'campaign_launcher.html';
}

window.showGameOver = showGameOver;
window.showCampaignComplete = showCampaignComplete;
window.replayCampaign = replayCampaign;
window.returnToLauncher = returnToLauncher;

window.addEventListener('load', init);

// Save on unload. async handlers do NOT run to completion during
// unload, so use fetch keepalive for the state POST (the browser
// guarantees delivery) and only for the non-slot path.
function beaconSave() {
    if (!campaignController || !campaignController.username) return;
    try {
        if (campaignController.slotId) {
            // Slot persistence goes through SlotManager (async KV);
            // best-effort fire-and-forget, plus a localStorage mirror
            // that loadFromSlot consumers can fall back to.
            campaignController.autoSave().catch(() => {});
            const snap = {
                campaignId: campaignController.campaignId,
                currentNodeId: campaignController.currentNodeId,
                completedNodes: Array.from(campaignController.completedNodes || []),
                globalFlags: campaignController.globalFlags,
                variables: campaignController.variables,
                playerData: campaignController.playerData,
            };
            try { localStorage.setItem('redglitch_campaign_state_' + campaignController.username, JSON.stringify(snap)); } catch (e) {}
            return;
        }
        const state = {
            campaignId: campaignController.campaignId,
            currentNodeId: campaignController.currentNodeId,
            completedNodes: Array.from(campaignController.completedNodes || []),
            globalFlags: campaignController.globalFlags,
            variables: campaignController.variables,
            playerData: campaignController.playerData,
        };
        fetch(`/api/campaign-state/${encodeURIComponent(campaignController.username)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(state),
            keepalive: true,
        }).catch(() => {});
    } catch (e) { /* best-effort */ }
}
window.addEventListener('beforeunload', beaconSave);
document.addEventListener('visibilitychange', () => {
    if (document.hidden) beaconSave();
});
