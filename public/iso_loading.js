// iso_loading.js - extracted verbatim from iso_editor.html (CSP Wave-2). No behavior change.

    (function(){
        const chars = ['أ','ب','ت','ج','د','ر','س','ص','ط','ع','ف','ق','ك','ل','م','ن','هـ','و','ي'];
        const spitter = document.getElementById('word-spitter');
        const overlay = document.getElementById('loading-overlay');
        
        const interval = setInterval(() => {
            if(overlay.style.display === 'none' || overlay.style.opacity === '0') {
                clearInterval(interval); return;
            }
            
            const el = document.createElement('div');
            el.className = 'spit-word';
            el.innerText = chars[Math.floor(Math.random() * chars.length)];
            
            // Random Direction
            const angle = Math.random() * Math.PI * 2;
            const speed = 50 + Math.random() * 50;
            
            const tx = Math.cos(angle) * speed;
            const ty = Math.sin(angle) * speed;
            
            el.style.transform = `translate(-50%, -50%)`;
            spitter.appendChild(el);
            
            // Animate
            el.animate([
                { transform: `translate(-50%, -50%) scale(0.5)`, opacity: 1 },
                { transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(1.5)`, opacity: 0 }
            ], {
                duration: 800, easing: 'ease-out'
            }).onfinish = () => el.remove();
            
        }, 100);
    })();
