// iso_play-b.js - extracted verbatim from iso_play.html (CSP Wave-2 batch). No behavior change.

window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'redglitch:runtime-pause-toggle' && window.game && typeof window.game.togglePause === 'function') {
        window.game.togglePause();
    }
});
