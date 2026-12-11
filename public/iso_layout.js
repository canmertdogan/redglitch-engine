// iso_layout.js - extracted verbatim from iso_editor.html (CSP Wave-2). No behavior change.

function toggleInspector(force) {
    const el = document.getElementById('inspector-container');
    const btn = document.getElementById('inspector-handle');
    const isCollapsed = el.style.width === '12px'; 
    
    let shouldOpen = isCollapsed;
    if (typeof force === 'boolean') shouldOpen = force;
    
    el.style.width = shouldOpen ? '280px' : '12px';
    btn.innerText = shouldOpen ? '⏵' : '⏴';
    
    // Trigger canvas resize after CSS transition (100ms)
    setTimeout(() => {
        if (typeof resize === 'function') resize();
    }, 120);
}

// Bottom Palette Tab Switching
function setPaletteTab(tabName) {
    document.querySelectorAll('.palette-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.panel === tabName);
    });
    document.querySelectorAll('.palette-panel').forEach(panel => {
        panel.classList.toggle('active', panel.id === 'bp-' + tabName);
    });
}

// Toggle Bottom Palette collapse
function toggleBottomPalette() {
    const palette = document.getElementById('bottom-palette');
    const icon = document.getElementById('palette-toggle-icon');
    palette.classList.toggle('collapsed');
    icon.classList.toggle('fa-chevron-down', !palette.classList.contains('collapsed'));
    icon.classList.toggle('fa-chevron-up', palette.classList.contains('collapsed'));
    
    setTimeout(() => {
        if (typeof resize === 'function') resize();
    }, 120);
}

// Resizer logic for horizontal (width)
const makeResizable = (resizerId, targetId, direction = 'right') => {
    const resizer = document.getElementById(resizerId);
    const target = document.getElementById(targetId);
    if (!resizer || !target) return;
    resizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = parseInt(document.defaultView.getComputedStyle(target).width, 10);
        const doDrag = (e) => {
            if (direction === 'right') target.style.width = (startWidth + e.clientX - startX) + 'px';
            else target.style.width = (startWidth - e.clientX + startX) + 'px';
            if (typeof resize === 'function') resize();
        };
        const stopDrag = () => {
            window.removeEventListener('mousemove', doDrag);
            window.removeEventListener('mouseup', stopDrag);
        };
        window.addEventListener('mousemove', doDrag);
        window.addEventListener('mouseup', stopDrag);
    });
};

// Resizer logic for vertical (height) - bottom palette
const makeResizableV = (resizerId, targetId) => {
    const resizer = document.getElementById(resizerId);
    const target = document.getElementById(targetId);
    if (!resizer || !target) return;
    resizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startY = e.clientY;
        const startHeight = parseInt(document.defaultView.getComputedStyle(target).height, 10);
        const doDrag = (e) => {
            const newHeight = startHeight - (e.clientY - startY);
            target.style.height = Math.max(100, Math.min(350, newHeight)) + 'px';
            if (typeof resize === 'function') resize();
        };
        const stopDrag = () => {
            window.removeEventListener('mousemove', doDrag);
            window.removeEventListener('mouseup', stopDrag);
        };
        window.addEventListener('mousemove', doDrag);
        window.addEventListener('mouseup', stopDrag);
    });
};

makeResizable('resizer-right', 'inspector-container', 'left');
makeResizableV('resizer-bottom', 'bottom-palette');

// CSP Wave-2: exported for delegated handlers (was inline onclick target).
window.toggleBottomPalette = toggleBottomPalette;
window.setPaletteTab = setPaletteTab;
window.toggleInspector = toggleInspector;
