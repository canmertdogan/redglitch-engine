// editor_layout.js - extracted verbatim from editor.html (CSP Wave-2). No behavior change.

// --- LAYOUT LOGIC ---
function toggleInspector() {
    const el = document.getElementById('inspector');
    const btn = document.getElementById('inspector-handle');
    el.classList.toggle('collapsed');
    btn.innerText = el.classList.contains('collapsed') ? '⏴' : '⏵';
}

function toggleSidebar() {
    const el = document.getElementById('sidebar');
    const btn = document.getElementById('sidebar-handle');
    el.classList.toggle('collapsed');
    btn.innerText = el.classList.contains('collapsed') ? '⏵' : '⏴';
}

// Resizers
const makeResizable = (resizerId, targetId, direction = 'right') => {
    const resizer = document.getElementById(resizerId);
    const target = document.getElementById(targetId);
    
    resizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        window.addEventListener('mousemove', resize);
        window.addEventListener('mouseup', stopResize);
    });

    function resize(e) {
        if(direction === 'right') {
            // Resizing Left Panel
            const w = e.clientX - target.getBoundingClientRect().left;
            if(w > 50 && w < 600) target.style.width = w + 'px';
        } else {
            // Resizing Right Panel (dragging left edge)
            // The inspector is inside a flex container at the end. 
            // e.clientX is position. Width = windowWidth - clientX.
            const w = window.innerWidth - e.clientX - 12; // 12 for handle
            if(w > 50 && w < 600) target.style.width = w + 'px';
        }
    }

    function stopResize() {
        window.removeEventListener('mousemove', resize);
        window.removeEventListener('mouseup', stopResize);
    }
};

makeResizable('resizer-left', 'sidebar', 'right');
makeResizable('resizer-right', 'inspector', 'left');

// CSP Wave-2: layout handlers were inline onclick targets; export them.
window.toggleInspector = toggleInspector;
window.toggleSidebar = toggleSidebar;
