// platformer_editor-a.js - extracted verbatim from platformer_editor.html (CSP Wave-2 batch). No behavior change.

function switchSidebarTab(tabId) {
    document.querySelectorAll('.s-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    
    const btn = document.querySelector(`.s-tab[onclick*="${tabId}"]`);
    if (btn) btn.classList.add('active');
    
    const content = document.getElementById(`tab-${tabId}`);
    if (content) content.classList.add('active');

    if (tabId === 'entities') {
        const prefabsPanel = document.getElementById('panel-prefabs');
        if (prefabsPanel) prefabsPanel.style.display = 'block';
    }
}

function toggleSidebar(side) {
    const container = document.getElementById(side === 'left' ? 'sidebar-container' : 'properties-container');
    const handle = document.getElementById(side === 'left' ? 'left-handle' : 'right-handle');
    const isCollapsed = container.classList.toggle('collapsed');
    
    if (side === 'left') {
        handle.innerText = isCollapsed ? '⏵' : '⏴';
    } else {
        handle.innerText = isCollapsed ? '⏴' : '⏵';
    }
    
    // Continuous resize during transition
    let startTime = Date.now();
    const resizeInterval = setInterval(() => {
        if (window.editor) {
            window.editor.setupCanvas();
            window.editor.render();
        }
        if (Date.now() - startTime > 250) clearInterval(resizeInterval);
    }, 16);
}
