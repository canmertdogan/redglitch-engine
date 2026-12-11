/**
 * IsoPixelAdapter - Adapter for ISO-Pixel engine
 * Wraps IsoGame to provide uniform Campaign Controller interface
 */
class IsoPixelAdapter extends EngineAdapter {
    constructor() {
        super('iso-pixel');
        this.username = null;
        this.completionChecker = null;
    }

    async initialize() {
        if (this.isInitialized) return;
        if (typeof IsoStrategy === 'undefined' && typeof document !== 'undefined') {
            await new Promise((resolve) => {
                const alreadyLoaded = Array.from(document.scripts || []).some(s => (s.src || s.getAttribute('src') || '').includes('strategies/IsoStrategy.js'));
                if (alreadyLoaded) return resolve();
                const script = document.createElement('script');
                script.src = 'strategies/IsoStrategy.js';
                script.onload = resolve;
                script.onerror = resolve;
                (document.body || document.head || document.documentElement).appendChild(script);
            });
        }
        if (typeof IsoStrategy === 'undefined') {
            throw new Error('IsoStrategy not found! Ensure strategies/IsoStrategy.js is loaded.');
        }
        if (typeof IsoGame === 'undefined') throw new Error('ISO-Pixel engine not loaded');
        this.engine = new IsoGame();
        this.engine.managedByAdapter = true;
        window.game = this.engine;
        this.engine.onPlayerDeath = () => this._handlePlayerDeath();
        this.setupLiveBridge();
        this.isInitialized = true;
    }

    _handlePlayerDeath() {
        // GameHUD handles gameover display inside the engine.
        // Campaign-level quit-to-menu is handled by GameHUD's "quit" action.
    }

    /**
     * Locate an active entity by ID in ISO mode
     * @param {string} id
     */
    findEntityById(id) {
        if (!this.engine) return null;
        if (this.engine.player && this.engine.player.id === id) return this.engine.player;
        if (this.engine.entities) {
            const ent = this.engine.entities.find(e => e.id === id || (e.def && e.def.id === id));
            if (ent) return ent;
        }
        return null;
    }

    /**
     * Find all entities spawned from a specific prefab
     * @param {string} prefabId
     */
    findEntitiesByPrefabId(prefabId) {
        if (!this.engine || !this.engine.entities) return [];
        return this.engine.entities.filter(e => e.prefabId === prefabId || (e.def && e.def.prefabId === prefabId));
    }

    async loadLevel(levelId, levelPath = null) {
        if (!this.isInitialized) throw new Error('Adapter not initialized');
        const path = levelPath || `dunyalar/${levelId}.json`;
        try {
            const res = await fetch(path);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            this.engine.levelMetadata = data;
            this.engine.map = data;
            
            if (!this.engine.initialized) {
                await this.engine.init();
                this.engine.initialized = true;
            } else {
                await this.engine.loadLevelData(data);
            }
            
            const spawn = data.spawnPoint || data.spawn;
            if (spawn) {
                this.engine.player.x = spawn.x;
                this.engine.player.y = spawn.y;
                this.engine.player.z = spawn.z !== undefined ? spawn.z : this.engine.getZAt(spawn.x, spawn.y);
            }
            // If no spawn data, the player position was already set by init()/getZAt(); don't override.
            if (spawn && this.engine.camera) { this.engine.camera.x = spawn.x; this.engine.camera.y = spawn.y; }
            if (!spawn && this.engine.camera) { this.engine.camera.x = this.engine.player.x; this.engine.camera.y = this.engine.player.y; }
            if (this.engine.spawnEntities) this.engine.spawnEntities();
            
            this.isLoaded = true;
            this._startCompletionMonitoring();
        } catch (error) {
            console.error('IsoPixelAdapter load failed:', error);
            throw error;
        }
    }

    async unloadLevel() {
        if (!this.isLoaded) return;
        this._stopCompletionMonitoring();
        this.stop();
        this.engine.map = [];
        this.engine.levelMetadata = null;
        this.isLoaded = false;
    }

    getState() {
        if (!this.engine) return null;
        return {
            levelMetadata: this.engine.levelMetadata,
            player: this._serializePlayer(),
            flags: this.engine.flags || {}
        };
    }

    async setState(state) {
        if (!this.engine || !state) return;
        if (state.player) this._deserializePlayer(state.player);
        if (state.flags) this.engine.flags = {...state.flags};
        if (this.engine.syncHUDStats) this.engine.syncHUDStats();
    }

    start() {
        if (this.engine && !this.engine.running) {
            this.engine.running = true;
            this.engine.loop(performance.now());
        }
    }

    stop() {
        if (this.engine) this.engine.running = false;
    }

    pause() {
        if (this.engine && typeof this.engine.pause === 'function') {
            this.engine.pause();
        } else if (this.engine) {
            this.engine.isPaused = true;
            this.engine.timeScale = 0;
        }
    }

    resume() {
        if (this.engine && typeof this.engine.resume === 'function') {
            this.engine.resume();
        } else if (this.engine) {
            this.engine.isPaused = false;
            this.engine.timeScale = 1;
            this.engine.lastTime = performance.now();
        }
    }

    getPlayerData() {
        return this.engine?.player ? this._serializePlayer() : null;
    }

    setPlayerData(playerData) {
        if (this.engine && playerData) this._deserializePlayer(playerData);
    }

    _serializePlayer() {
        return window.CrossEngineSerializer.serializePlayerState(this.engine);
    }

    _deserializePlayer(playerData) {
        window.CrossEngineSerializer.deserializePlayerState(this.engine, playerData, false);
    }
    
    useAbility(abilityId, dirX, dirY) {
        if (!this.engine || !this.engine.combat) return false;
        return this.engine.combat.useAbility(abilityId, dirX, dirY);
    }

    _startCompletionMonitoring() {
        this._stopCompletionMonitoring();
        this._debugCounter = 0;
        this.completionChecker = setInterval(() => {
            if (!this.engine || !this.engine.running) return;

            if (this.engine.levelComplete === true) {
                this._stopCompletionMonitoring();
                if (this.levelCompleteCallback) this.levelCompleteCallback({ engineType: this.engineType, levelId: this.engine.levelMetadata?.name });
                this.engine.levelComplete = false;
                return;
            }

            const exits = [];
            const meta = this.engine.levelMetadata;
            if (meta?.exitPoint) exits.push(meta.exitPoint);
            // Canonical LevelFormat fields (goal/exit/mapExit): iso levels
            // migrated to schema v1 carry their completion point here, and
            // the iso engine's own exit check only reads decorations.
            const canonicalExit = meta?.goal || meta?.exit || meta?.mapExit;
            if (canonicalExit) exits.push(canonicalExit);
            if (meta?.decorations) {
                exits.push(...meta.decorations.filter(d => d.type === 'exit'));
            }

            if (exits.length > 0) {
                const p = this.engine.player;
                for (const exit of exits) {
                    const dx = p.x - (exit.x + 0.5);
                    const dy = p.y - (exit.y + 0.5);
                    if (Math.abs((p.z || 0) - (exit.z || 0)) > 2.5) continue;
                    if (Math.sqrt(dx*dx + dy*dy) < 1.0) {
                        this._stopCompletionMonitoring();
                        if (this.levelCompleteCallback) this.levelCompleteCallback({ engineType: this.engineType, levelId: this.engine.levelMetadata.name });
                        return;
                    }
                }
            }
        }, 100);
    }

    _stopCompletionMonitoring() {
        if (this.completionChecker) { clearInterval(this.completionChecker); this.completionChecker = null; }
    }

    restart() {
        if (!this.engine || !this.engine.levelMetadata) {
            window.location.reload();
            return;
        }
        this.engine._isDead = false;
        this.engine.running = false;
        const p = this.engine.player;
        p.hp = p.maxHp;
        p.mana = p.maxMana;
        p.stamina = p.maxStamina;
        p.velocity = { x: 0, y: 0, z: 0 };
        p.grounded = true;
        const levelData = this.engine.levelMetadata;
        this.engine.loadLevelData(levelData).then(() => {
            if (this.engine.spawnEntities) this.engine.spawnEntities();
            this.engine.running = true;
            this.engine.loop(performance.now());
        });
    }

    destroy() {
        this._stopCompletionMonitoring();
        if (this.engine && this.engine.destroy) this.engine.destroy();
        super.destroy();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = IsoPixelAdapter;
if (typeof window !== 'undefined') window.IsoPixelAdapter = IsoPixelAdapter;
