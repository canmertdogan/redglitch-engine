/**
 * CampaignController - Multi-Engine Campaign Orchestrator
 * 
 * Manages campaign flow across different engine types (rpg-topdown, iso-pixel, platformer-2d, etc.)
 * Handles engine transitions, state persistence, and node graph traversal
 */
class CampaignController {
    constructor() {
        this.campaignData = [];
        this.campaignMetadata = {};
        this.currentNodeId = null;
        this.currentAdapter = null;
        this.currentEngineType = null;
        
        // Cross-engine persistent state
        this.globalFlags = {};
        this.variables = {};
        if (typeof fetch === 'function') fetch('/api/variables').then(r=>r.ok?r.json():null).then(v=>{ if (v && typeof v === 'object') { for (const k of Object.keys(v)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; this.variables[k] = v[k]; } } }).catch(()=>{}); 
        this.playerData = null;
        this.inventorySystem = new window.InventorySystem(); 
        this.questProgress = {};
        this.achievements = [];
        this.achievementSystem = (typeof window !== 'undefined' && typeof window.AchievementSystem === 'function')
            ? new window.AchievementSystem()
            : null;
        
        // Ability system
        this.equippedAbilities = [null, null, null, null];
        
        // LogicSystem — campaign-wide algorithm runtime (compiled ASTs)
        this._campaignLogic = null;
        if (window.LogicSystem && window.LogicInterpreter) {
            try { this._campaignLogic = new window.LogicSystem(this); this.logicSystem = this._campaignLogic; } catch (e) { console.warn('[CampaignController] LogicSystem attach failed', e); }
        } else {
            console.warn('[CampaignController] LogicSystem not loaded — campaign algorithm scripts will not run');
        }
        
        // Campaign metadata
        this.campaignId = null;
        this.completedNodes = new Set();
        this.username = null;
        
        // Callbacks
        this.onCampaignComplete = null;
        this.onNodeChange = null;
        this.onEngineSwitch = null;
        
        // Transition state
        this.isTransitioning = false;

        // Engine Manifests
        this.engineManifests = {
            'rpg-topdown': [
                'shared/InputSystem.js',
                'shared/AchievementSystem.js',
                'shared/Profiler.js',
                'shared/VFXBridge.js',
                'engines/shared/GameHUD.js',
                'shared/LocalizationSystem.js',
                'shared/SoundManager.js',
                'engines/rpg-topdown/sprites.js',
                'engines/rpg-topdown/input.js',
                'engines/rpg-topdown/saveSystem.js',
                'engines/rpg-topdown/mapSystem.js',
                'engines/rpg-topdown/fxSystem.js',
                'engines/rpg-topdown/audioSystem.js',
                'engines/rpg-topdown/console.js',
                'engines/rpg-topdown/postProcess.js',
                'engines/rpg-topdown/logicRuntime.js',
                'engines/rpg-topdown/BrainRuntime.js',
                'engines/rpg-topdown/NPC.js',
                'engines/rpg-topdown/MenuSystem.js',
                'engines/rpg-topdown/Entities.js',
                'engines/rpg-topdown/WeatherSystem.js',
                'engines/rpg-topdown/InteractiveCutsceneEngine.js',
                'engines/rpg-topdown/campaignSystem.js',
                'engines/rpg-topdown/spatialHash.js',
                'engines/rpg-topdown/stateMachine.js',
                'engines/rpg-topdown/Core.js',
                'engines/rpg-topdown/main.js'
            ],
            'iso-pixel': [
                'shared/InputSystem.js',
                'shared/AchievementSystem.js',
                'shared/Profiler.js',
                'shared/VFXBridge.js',
                'engines/shared/GameHUD.js',
                'shared/LocalizationSystem.js',
                'shared/SoundManager.js',
                'shared/LogicSystem.js',
                'shared/LogicInterpreter.js',
                'shared/BehaviorTreeRunner.js',
                'strategies/IsoStrategy.js',
                'engines/rpg-topdown/sprites.js',
                'engines/iso-pixel/renderer.js',
                'engines/iso-pixel/fxSystem.js',
                'engines/iso-pixel/shaderSystem.js',
                'engines/iso-pixel/IsoCombatSystem.js',
                'engines/iso-pixel/IsoEntity.js',
                'engines/iso-pixel/main.js'
            ],
            'platformer-2d': [
                'shared/InputSystem.js',
                'shared/AchievementSystem.js',
                'shared/Profiler.js',
                'shared/VFXBridge.js',
                'engines/shared/GameHUD.js',
                'shared/LocalizationSystem.js',
                'shared/SoundManager.js',
                'engines/rpg-topdown/sprites.js',
                'engines/rpg-topdown/fxSystem.js',
                'engines/platformer-2d/PlatformerConfig.js',
                'engines/platformer-2d/PlatformerAssetManager.js',
                'engines/platformer-2d/ParallaxSystem.js',
                'engines/platformer-2d/Animator.js',
                'engines/platformer-2d/CombatSystem.js',
                'engines/platformer-2d/entities/Entity.js',
                'engines/platformer-2d/entities/Player.js',
                'engines/platformer-2d/entities/Enemy.js',
                'engines/platformer-2d/entities/FlyingEnemy.js',
                'engines/platformer-2d/entities/ShooterEnemy.js',
                'engines/platformer-2d/entities/Projectile.js',
                'engines/platformer-2d/entities/PushableBlock.js',
                'engines/platformer-2d/entities/MovingPlatform.js',
                'engines/platformer-2d/entities/Trigger.js',
                'engines/platformer-2d/PhysicsSystem.js',
                'engines/platformer-2d/renderer.js',
                'engines/platformer-2d/generator/SmartGenerator.js',
                'engines/platformer-2d/main.js'
            ],
            'topdown-3d': [
                'engines/shared/GameHUD.js',
                'engines/unified-3d/Unified3DAdapter.js'
            ],
            'fps-3d': [
                'engines/shared/GameHUD.js',
                'engines/unified-3d/Unified3DAdapter.js'
            ],
            'platformer-3d': [
                'engines/shared/GameHUD.js',
                'engines/unified-3d/Unified3DAdapter.js'
            ],
            'unified-3d': [
                'engines/shared/GameHUD.js',
                'engines/unified-3d/Unified3DAdapter.js'
            ]
        };
        this.loadedEngines = new Set();
        this.engineConstructors = new Map();
        
        this.slotId = null;
        this.playTimeStart = null;
        this.totalPlayTime = 0; 
        this._activeProjectName = null;
        this._activeProjectNameResolved = false;

        // Phase 2: Live Memory Bridge Integration
        if (typeof window !== 'undefined' && window.RedglitchEventBus) {
            window.RedglitchEventBus.on('system:memory:request', (event) => {
                const namespace = event.data?.namespace || 'global';
                if (namespace === 'campaign' || namespace === 'global') {
                    window.RedglitchEventBus.broadcastMemoryDiff('campaign', {
                        campaignId: this.campaignId,
                        currentNodeId: this.currentNodeId,
                        globalFlags: this.globalFlags,
                        variables: this.variables
                    });
                }
            });
            
            window.RedglitchEventBus.on('system:memory:patch', (event) => {
                const { namespace, patch } = event.data || {};
                if (namespace === 'campaign' && patch) {
                    if (patch.variables) (()=>{ const s=this.variables||{}; for(const k of Object.keys(patch.variables||{})){ if(k==='__proto__'||k==='constructor'||k==='prototype') continue; s[k]=patch.variables[k]; } })();
                    if (patch.globalFlags) (()=>{ const s=this.globalFlags||{}; for(const k of Object.keys(patch.globalFlags||{})){ if(k==='__proto__'||k==='constructor'||k==='prototype') continue; s[k]=patch.globalFlags[k]; } })();
                    console.log('[CampaignController] Campaign Memory patched by Data-Driven IDE');
                }
            });

            // Phase 4: Global Database Live-Patching
            window.RedglitchEventBus.on('system:database:patch', (event) => {
                const { collection, data } = event.data || {};
                console.log(`[CampaignController] Live-patching database: ${collection}`);
                if (this.currentAdapter && typeof this.currentAdapter.handleDatabasePatch === 'function') {
                    this.currentAdapter.handleDatabasePatch(collection, data);
                } else if (typeof window.applyDatabasePatch === 'function') {
                    window.applyDatabasePatch(collection, data);
                }
            });
            
            // Phase 12: Data-Driven Trigger Dispatcher
            window.RedglitchEventBus.on('system:trigger:fire', async (event) => {
                const triggerId = event.data?.triggerId;
                const payload = event.data?.payload || {};
                console.log(`[CampaignController] Firing IDE Manual Trigger: ${triggerId}`, payload);
                if (this.currentAdapter && typeof this.currentAdapter.handleTrigger === 'function') {
                    this.currentAdapter.handleTrigger(triggerId, payload);
                } else if (typeof window.fireCampaignEvent === 'function') {
                    window.fireCampaignEvent(triggerId, payload);
                } else {
                    console.warn(`[CampaignController] No trigger handler available for ${triggerId}`);
                }
            });
        }
    }

    setVariable(key, value) {
        this.variables[key] = value;
        console.log(`[Campaign] Variable set: ${key} = ${value}`);
    }

    getVariable(key) {
        return this.variables[key] || 0;
    }

    incrementVariable(key, amount = 1) {
        this.setVariable(key, this.getVariable(key) + amount);
    }

    checkCondition(condition) {
        if (!window.ConditionEvaluator) return true;
        const context = {
            variables: this.variables,
            flags: this.globalFlags,
            hasItem: (itemId, count) => this.inventorySystem.hasItem(itemId, count)
        };
        return window.ConditionEvaluator.evaluate(condition, context);
    }

    async initialize(username, slotId = null) {
        this.username = username;
        this.slotId = slotId;

        if (!this.achievementSystem && typeof window !== 'undefined' && typeof window.AchievementSystem === 'function') {
            this.achievementSystem = new window.AchievementSystem();
        }
        if (this.achievementSystem) {
            await this.achievementSystem.init(username || 'PLAYER');
            this.achievements = this.achievementSystem.unlocked;
        }
        
        // Phase 24: Global Atmosphere Management

        if (window.AbilityDefinitions && (!this.equippedAbilities || this.equippedAbilities.every(a => a === null))) {
            this.equippedAbilities = AbilityDefinitions.getStarterAbilities();
        }
        
        if (slotId) {
            this.playTimeStart = Date.now();
        }
    }

    async unlockAchievement(triggerCode, meta = {}) {
        if (!this.achievementSystem) return [];
        const res = await this.achievementSystem.unlock(triggerCode, meta);
        this.achievements = this.achievementSystem.unlocked;
        return res;
    }

    async loadCampaign(campaignId, campaignPath = null) {
        this.campaignId = campaignId;
        const path = campaignPath || `/api/campaigns/${campaignId}`;
        try {
            const response = await fetch(path);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            // Server already normalizes; normalize again defensively for
            // direct-file loads (playtest/local) so both paths agree.
            const normalized = (typeof CampaignFormat !== 'undefined' && CampaignFormat && CampaignFormat.normalizeCampaign)
                ? CampaignFormat.normalizeCampaign(data, campaignId)
                : data;
            this.campaignData = normalized.nodes || normalized;
            this.campaignMetadata = {
                name: (normalized.metadata && normalized.metadata.name) || data.name || (data.metadata && data.metadata.name) || 'Unnamed Campaign',
                description: (normalized.metadata && normalized.metadata.description) || data.description || (data.metadata && data.metadata.description) || '',
                project: (normalized.metadata && normalized.metadata.project) || data.project || (data.metadata && data.metadata.project) || ''
            };
            
            if (this.slotId) await this.loadFromSlot();
            else await this.loadCampaignState();
        } catch (error) {
            console.error('Failed to load campaign:', error);
            throw error;
        }
    }

    async start() {
        if (!this.campaignData || this.campaignData.length === 0) return;
        const resumeNode = this.currentNodeId
            ? this.campaignData.find(n => n.id === this.currentNodeId)
            : null;
        if (resumeNode) {
            await this.processNode(resumeNode.id);
            return;
        }
        let startNode = this.campaignData.find(n => n.type === 'start');
        if (!startNode) startNode = this.campaignData[0];
        if (startNode) await this.processNode(startNode.id);
    }

    async processNode(nodeId) {
        const node = this.campaignData?.find(n => n.id === nodeId);
        if (!node) {
            console.error('[CampaignController] processNode: unknown node id', nodeId);
            return false;
        }
        this.currentNodeId = nodeId;
        if (this.onNodeChange) this.onNodeChange(node);
        // NOTE: completion is recorded when a node *finishes* (see
        // _markCompleted), not on entry — a level node is only complete
        // once advance() moves past it. Entry state is still persisted so
        // resume re-enters the in-progress node.
        await this.saveCampaignState();

        switch (node.type) {
            case 'start': await this._markCompleted(nodeId); await this.continueFlow(node); break;
            case 'level': await this._handleLevelNode(node); break;
            case 'branch':
            case 'if-statement': await this._handleBranchNode(node); break;
            case 'reward': await this._handleRewardNode(node); break;
            case 'variable': await this._handleVariableNode(node); break;
            case 'dialogue': await this._handleDialogueNode(node); break;
            case 'cutscene': await this._handleCutsceneNode(node); break;
            case 'wait': await this._handleWaitNode(node); break;
            case 'random': await this._handleRandomNode(node); break;
            case 'quest': await this._handleQuestNode(node); break;
            case 'battle': await this._handleBattleNode(node); break;
            case 'group':
            case 'comment':
            case 'note':
                await this._markCompleted(nodeId);
                await this.continueFlow(node);
                break;
            default:
                console.warn(`[CampaignController] No handler for node type '${node.type}' (node ${nodeId}); skipping`);
                await this._markCompleted(nodeId);
                await this.continueFlow(node);
                break;
        }
        return true;
    }

    async _markCompleted(nodeId) {
        if (!this.completedNodes.has(nodeId)) {
            this.completedNodes.add(nodeId);
            await this.saveCampaignState();
        }
    }

    async _handleLevelNode(node) {
        const engineType = this._resolveEngineType(node);
        const levelId = node.levelId || node.id;
        const levelPath = node.levelPath || null;
        let projectName = node.projectName || node.project || this.campaignMetadata?.project || null;

        if (!projectName && !levelPath && this._is3DEngine(engineType)) {
            projectName = await this._resolveActiveProjectName();
        }

        try {
            if (this.currentEngineType !== engineType) {
                await this._switchEngine(engineType);
            }

            if (this.currentAdapter) {
                if (projectName && typeof this.currentAdapter.setProject === 'function') {
                    this.currentAdapter.setProject(projectName);
                }
                // Register completion once per adapter instance; re-entering
                // the same level (resume) must not stack duplicate callbacks.
                if (this._completionRegisteredFor !== this.currentAdapter) {
                    this._completionRegisteredFor = this.currentAdapter;
                    this.currentAdapter.onLevelComplete(async (data) => {
                        this.playerData = this.currentAdapter.getPlayerData();
                        try {
                            await this.advance();
                        } catch (error) {
                            console.error('[CampaignController] Failed to advance campaign:', error);
                        }
                    });
                }
                await this.currentAdapter.loadLevel(levelId, levelPath);
                this.currentAdapter.start();
            }
        } catch (error) {
            console.error('Failed to load level:', error);
            throw error;
        }
    }

    _is3DEngine(type) {
        return ['unified-3d', 'topdown-3d', 'fps-3d', 'platformer-3d'].includes(type);
    }

    _resolveEngineType(node) {
        const engineType = node?.engineType || 'rpg-topdown';
        if (engineType !== 'unified-3d') return engineType;

        const aliases = {
            fps: 'fps-3d',
            topdown: 'topdown-3d',
            platformer: 'platformer-3d'
        };
        const requestedMode = node.mode || node.engineMode || node.unifiedMode || 'fps-3d';
        const mode = aliases[requestedMode] || requestedMode;
        if (!['topdown-3d', 'fps-3d', 'platformer-3d'].includes(mode)) {
            throw new Error(`Invalid Unified3D mode: ${requestedMode}`);
        }
        return mode;
    }

    async _resolveActiveProjectName() {
        if (this._activeProjectNameResolved) return this._activeProjectName;
        this._activeProjectNameResolved = true;
        try {
            const res = await fetch('/api/projects/current');
            if (!res.ok) return null;
            const data = await res.json();
            this._activeProjectName = (data?.name && data.name !== 'ROOT') ? data.name : null;
            return this._activeProjectName;
        } catch (e) { return null; }
    }

    async _loadClassicScript(src) {
        const cleanSrc = src.split('?')[0];
        const alreadyLoaded = Array.from(document.scripts || []).some(s => {
            const absSrc = s.src || '';
            const attrSrc = s.getAttribute('src') || '';
            return absSrc.includes(cleanSrc) || attrSrc.includes(cleanSrc);
        });
        if (alreadyLoaded) {
            console.log(`[CampaignController] Script already loaded, skipping: ${src}`);
            return;
        }

        await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            const v = Date.now();
            script.src = `${src}?v=${v}`;
            script.onload = resolve;
            script.onerror = () => {
                // Loud failure: resolving here used to surface later as a
                // confusing "adapter not found" far from the real 404.
                script.remove();
                reject(new Error(`[CampaignController] Failed to load script: ${src}`));
            };
            document.body.appendChild(script);
        });
    }

    async _ensureLegacyAdapter(globalName, scriptPath) {
        if (typeof window !== 'undefined' && typeof window[globalName] === 'function') {
            return window[globalName];
        }
        if (typeof window !== 'undefined' && typeof window.EngineAdapter !== 'function') {
            await this._loadClassicScript('engines/shared/EngineAdapter.legacy.js');
        }
        await this._loadClassicScript(scriptPath);
        if (typeof window === 'undefined' || typeof window[globalName] !== 'function') {
            throw new Error(`${globalName} adapter not found (${scriptPath})`);
        }
        return window[globalName];
    }

    async _loadEngineScripts(engineType) {
        if (this.loadedEngines.has(engineType)) return;
        const scripts = this.engineManifests[engineType];
        if (!scripts) return;
        for (const src of scripts) {
            // Phase 17: Use dynamic import for ES Modules (3D components)
            const isModule = (src.endsWith('Adapter.js') && this._is3DEngine(engineType))
                || src.includes('Engine3D')
                || src.startsWith('engines/unified-3d/')
                || src.startsWith('engines/3d/');

            if (isModule) {
                console.log(`[CampaignController] Importing module: ${src}`);
                const module = await import(`/${src}`);
                if (src.endsWith('Unified3DAdapter.js') && module.default) {
                    this.engineConstructors.set('unified-3d', module.default);
                }
            } else {
                await this._loadClassicScript(src);
            }
        }
        this.loadedEngines.add(engineType);
    }

    /**
     * Serialize engine switches through a promise queue so overlapping calls
     * wait their turn instead of being dropped while isTransitioning is true.
     */
    _switchEngine(newEngineType) {
        const prev = this._switchQueue || Promise.resolve();
        const next = prev.catch(() => {}).then(() => this._performSwitchEngine(newEngineType));
        this._switchQueue = next;
        return next;
    }

    async _performSwitchEngine(newEngineType) {
        this.isTransitioning = true;
        try {
            // Check if we can hot-swap between 3D modes via Unified3DAdapter
            const is3DSwap = this._is3DEngine(newEngineType)
                          && this._is3DEngine(this.currentEngineType)
                          && this.currentAdapter
                          && typeof this.currentAdapter.switchMode === 'function';

            if (is3DSwap) {
                // Hot-swap: reuse the existing Unified3DAdapter, just switch mode
                console.log(`[CampaignController] Hot-swapping 3D mode: ${this.currentEngineType} → ${newEngineType}`);
                this._showTransitionScreen(newEngineType);
                this.playerData = this.currentAdapter.getPlayerData();
                await this.currentAdapter.switchMode(newEngineType);
                if (this.playerData) {
                    await Promise.resolve(this.currentAdapter.setPlayerData(this.playerData));
                }
                this.currentEngineType = newEngineType;
                if (this.onEngineSwitch) this.onEngineSwitch(newEngineType);
            } else {
                // Full engine swap (2D ↔ 3D or between 2D engines)
                if (this.currentAdapter) {
                    this.playerData = this.currentAdapter.getPlayerData();
                    await this.currentAdapter.unloadLevel();
                    this.currentAdapter.destroy();
                    this.currentAdapter = null;
                }
                this._showTransitionScreen(newEngineType);
                await this._loadEngineScripts(newEngineType);

                let adapter;
                switch (newEngineType) {
                    case 'rpg-topdown': {
                        const Adapter = await this._ensureLegacyAdapter('TopDownAdapter', 'engines/shared/TopDownAdapter.js');
                        adapter = new Adapter();
                        break;
                    }
                    case 'iso-pixel': {
                        const Adapter = await this._ensureLegacyAdapter('IsoPixelAdapter', 'engines/shared/IsoPixelAdapter.js');
                        adapter = new Adapter();
                        break;
                    }
                    case 'platformer-2d': {
                        const Adapter = await this._ensureLegacyAdapter('PlatformerAdapter', 'engines/shared/PlatformerAdapter.js');
                        adapter = new Adapter();
                        break;
                    }
                    // All 3D modes use the Unified3DAdapter
                    case 'topdown-3d':
                    case 'fps-3d':
                    case 'platformer-3d':
                        {
                            const UnifiedAdapter = this.engineConstructors.get('unified-3d') || window.Unified3DAdapter;
                            if (!UnifiedAdapter) throw new Error('Unified3DAdapter module did not export a constructor');
                            adapter = new UnifiedAdapter(newEngineType);
                        }
                        break;
                    default: throw new Error(`Unknown engine: ${newEngineType}`);
                }

                if (adapter.setCampaignController) adapter.setCampaignController(this);
                if (adapter.setUsername) adapter.setUsername(this.username);
                await adapter.initialize();
                if (this.achievementSystem) {
                    const targetEngine = adapter.engine || adapter.game?.core;
                    if (targetEngine) {
                        targetEngine.achievementSystem = this.achievementSystem;
                    }
                    this.unlockAchievement('START_GAME');
                }
                if (this.playerData) {
                    const prevWas3D = this._is3DEngine(this.currentEngineType);
                    const nextIs3D = this._is3DEngine(newEngineType);
                    let transferData = this.playerData;
                    if (prevWas3D !== nextIs3D && typeof transferData === 'object') {
                        transferData = { ...transferData, position: undefined, quaternion: undefined, euler: undefined };
                    }
                    await Promise.resolve(adapter.setPlayerData(transferData));
                }
                this.currentAdapter = adapter;
                this._completionRegisteredFor = null;
                this.currentEngineType = newEngineType;
                if (this.onEngineSwitch) this.onEngineSwitch(newEngineType);
            }
        } finally {
            this.isTransitioning = false;
        }
    }

    async advance() {
        const node = this.campaignData.find(n => n.id === this.currentNodeId);
        if (node) await this._markCompleted(node.id);
        if (node && node.type === 'level') {
            this.unlockAchievement('LEVEL_COMPLETE', { target: node.levelId || node.id });
        }
        if (node && node.next) await this.processNode(node.next);
        else this._endCampaign();
    }

    async continueFlow(node) {
        if (node.next) await this.processNode(node.next);
        else if (node.type !== 'level') this._endCampaign();
    }

    _resolveBranchValue(node) {
        const key = node.condition || node.flag;
        if (!key) return false;
        // ConditionEvaluator expressions (e.g. "gold >= 100 && hasKey") win
        // when the evaluator is present and the key is not a plain flag name.
        if (typeof window !== 'undefined' && window.ConditionEvaluator && typeof key === 'string'
            && /[\s<>=!&|+\-*/()']/.test(key)) {
            try { return !!this.checkCondition(key); } catch (e) { /* fall through */ }
        }
        if (Object.prototype.hasOwnProperty.call(this.variables, key)) return this.variables[key];
        if (Object.prototype.hasOwnProperty.call(this.globalFlags, key)) return this.globalFlags[key];
        return false;
    }

    async _handleBranchNode(node) {
        const value = this._resolveBranchValue(node);
        await this._markCompleted(node.id);
        if (value && node.nextTrue) await this.processNode(node.nextTrue);
        else if (!value && node.nextFalse) await this.processNode(node.nextFalse);
        else await this.continueFlow(node);
    }

    async _handleRandomNode(node) {
        const hit = Math.random() * 100 < (node.chance ?? 50);
        if (hit && node.nextTrue) await this.processNode(node.nextTrue);
        else if (!hit && node.nextFalse) await this.processNode(node.nextFalse);
        else await this.continueFlow(node);
    }

    async _handleQuestNode(node) {
        try {
            const questSystem = window.game && window.game.questSystem;
            if (questSystem && node.questId) {
                if (node.questAction === 'complete') {
                    questSystem.complete(node.questId);
                } else if (node.questAction === 'fail') {
                    if (questSystem.active && questSystem.active[node.questId]) {
                        delete questSystem.active[node.questId];
                        if (Array.isArray(questSystem.failed)) questSystem.failed.push(node.questId);
                    }
                } else {
                    questSystem.accept(node.questId);
                }
            } else {
                console.warn('[Campaign] QuestSystem not available on the active engine, skipping quest node');
            }
        } catch (err) {
            console.error('[Campaign] Quest node failed:', err);
        }
        await this._markCompleted(node.id);
        await this.continueFlow(node);
    }

    async _handleBattleNode(node) {
        const enemies = Array.isArray(node.enemies) ? node.enemies : [];
        let spawned = 0;
        try {
            const engine = this.currentAdapter && (this.currentAdapter.engine || this.currentAdapter.game);
            const spawn = engine && (engine.spawnEnemy || engine.spawnEnemies || engine.spawnEntity);
            if (spawn && enemies.length) {
                for (const enemyId of enemies) {
                    const res = spawn.call(engine, enemyId);
                    if (res !== false) spawned++;
                }
            } else if (enemies.length) {
                console.warn(`[Campaign] Battle node ${node.id}: active adapter has no spawn API; ${enemies.length} enemies not spawned (level must pre-place them)`, enemies);
                spawned = enemies.length; // level-authored battles: treat as satisfied
            }
        } catch (err) {
            console.error('[Campaign] Battle node failed:', err);
        }
        console.log(`[Campaign] Battle node ${node.id}: ${spawned}/${enemies.length} enemies ready`);
        await this._markCompleted(node.id);
        await this.continueFlow(node);
    }

    async _handleRewardNode(node) {
        if (node.itemId) {
            const qty = Math.max(1, Math.floor(Number(node.quantity) || 1));
            // Hydrate from ItemDefinitions when available so stackable/rarity
            // metadata is right; fall back to a bare {id} otherwise.
            let def = { id: node.itemId };
            try {
                const reg = (typeof window !== 'undefined' && window.ItemDefinitions) || null;
                const found = reg && typeof reg.getItem === 'function' ? reg.getItem(node.itemId) : null;
                if (found) def = { ...found };
            } catch (e) { /* bare def is fine */ }
            this.inventorySystem.addItem(def, qty);
        }
        if (node.gold) {
            if (!this.playerData || typeof this.playerData !== 'object') this.playerData = {};
            this.playerData.gold = (this.playerData.gold || 0) + Number(node.gold);
        }
        await this._markCompleted(node.id);
        await this.continueFlow(node);
    }

    async _handleVariableNode(node) {
        const flag = node.flag || node.variable;
        const value = (typeof CampaignFormat !== 'undefined' && CampaignFormat && CampaignFormat.coerceVariableValue)
            ? CampaignFormat.coerceVariableValue(node.value)
            : (node.value === 'true' || node.value === true);
        // Single store: variables. globalFlags mirrors booleans for legacy
        // readers (branch resolution checks variables first).
        this.variables[flag] = value;
        if (typeof value === 'boolean') this.globalFlags[flag] = value;
        await this._markCompleted(node.id);
        await this.continueFlow(node);
    }

    async _handleDialogueNode(node) {
        if (window.DialogueSystem) {
            const dialogue = new window.DialogueSystem();
            await dialogue.init();
            
            // If node has speaker and text directly
            if (node.text) {
                dialogue.startCustom(node.text, node.speaker || "SYSTEM", () => {
                    this.continueFlow(node);
                });
            } 
            // If node references a dialogue ID
            else if (node.dialogueId) {
                dialogue.start(node.dialogueId, () => {
                    this.continueFlow(node);
                });
            } else {
                this.continueFlow(node);
            }
        } else {
            console.warn("[Campaign] DialogueSystem not found, skipping dialogue node");
            this.continueFlow(node);
        }
    }

    async _handleCutsceneNode(node) {
        const cutsceneId = node.cutsceneId || node.id;
        if (!window.InteractiveCutsceneEngine) {
            console.warn("[Campaign] InteractiveCutsceneEngine not loaded, skipping cutscene node");
            setTimeout(() => this.continueFlow(node), 1000);
            return;
        }
        try {
            if (!this._cutsceneEngine) {
                this._cutsceneEngine = new window.InteractiveCutsceneEngine(window.game || {});
            }
            const response = await fetch(`/api/cutscenes/${encodeURIComponent(cutsceneId)}`);
            if (!response.ok) throw new Error(`Cutscene not found: ${cutsceneId}`);
            const cutsceneData = await response.json();

            await this._cutsceneEngine.loadCutscene(cutsceneData);
            await new Promise((resolve) => {
                const onEnded = () => {
                    this._cutsceneEngine.eventBus.removeEventListener('cutscene:ended', onEnded);
                    resolve();
                };
                this._cutsceneEngine.eventBus.addEventListener('cutscene:ended', onEnded);
                this._cutsceneEngine.play();
            });
        } catch (err) {
            console.error("[Campaign] Cutscene playback failed:", err);
        }
        this.continueFlow(node);
    }

    async _handleWaitNode(node) {
        setTimeout(() => this.continueFlow(node), (node.duration || 1) * 1000);
    }

    async saveCampaignState() {
        if (!this.username) return;
        if (this.slotId) return await this.saveToSlot();
        const state = { campaignId: this.campaignId, currentNodeId: this.currentNodeId, completedNodes: Array.from(this.completedNodes), globalFlags: this.globalFlags, variables: this.variables, playerData: this.playerData };
        try {
            await fetch(`/api/campaign-state/${this.username}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) });
        } catch (e) {}
    }

    async loadCampaignState() {
        if (!this.username) return;
        if (this.slotId) return await this.loadFromSlot();
        try {
            const res = await fetch(`/api/campaign-state/${this.username}`);
            if (res.ok) {
                const state = await res.json();
                if (state.campaignId === this.campaignId) {
                    this.currentNodeId = state.currentNodeId;
                    this.completedNodes = new Set(state.completedNodes || []);
                    this.globalFlags = state.globalFlags || {};
                    if (state.variables && typeof state.variables === 'object') {
                        for (const k of Object.keys(state.variables)) {
                            if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
                            this.variables[k] = state.variables[k];
                        }
                    }
                    this.playerData = state.playerData;
                }
            }
        } catch (e) {}
    }

    async saveToSlot() {
        if (!this.slotId) return;
        const slot = await SlotManager.getSlot(this.slotId);
        if (!slot) return;
        slot.campaign.currentNode = this.currentNodeId;
        slot.campaign.completedNodes = Array.from(this.completedNodes);
        slot.campaign.globalFlags = this.globalFlags;
        slot.campaign.variables = this.variables;
        slot.player.stats = this.playerData;
        if (this.inventorySystem) {
            slot.player.inventoryData = { items: this.inventorySystem.serialize(), hotbar: this.inventorySystem.hotbarSlots };
        }
        if (this.achievementSystem) {
            slot.player.achievements = [...this.achievementSystem.unlocked];
        }
        await SlotManager.saveSlot(slot);
    }

    async loadFromSlot() {
        const slot = await SlotManager.getSlot(this.slotId);
        if (!slot || slot.isEmpty) return;
        this.currentNodeId = slot.campaign.currentNode;
        this.completedNodes = new Set(slot.campaign.completedNodes || []);
        this.globalFlags = slot.campaign.globalFlags || {};
        if (slot.campaign.variables && typeof slot.campaign.variables === 'object') {
            for (const k of Object.keys(slot.campaign.variables)) {
                if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
                this.variables[k] = slot.campaign.variables[k];
            }
        }
        this.playerData = slot.player.stats;
        if (slot.player.inventoryData && this.inventorySystem) {
            if (slot.player.inventoryData.items) this.inventorySystem.deserialize(slot.player.inventoryData.items);
            if (slot.player.inventoryData.hotbar) this.inventorySystem.hotbarSlots = slot.player.inventoryData.hotbar;
        }
        if (Array.isArray(slot.player.achievements) && this.achievementSystem) {
            const merged = new Set([...this.achievementSystem.unlocked, ...slot.player.achievements]);
            this.achievementSystem._syncUnlocked(Array.from(merged));
            this.achievements = this.achievementSystem.unlocked;
        }
    }

    _endCampaign() {
        if (this.achievementSystem) {
            this.unlockAchievement('CAMPAIGN_COMPLETE', { campaignId: this.campaignId || '' });
        }
        this.autoSave().catch(() => {});
        this._showCompletionScreen();
    }

    _showTransitionScreen(engineType) {
        const screen = document.getElementById('engine-transition-screen');
        const targetText = document.getElementById('transition-target-engine');
        const progressBar = document.getElementById('transition-progress-bar');
        const statusText = document.getElementById('transition-status-text');
        
        if (!screen) {
            console.log(`[UI] Transitioning to ${engineType}...`);
            return;
        }
        
        // Engine name mapping
        const engineNames = {
            'rpg-topdown': 'RPG Top-Down Engine',
            'iso-pixel': 'Isometric Pixel Engine',
            'platformer-2d': 'Platformer 2D Engine',
            'topdown-3d': 'Top-Down 3D Engine',
            'fps-3d': 'FPS 3D Engine',
            'platformer-3d': 'Platformer 3D Engine'
        };
        
        if (targetText) targetText.innerText = engineNames[engineType] || engineType;
        if (progressBar) progressBar.style.width = '0%';
        if (statusText) statusText.innerText = 'Preparing transition...';
        
        // Show screen
        screen.classList.remove('hidden');
        
        // Simulate progress
        setTimeout(() => {
            if (progressBar) progressBar.style.width = '30%';
            if (statusText) statusText.innerText = 'Saving current state...';
        }, 200);
        
        setTimeout(() => {
            if (progressBar) progressBar.style.width = '60%';
            if (statusText) statusText.innerText = 'Loading new engine...';
        }, 600);
        
        setTimeout(() => {
            if (progressBar) progressBar.style.width = '90%';
            if (statusText) statusText.innerText = 'Initializing...';
        }, 1200);
        
        // Hide after engine loads
        setTimeout(() => {
            if (progressBar) progressBar.style.width = '100%';
            if (statusText) statusText.innerText = 'Ready!';
            setTimeout(() => {
                screen.classList.add('hidden');
            }, 500);
        }, 2000);
    }

    _showCompletionScreen() {
        if (typeof window.showCampaignComplete === 'function') {
            window.showCampaignComplete();
        } else if (typeof window.showGameOver === 'function') {
            window.showGameOver();
        } else {
            alert('Campaign Complete!');
        }
    }

    async manualSave() {
        if (this.currentAdapter) this.playerData = this.currentAdapter.getPlayerData();
        await this.saveCampaignState();
    }

    async autoSave() {
        if (this.currentAdapter) this.playerData = this.currentAdapter.getPlayerData();
        await this.saveCampaignState();
    }

    giveItem(id, qty = 1, options = {}) {
        const added = this.inventorySystem.addItem({ id }, qty);
        if (added && !options.silentAchievement && this.achievementSystem) {
            this.unlockAchievement('ITEM_GET', { target: id, itemId: id });
        }
        return added;
    }
    hasItem(id, qty = 1) { return this.inventorySystem.hasItem(id, qty); }
    useInventoryItem(itemId) {
        return this.inventorySystem.useItem(itemId, (item) => {
            if (this.currentAdapter && this.currentAdapter.applyItemEffect) this.currentAdapter.applyItemEffect(item);
        });
    }
    dropInventoryItem(itemId, quantity = 1) { return this.inventorySystem.removeItem(itemId, quantity); }
    getProgress() {
        const executable = Array.isArray(this.campaignData)
            ? this.campaignData.filter(n => n && !['group', 'comment', 'note'].includes(n.type))
            : [];
        const total = executable.length || (this.campaignData.length || 1);
        const completedCount = executable.length
            ? executable.filter(n => this.completedNodes.has(n.id)).length
            : this.completedNodes.size;
        return { percentComplete: Math.min(100, Math.round((completedCount / total) * 100)) };
    }
    getPlayTimeFormatted() {
        const total = Math.floor((Date.now() - (this.playTimeStart || Date.now())) / 1000) + (this.totalPlayTime || 0);
        return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`;
    }
    destroy() {
        if (this.currentAdapter) this.currentAdapter.destroy();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = CampaignController;
if (typeof window !== 'undefined') window.CampaignController = CampaignController;
