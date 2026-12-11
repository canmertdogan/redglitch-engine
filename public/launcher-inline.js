// launcher-inline.js - extracted verbatim from launcher.html (CSP Wave-2 batch). No behavior change.

// Splash screen animation
const clearSplash = () => {
    const splash = document.getElementById('splash-screen');
    if (splash) {
        splash.classList.add('fade-out');
        setTimeout(() => { if(splash.parentNode) splash.remove(); }, 750);
    }
};

window.addEventListener('load', () => {
    let progress = 0;
    const pBar = document.getElementById('splash-progress-bar');
    const pText = document.getElementById('splash-progress-text');
    const steps = ['BOOTING CORE', 'MOUNTING SYSTEMS', 'LOADING ASSETS', 'INITIALIZING', 'READY'];
    
    const interval = setInterval(() => {
        progress += Math.random() * 4 + 1;
        if (progress >= 100) {
            progress = 100;
            clearInterval(interval);
            setTimeout(clearSplash, 300);
        }
        if (pBar) pBar.style.width = progress + '%';
        if (pText) pText.innerText = steps[Math.min(Math.floor((progress / 100) * steps.length), steps.length - 1)];
    }, 50);
});
