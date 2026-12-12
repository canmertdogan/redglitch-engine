// tools-ai-init.js — extracted verbatim from tools.html (CSP Wave-2). No behavior change.

// Initialize AI Micro for ghost-text and Command Bus (ToolRegistry)
import { RedglitchAI } from './ai/redglitch-ai.js?v=7';
if (window.RedglitchAIInstance) {
    window.RedglitchAIInstance.initialize().catch(err => {
        console.error("❌ AI Brain failed to initialize:", err);
    });
}
