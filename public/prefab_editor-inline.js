// prefab_editor-inline.js - extracted verbatim from prefab_editor.html (CSP Wave-2 batch). No behavior change.

    document.addEventListener('click', (e) => {
if (!e.target.closest('.menu-item')) {
    document.querySelectorAll('.menu-dropdown-content').forEach(d => d.classList.remove('open'));
}
if (!e.target.closest('#ctx-menu')) {
    document.getElementById('ctx-menu').style.display = 'none';
}
    });
