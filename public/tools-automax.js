// tools-automax.js — extracted verbatim from tools.html (CSP Wave-2). No behavior change.

// Desktop App (Electron) Mode: Maximize immediately
if (window.electronAPI) {
    window.electronAPI.maximize();
}

// Web Browser Mode: Maximize on first click
document.addEventListener('click', function autoFullscreen() {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(err => {
            console.log('Could not auto-maximize:', err);
        });
    }
    document.removeEventListener('click', autoFullscreen);
}, { once: true });
