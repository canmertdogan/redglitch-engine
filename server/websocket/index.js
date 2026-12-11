const WebSocket = require('ws');
const chokidar = require('chokidar');
const path = require('path');

/**
 * Setup WebSocket server with file watching capabilities
 * @param {http.Server} server - HTTP server instance
 * @param {Object} options - Configuration options
 * @param {string} options.rootDir - Root directory for file watching
 * @param {Function} options.getActiveProject - Function that returns current active project path
 * @param {string} options.projectsRoot - Projects root directory
 * @returns {Object} WebSocket server instance and utility functions
 */
function setupWebSocket(server, options = {}) {
    // FINDING-10: origin/host verify + no absolute path leak
    const {
        rootDir = __dirname,
        getActiveProject = () => rootDir,
        projectsRoot = path.join(rootDir, 'projects')
    } = options;

    const { hasLoopbackHost, isAllowedLoopbackOrigin } = require('../middleware/logging');
    const wss = new WebSocket.Server({ server, verifyClient: (info) => {
        // Reject DNS-rebinding hosts and opaque/null browser origins.
        // Missing Origin remains available to non-browser local tooling.
        if (!hasLoopbackHost(info.req.headers)) return false;
        const headers = { ...info.req.headers };
        if (info.origin && !headers.origin) headers.origin = info.origin;
        return isAllowedLoopbackOrigin(headers);
    }});
    const connectedClients = new Set();
    let fileWatcher = null;

    // WebSocket connection handling
    wss.on('connection', (ws) => {
        // console.log('[WebSocket] Client connected');
        connectedClients.add(ws);
        
        const activeProject = getActiveProject();
        
        // Send initial status
        ws.send(JSON.stringify({
            type: 'system:connected',
            data: {
                timestamp: Date.now(),
                activeProject: activeProject === rootDir ? 'ROOT' : path.basename(activeProject)
            }
        }));
        
        ws.on('message', (message) => {
            try {
                const msgStr = message.toString();
                if (msgStr.length > 1024 * 1024) { // 1MB limit
                    console.warn('[WebSocket] Message too large, dropping');
                    return;
                }
                const data = JSON.parse(msgStr);
                
                // Broadcast to all other connected clients.
                // Snapshot the Set first: a send() can trigger close/error on another
                // client, which mutates connectedClients during iteration.
                for (const client of Array.from(connectedClients)) {
                    if (client !== ws && client.readyState === WebSocket.OPEN) {
                        client.send(msgStr);
                    }
                }
                
                // console.log('[WebSocket] Broadcasted event:', data.type);
            } catch (err) {
                console.error('[WebSocket] Invalid message received:', err);
            }
        });
        
        ws.on('close', () => {
            // console.log('[WebSocket] Client disconnected');
            connectedClients.delete(ws);
        });
        
        ws.on('error', (error) => {
            console.error('[WebSocket] Error:', error);
            connectedClients.delete(ws);
        });
    });

    // Utility function to broadcast to all WebSocket clients.
    // Snapshot the Set first to avoid mutation-during-iteration races.
    function broadcastToClients(data) {
        const message = JSON.stringify(data);
        for (const client of Array.from(connectedClients)) {
            if (client.readyState === WebSocket.OPEN) {
                client.send(message);
            }
        }
    }

    // File watching for hot reload
    function startFileWatcher() {
        if (fileWatcher) {
            fileWatcher.close();
        }
        
        const activeProject = getActiveProject();
        const watchPaths = [
            path.join(rootDir, 'public'),
            activeProject !== rootDir ? activeProject : null
        ].filter(Boolean);
        
        fileWatcher = chokidar.watch(watchPaths, {
            // Skip huge vendored/binary trees: thousands of files here cost
            // startup CPU + inotify/fsevents handles for zero hot-reload value.
            ignored: /node_modules|[\\/]\.git[\\/]|[\\/](dist|builds|studio-dist|lib|sprite-art|muzikler|fonts|saves|chroma_db)[\\/]|\.(glb|wasm|onnx|ttf|woff2?)$|corpus-embeddings\.json$/,
            persistent: true,
            ignoreInitial: true,
            awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 }
        });
        
        fileWatcher
            .on('change', (filePath) => {
                const relativePath = path.relative(rootDir, filePath);
                // console.log(`[FileWatcher] File changed: ${relativePath}`);
                
                broadcastToClients({
                    type: 'file:changed',
                    data: {
                        path: relativePath,
                        timestamp: Date.now()
                    }
                });
            })
            .on('add', (filePath) => {
                const relativePath = path.relative(rootDir, filePath);
                // console.log(`[FileWatcher] File added: ${relativePath}`);
                
                broadcastToClients({
                    type: 'file:added',
                    data: {
                        path: relativePath,
                        timestamp: Date.now()
                    }
                });
            })
            .on('unlink', (filePath) => {
                const relativePath = path.relative(rootDir, filePath);
                // console.log(`[FileWatcher] File deleted: ${relativePath}`);
                
                broadcastToClients({
                    type: 'file:deleted',
                    data: {
                        path: relativePath,
                        timestamp: Date.now()
                    }
                });
            });
        
        // console.log('[FileWatcher] Started watching:', watchPaths);
    }

    // Stop file watcher
    function stopFileWatcher() {
        if (fileWatcher) {
            fileWatcher.close();
            fileWatcher = null;
            // console.log('[FileWatcher] Stopped watching');
        }
    }

    // Graceful shutdown: close WebSocket server and file watcher.
    function close() {
        stopFileWatcher();
        // Close all client connections first to avoid send-during-close races.
        for (const client of Array.from(connectedClients)) {
            try {
                if (client.readyState === WebSocket.OPEN) client.close();
            } catch (_) { /* ignore */ }
        }
        connectedClients.clear();
        wss.close();
    }

    return {
        wss,
        broadcastToClients,
        startFileWatcher,
        stopFileWatcher,
        close,
        getConnectedClients: () => connectedClients
    };
}

module.exports = setupWebSocket;
