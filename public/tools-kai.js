// tools-kai.js — extracted verbatim from tools.html (CSP Wave-2). No behavior change.

// Kai Bridge to parent
function ensureKaiSrc() {
    const iframe = document.getElementById('kai-ai-panel');
    if (iframe && !iframe.getAttribute('src') && iframe.dataset && iframe.dataset.src) {
        iframe.src = iframe.dataset.src;
    }
    return iframe;
}

window.KAI = {
    toggleMode: () => {
        // Killswitch: while the AI is actively generating, a click aborts
        // just the in-flight response instead of tearing down the whole session.
        const btn = document.getElementById('parent-kai-mode-toggle');
        if (btn && btn.classList.contains('thinking')) {
            if (window.irab && window.irab.abort) window.irab.abort();
            return;
        }
        const iframe = ensureKaiSrc();
        if (iframe && iframe.contentWindow && iframe.contentWindow.toggleKaiMode) {
            iframe.contentWindow.toggleKaiMode();
        } else if (iframe && iframe.dataset && iframe.dataset.src) {
            iframe.addEventListener('load', () => {
                if (iframe.contentWindow && iframe.contentWindow.toggleKaiMode) {
                    iframe.contentWindow.toggleKaiMode();
                }
            }, { once: true });
        }
    },
    setModel: (provider) => {
        let settings = {};
        try { settings = JSON.parse(localStorage.getItem('kai_settings') || '{}'); } catch (_) {}
        settings.provider = provider;
        localStorage.setItem('kai_settings', JSON.stringify(settings));

        if (provider !== 'native' && window.destroyIrabBridge) {
            window.destroyIrabBridge();
        } else if (provider === 'native' && window.ensureIrabBridge) {
            const aiFlag = localStorage.getItem('kai_ai_enabled');
            if (aiFlag === 'true' || aiFlag === 'easy') {
                window.ensureIrabBridge({ force: false });
            }
        }
        if (window.KAI.syncStatus) window.KAI.syncStatus();

        // Push into the live settings controller (if the Kai panel is already loaded)
        // so the switch takes effect immediately without a page reload.
        const iframe = document.getElementById('kai-ai-panel');
        const AISettings = iframe && iframe.contentWindow && iframe.contentWindow.AISettings;
        if (AISettings) {
            AISettings.settings.provider = provider;
            AISettings.saveSettings();
        }
        const AIChatUI = iframe && iframe.contentWindow && iframe.contentWindow.AIChatUI;
        if (AIChatUI) AIChatUI.updateChatMeta();
        if (window.KAI.showBalloon) {
            const labels = {
                openrouter: 'OpenRouter (Universal)',
                'google-ai-studio': 'Google AI Studio',
                openai: 'OpenAI Direct',
                anthropic: 'Anthropic Claude',
                gemini: 'Google Gemini',
                groq: 'Groq LPU',
                deepseek: 'DeepSeek',
                mistral: 'Mistral AI',
                ollama: 'Ollama (Local)',
                custom: 'Custom Gateway',
                native: 'Native Cortex'
            };
            window.KAI.showBalloon(`Model switched to ${labels[provider] || provider}.`);
        }
    },
    showBalloon: (text) => {
        const iframe = document.getElementById('kai-ai-panel');
        if (iframe && iframe.contentWindow && iframe.contentWindow.AIChatUI) {
            iframe.contentWindow.AIChatUI.showSpeechBubble(text);
        }
    },
    openChat: () => {
        const iframe = ensureKaiSrc();
        if (iframe && iframe.contentWindow && iframe.contentWindow.AIChatUI) {
            iframe.contentWindow.AIChatUI.openChat();
        } else if (iframe && iframe.dataset && iframe.dataset.src) {
            iframe.addEventListener('load', () => {
                if (iframe.contentWindow && iframe.contentWindow.AIChatUI) {
                    iframe.contentWindow.AIChatUI.openChat();
                }
            }, { once: true });
        }
    },
    dismissBalloon: () => {
        const iframe = document.getElementById('kai-ai-panel');
        if (iframe && iframe.contentWindow && iframe.contentWindow.AIChatUI) {
            iframe.contentWindow.AIChatUI.dismiss();
        }
    },
    injectContext: (text) => {
        const iframe = document.getElementById('kai-ai-panel');
        if (iframe && iframe.contentWindow && iframe.contentWindow.AIChatUI) {
            const input = iframe.contentWindow.document.getElementById('ai-chat-input');
            if (input) {
                input.value = text;
                // Don't auto-send, let the user review
            }
        }
    }
};
// Legacy alias
window.IRAB = window.KAI;

window.addEventListener('load', () => {
    const iframe = document.getElementById('kai-ai-panel');
    if (!iframe) return;
    
    let hitZones = [];

    // Hit detection logic
    const checkHit = (coords) => {
        const { clientX: x, clientY: y } = coords;
        let hit = false;
        for (const zone of hitZones) {
            if (x >= zone.left && x <= zone.right && y >= zone.top && y <= zone.bottom) {
                hit = true;
                break;
            }
        }
        iframe.style.pointerEvents = hit ? 'auto' : 'none';
    };

    // Listen for data from the assistant
    window.addEventListener('message', (e) => {
        if (!e.data) return;
        
        if (e.data.type === 'kai:hitzones') {
            hitZones = e.data.zones;
        } else if (e.data.type === 'kai:mousemove') {
            checkHit(e.data);
        }
    });

    // Listen on parent window
    window.addEventListener('mousemove', (e) => checkHit(e));
    window.addEventListener('mousedown', (e) => checkHit(e));

    iframe.addEventListener('load', () => {
        try {
            const doc = iframe.contentWindow.document;
            doc.body.style.background = 'transparent';
            console.log('✅ Kai System Online (Smart Mode)!');
        } catch (e) {
            console.warn('Kai: Cross-origin blocked hit detection fallback:', e);
            iframe.style.pointerEvents = 'auto';
        }
    });

    if (!iframe.getAttribute('src') && iframe.dataset && iframe.dataset.src) {
        const mountDeferredKai = () => {
            if (!iframe.getAttribute('src')) iframe.src = iframe.dataset.src;
        };
        if (typeof requestIdleCallback === 'function') {
            requestIdleCallback(mountDeferredKai, { timeout: 300 });
        } else {
            setTimeout(mountDeferredKai, 80);
        }
    }
});
