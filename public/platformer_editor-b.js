// platformer_editor-b.js - extracted verbatim from platformer_editor.html (CSP Wave-2 batch). No behavior change.

import { StudioBridge } from '/ai/studio-bridge.js';
window.StudioBridge = StudioBridge;
window.dispatchEvent(new Event('studio-bridge-ready'));
