/**
 * CampaignValidator - Validation utilities for campaigns
 * Checks campaign integrity, level file existence, and node references
 */
class CampaignValidator {
    constructor(opts = {}) {
        this.errors = [];
        this.warnings = [];
        this.structuredErrors = [];
        this.structuredWarnings = [];
        // Injectable level-existence checker: async (levelPath, node) => true|false|null
        // null = could not verify (warning). Default: HEAD fetch in browser,
        // skipped (null) in Node tests unless provided.
        this.levelChecker = opts.levelChecker || null;
    }

    _error(nodeId, code, message) {
        this.errors.push(message);
        this.structuredErrors.push({ nodeId: nodeId || null, code, message });
    }
    _warn(nodeId, code, message) {
        this.warnings.push(message);
        this.structuredWarnings.push({ nodeId: nodeId || null, code, message });
    }

    /**
     * Validate entire campaign
     * @param {Object} campaign - Campaign data
     * @returns {Object} Validation result
     */
    async validate(campaign) {
        this.errors = [];
        this.warnings = [];
        this.structuredErrors = [];
        this.structuredWarnings = [];

        if (!campaign) {
            this._error(null, 'NULL_CAMPAIGN', 'Campaign data is null or undefined');
            return this._getResult();
        }

        const nodes = campaign.nodes || campaign;
        if (!Array.isArray(nodes)) {
            this._error(null, 'NODES_NOT_ARRAY', 'Campaign nodes must be an array');
            return this._getResult();
        }

        // Run all validation checks
        this._validateNodeStructure(nodes);
        this._validateNodeReferences(nodes);
        this._validateStartNode(nodes);
        await this._validateLevelFiles(nodes);
        this._validateBranchNodes(nodes);
        this._validateEngineTypes(nodes);
        this._validateReachabilityAndCycles(nodes);

        return this._getResult();
    }

    _validateReachabilityAndCycles(nodes) {
        // Direct traversal (findUnreachableNodes/detectCycles append their
        // own warnings; prefer structured paths here to avoid doubles).
        const unreachable = this._computeUnreachable(nodes);
        if (unreachable.length > 0) {
            this._warn(null, 'UNREACHABLE_NODES', `Unreachable nodes: ${unreachable.join(', ')}`);
        }
        const cycles = this._computeCycles(nodes);
        cycles.forEach(cycle => {
            this._warn(cycle[0] || null, 'CYCLE_DETECTED', `Cycle detected: ${cycle.join(' → ')}`);
        });
    }

    _computeUnreachable(nodes) {
        const reachable = new Set();
        const visited = new Set();
        let startNode = nodes.find(n => n.type === 'start');
        if (!startNode) {
            const targets = new Set();
            nodes.forEach(n => {
                if (n.next) targets.add(n.next);
                if (n.nextTrue) targets.add(n.nextTrue);
                if (n.nextFalse) targets.add(n.nextFalse);
            });
            startNode = nodes.find(n => !targets.has(n.id));
        }
        if (!startNode) startNode = nodes[0];
        const traverse = (nodeId) => {
            if (!nodeId || visited.has(nodeId)) return;
            visited.add(nodeId);
            const node = nodes.find(n => n.id === nodeId);
            if (!node) return;
            reachable.add(nodeId);
            if (node.next) traverse(node.next);
            if (node.nextTrue) traverse(node.nextTrue);
            if (node.nextFalse) traverse(node.nextFalse);
        };
        if (startNode) traverse(startNode.id);
        return nodes.filter(n => !reachable.has(n.id)).map(n => n.id);
    }

    _computeCycles(nodes) {
        const cycles = [];
        const visiting = new Set();
        const visited = new Set();
        const dfs = (nodeId, path = []) => {
            if (visiting.has(nodeId)) {
                const cycleStart = path.indexOf(nodeId);
                cycles.push(path.slice(cycleStart).concat(nodeId));
                return;
            }
            if (visited.has(nodeId)) return;
            visiting.add(nodeId);
            path.push(nodeId);
            const node = nodes.find(n => n.id === nodeId);
            if (node) {
                if (node.next) dfs(node.next, [...path]);
                if (node.nextTrue) dfs(node.nextTrue, [...path]);
                if (node.nextFalse) dfs(node.nextFalse, [...path]);
            }
            visiting.delete(nodeId);
            visited.add(nodeId);
        };
        nodes.forEach(node => { if (!visited.has(node.id)) dfs(node.id); });
        return cycles;
    }

    /**
     * Validate node structure
     * @private
     */
    _validateNodeStructure(nodes) {
        const seen = new Set();
        const duplicateReported = new Set();
        nodes.forEach((node, index) => {
            if (!node.id) {
                this._error(null, 'MISSING_ID', `Node at index ${index} is missing 'id' field`);
            } else if (seen.has(node.id)) {
                if (!duplicateReported.has(node.id)) {
                    duplicateReported.add(node.id);
                    this._error(node.id, 'DUPLICATE_ID', `Duplicate node ID: '${node.id}'`);
                }
            } else {
                seen.add(node.id);
            }
            if (!node.type) {
                this._error(node.id || null, 'MISSING_TYPE', `Node '${node.id || index}' is missing 'type' field`);
            }
        });
    }

    /**
     * Validate node references
     * @private
     */
    _validateNodeReferences(nodes) {
        const nodeIds = new Set(nodes.map(n => n.id));

        nodes.forEach(node => {
            // Check 'next' reference
            if (node.next && !nodeIds.has(node.next)) {
                this._error(node.id || null, 'BAD_NEXT_REF', `Node '${node.id}' references non-existent node '${node.next}'`);
            }

            // Check branch references
            if (node.type === 'branch' || node.type === 'if-statement' || node.type === 'random') {
                if (node.nextTrue && !nodeIds.has(node.nextTrue)) {
                    this._error(node.id || null, 'BAD_NEXT_TRUE_REF', `Node '${node.id}' references non-existent nextTrue '${node.nextTrue}'`);
                }
                if (node.nextFalse && !nodeIds.has(node.nextFalse)) {
                    this._error(node.id || null, 'BAD_NEXT_FALSE_REF', `Node '${node.id}' references non-existent nextFalse '${node.nextFalse}'`);
                }
            }
        });
    }

    /**
     * Validate start node
     * @private
     */
    _validateStartNode(nodes) {
        const startNodes = nodes.filter(n => n.type === 'start');
        
        if (startNodes.length === 0) {
            this.warnings.push('No start node found. Campaign will use first node.');
        }
        
        if (startNodes.length > 1) {
            this.warnings.push(`Multiple start nodes found (${startNodes.length}). Only first will be used.`);
        }
    }

    /**
     * Validate level files exist
     * @private
     */
    async _validateLevelFiles(nodes) {
        const levelNodes = nodes.filter(n => n.type === 'level');

        for (const node of levelNodes) {
            if (!node.levelId && !node.levelPath) {
                this._error(node.id || null, 'LEVEL_MISSING_ID', `Level node '${node.id}' missing levelId or levelPath`);
                continue;
            }

            const levelPath = node.levelPath || `dunyalar/${node.levelId}.json`;

            // Existence is only checked when a checker is available (browser
            // HEAD fetch, or an injected checker in tests). In Node without a
            // checker we cannot verify and stay silent instead of fabricating
            // warnings; a 200 HTML SPA fallback must never count as "found".
            let exists = null;
            if (this.levelChecker) {
                try { exists = await this.levelChecker(levelPath, node); } catch (e) { exists = null; }
            } else if (typeof fetch === 'function' && typeof window !== 'undefined') {
                try {
                    const response = await fetch(levelPath, { method: 'HEAD' });
                    const ct = response.headers && response.headers.get ? (response.headers.get('content-type') || '') : '';
                    exists = response.ok && !ct.includes('text/html');
                } catch (error) { exists = null; }
            }

            if (exists === false) {
                this._error(node.id || null, 'LEVEL_FILE_NOT_FOUND', `Level file not found: ${levelPath} (node '${node.id}')`);
            } else if (exists === null && (this.levelChecker || typeof window !== 'undefined')) {
                this._warn(node.id || null, 'LEVEL_FILE_UNVERIFIED', `Could not verify level file: ${levelPath} (node '${node.id}')`);
            }
        }
    }

    /**
     * Validate branch nodes
     * @private
     */
    _validateBranchNodes(nodes) {
        const branchNodes = nodes.filter(n => 
            n.type === 'branch' || n.type === 'if-statement' || n.type === 'random'
        );

        branchNodes.forEach(node => {
            if (!node.nextTrue) {
                this._warn(node.id || null, 'BRANCH_MISSING_TRUE', `Branch node '${node.id}' missing nextTrue path`);
            }
            if (!node.nextFalse) {
                this._warn(node.id || null, 'BRANCH_MISSING_FALSE', `Branch node '${node.id}' missing nextFalse path`);
            }

            if (node.type === 'branch' || node.type === 'if-statement') {
                if (!node.condition && !node.flag) {
                    this._error(node.id || null, 'BRANCH_MISSING_CONDITION', `Branch node '${node.id}' missing condition/flag`);
                }
            }

            if (node.type === 'random') {
                if (node.chance === undefined) {
                    this._warn(node.id || null, 'RANDOM_MISSING_CHANCE', `Random node '${node.id}' missing chance, defaulting to 50%`);
                }
                if (typeof node.chance === 'number' && (node.chance < 0 || node.chance > 100)) {
                    this._error(node.id || null, 'RANDOM_CHANCE_RANGE', `Random node '${node.id}' chance must be 0-100`);
                }
            }
        });

        // Per-type field rules (registry: docs/campaign/CAMPAIGN_CONTRACT.md)
        nodes.forEach(node => {
            if (node.type === 'reward') {
                if (!node.itemId && node.gold === undefined) {
                    this._warn(node.id || null, 'REWARD_EMPTY', `Reward node '${node.id}' has neither itemId nor gold`);
                }
                if (node.quantity !== undefined && (typeof node.quantity !== 'number' || node.quantity < 1)) {
                    this._error(node.id || null, 'REWARD_BAD_QUANTITY', `Reward node '${node.id}' quantity must be >= 1`);
                }
            }
            if (node.type === 'variable' && !(node.flag || node.variable)) {
                this._error(node.id || null, 'VARIABLE_MISSING_FLAG', `Variable node '${node.id}' missing flag/variable`);
            }
            if (node.type === 'battle') {
                if (!Array.isArray(node.enemies) || node.enemies.length === 0) {
                    this._warn(node.id || null, 'BATTLE_NO_ENEMIES', `Battle node '${node.id}' has no enemies configured`);
                }
            }
            if (node.type === 'mini-game') {
                this._error(node.id || null, 'UNWIRED_NODE_TYPE', `Node '${node.id}' type 'mini-game' has no runtime handler (will be skipped)`);
            }
            if (node.type === 'quest' && !node.questId) {
                this._warn(node.id || null, 'QUEST_MISSING_ID', `Quest node '${node.id}' missing questId`);
            }
            if (node.type === 'cutscene' && !node.cutsceneId) {
                this._warn(node.id || null, 'CUTSCENE_MISSING_ID', `Cutscene node '${node.id}' missing cutsceneId`);
            }
        });
    }

    /**
     * Validate engine types
     * @private
     */
    _validateEngineTypes(nodes) {
        const validEngines = ['rpg-topdown', 'iso-pixel', 'platformer-2d', 'unified-3d', 'topdown-3d', 'fps-3d', 'platformer-3d'];
        const levelNodes = nodes.filter(n => n.type === 'level');

        levelNodes.forEach(node => {
            if (!node.engineType) {
                this._warn(node.id || null, 'LEVEL_MISSING_ENGINE', `Level node '${node.id}' missing engineType, will default to 'rpg-topdown'`);
            } else if (!validEngines.includes(node.engineType)) {
                this._error(node.id || null, 'LEVEL_BAD_ENGINE', `Level node '${node.id}' has invalid engineType '${node.engineType}'`);
            }
            if (node.engineType === 'unified-3d') {
                const mode = node.mode || node.engineMode || node.unifiedMode || 'fps-3d';
                const aliases = { fps: 'fps-3d', topdown: 'topdown-3d', platformer: 'platformer-3d' };
                const resolved = aliases[mode] || mode;
                if (!['topdown-3d', 'fps-3d', 'platformer-3d'].includes(resolved)) {
                    this._error(node.id || null, 'LEVEL_BAD_3D_MODE', `Level node '${node.id}' has invalid unified-3d mode '${mode}'`);
                }
            }
        });
    }

    /**
     * Check for unreachable nodes
     * @param {Array} nodes - Campaign nodes
     * @returns {Array} Unreachable node IDs
     */
    findUnreachableNodes(nodes) {
        const reachable = new Set();
        const visited = new Set();

        // Find start node
        let startNode = nodes.find(n => n.type === 'start');
        if (!startNode) {
            const targets = new Set();
            nodes.forEach(n => {
                if (n.next) targets.add(n.next);
                if (n.nextTrue) targets.add(n.nextTrue);
                if (n.nextFalse) targets.add(n.nextFalse);
            });
            startNode = nodes.find(n => !targets.has(n.id));
        }
        if (!startNode) startNode = nodes[0];

        // Traverse from start
        const traverse = (nodeId) => {
            if (!nodeId || visited.has(nodeId)) return;
            visited.add(nodeId);
            
            const node = nodes.find(n => n.id === nodeId);
            if (!node) return;
            
            reachable.add(nodeId);
            
            if (node.next) traverse(node.next);
            if (node.nextTrue) traverse(node.nextTrue);
            if (node.nextFalse) traverse(node.nextFalse);
        };

        if (startNode) {
            traverse(startNode.id);
        }

        // Find unreachable nodes
        const unreachable = nodes
            .filter(n => !reachable.has(n.id))
            .map(n => n.id);

        if (unreachable.length > 0) {
            this.warnings.push(`Unreachable nodes: ${unreachable.join(', ')}`);
        }

        return unreachable;
    }

    /**
     * Detect cycles in campaign graph
     * @param {Array} nodes - Campaign nodes
     * @returns {Array} Cycles detected
     */
    detectCycles(nodes) {
        const cycles = [];
        const visiting = new Set();
        const visited = new Set();

        const dfs = (nodeId, path = []) => {
            if (visiting.has(nodeId)) {
                // Found a cycle
                const cycleStart = path.indexOf(nodeId);
                cycles.push(path.slice(cycleStart).concat(nodeId));
                return;
            }
            if (visited.has(nodeId)) return;

            visiting.add(nodeId);
            path.push(nodeId);

            const node = nodes.find(n => n.id === nodeId);
            if (node) {
                if (node.next) dfs(node.next, [...path]);
                if (node.nextTrue) dfs(node.nextTrue, [...path]);
                if (node.nextFalse) dfs(node.nextFalse, [...path]);
            }

            visiting.delete(nodeId);
            visited.add(nodeId);
        };

        nodes.forEach(node => {
            if (!visited.has(node.id)) {
                dfs(node.id);
            }
        });

        if (cycles.length > 0) {
            cycles.forEach(cycle => {
                this.warnings.push(`Cycle detected: ${cycle.join(' → ')}`);
            });
        }

        return cycles;
    }

    /**
     * Get validation result
     * @private
     */
    _getResult() {
        return {
            valid: this.errors.length === 0,
            errors: this.errors,
            warnings: this.warnings,
            structuredErrors: this.structuredErrors || [],
            structuredWarnings: this.structuredWarnings || [],
            hasWarnings: this.warnings.length > 0
        };
    }

    /**
     * Format validation result as string
     * @param {Object} result - Validation result
     * @returns {string}
     */
    static formatResult(result) {
        let output = '';

        if (result.valid) {
            output += '✓ Campaign validation passed\n';
        } else {
            output += '✗ Campaign validation failed\n';
        }

        if (result.errors.length > 0) {
            output += '\nErrors:\n';
            result.errors.forEach(err => {
                output += `  ✗ ${err}\n`;
            });
        }

        if (result.warnings.length > 0) {
            output += '\nWarnings:\n';
            result.warnings.forEach(warn => {
                output += `  ⚠ ${warn}\n`;
            });
        }

        return output;
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = CampaignValidator;
}
