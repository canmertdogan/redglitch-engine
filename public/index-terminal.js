        (function() {
            const output = document.getElementById('terminal-output');
            const input = document.getElementById('command-input');
            const statusChip = document.getElementById('status-chip');

            let unlocked = localStorage.getItem('redglitch_terminal_unlocked') === '1';
            let clueStep = 0;
            let history = [];
            let historyIndex = 0;

            function line(text, klass) {
                const span = document.createElement('span');
                span.className = klass ? "line " + klass : "line";
                span.textContent = text;
                output.appendChild(span);
                output.appendChild(document.createTextNode("\n"));
                output.scrollTop = output.scrollHeight;
            }

            function boot() {
                line("REDGLITCH SECURE NODE // RETRO TERMINAL INTERFACE", "warn");
                line("Build 1.0.43 // Session initialized.", "dim");
                line("Type 'help' to list commands.", "dim");
                line("");
                line("Puzzle objective: recover the passphrase and unlock hidden commands.", "warn");
                line("Hint: run 'clue' more than once.");
                if (unlocked) {
                    statusChip.textContent = "unlocked";
                    line("Welcome back, operator. Secret channel already unlocked.", "warn");
                }
            }

            function clearOutput() {
                output.textContent = "";
            }

            function unlock() {
                unlocked = true;
                localStorage.setItem('redglitch_terminal_unlocked', '1');
                statusChip.textContent = "unlocked";
                line("PASSCODE ACCEPTED. Secret channel unlocked.", "warn");
                line("Now available: run secret, run credits, run campaign, run quick, run editor, run tools");
            }

            function listHelp() {
                line("Available commands:", "dim");
                line("  help       - show this list");
                line("  clear      - clear terminal");
                line("  whoami     - show active profile");
                line("  clue       - reveal passphrase clues");
                line("  bootlog    - replay puzzle briefing");
                line("  run <cmd>  - open pages (more unlock after puzzle)");
                line("  reset      - lock terminal again");
            }

            function doRun(arg) {
                const map = {
                    credits: "credits.html",
                    campaign: "slot_selection.html",
                    quick: "campaign_launcher.html",
                    editor: "campaign_editor.html",
                    tools: "tools.html",
                    secret: "credits.html#decoded"
                };

                if (!arg) {
                    line("Usage: run <credits|campaign|quick|editor|tools|secret>", "error");
                    return;
                }

                if (!unlocked && arg !== "credits") {
                    line("Channel locked. Solve the puzzle first. Try: clue", "error");
                    return;
                }

                const target = map[arg];
                if (!target) {
                    line("Unknown run target: " + arg, "error");
                    return;
                }

                line("Launching: " + arg + "...", "dim");
                window.location.href = target;
            }

            function doClue() {
                clueStep += 1;
                if (clueStep === 1) {
                    line("CLUE[1]: The key starts with the engine core: V8", "warn");
                    return;
                }
                if (clueStep === 2) {
                    line("CLUE[2]: Add a separator, then the word 'EASTER'.", "warn");
                    return;
                }
                if (clueStep === 3) {
                    line("CLUE[3]: End with another separator and 'REDGLITCH'.", "warn");
                    line("Submit with: pass <phrase>", "dim");
                    return;
                }
                line("No more clues. Build the phrase from all parts.", "dim");
            }

            function resetLock() {
                unlocked = false;
                clueStep = 0;
                localStorage.removeItem('redglitch_terminal_unlocked');
                statusChip.textContent = "locked";
                line("Terminal lock restored.", "warn");
            }

            function runCommand(raw) {
                const command = raw.trim();
                if (!command) return;

                history.push(command);
                historyIndex = history.length;

                line("operator@redglitch:~$ " + command, "dim");
                const [cmd, ...rest] = command.split(/\s+/);
                const arg = rest.join(" ");

                if (cmd === "help") return listHelp();
                if (cmd === "clear") return clearOutput();
                if (cmd === "whoami") {
                    const user = localStorage.getItem('redglitch_username') || "guest";
                    line("active-profile: " + user);
                    return;
                }
                if (cmd === "clue") return doClue();
                if (cmd === "bootlog") return boot();
                if (cmd === "reset") return resetLock();
                if (cmd === "run") return doRun(arg.toLowerCase());
                if (cmd === "pass") {
                    if (arg.toUpperCase() === "V8-EASTER-REDGLITCH") unlock();
                    else line("Invalid passphrase.", "error");
                    return;
                }

                line("Unknown command: " + cmd + " (try 'help')", "error");
            }

            input.addEventListener('keydown', (event) => {
                if (event.key === "Enter") {
                    runCommand(input.value);
                    input.value = "";
                    return;
                }

                if (event.key === "ArrowUp") {
                    if (history.length === 0) return;
                    historyIndex = Math.max(0, historyIndex - 1);
                    input.value = history[historyIndex] || "";
                    event.preventDefault();
                    return;
                }

                if (event.key === "ArrowDown") {
                    if (history.length === 0) return;
                    historyIndex = Math.min(history.length, historyIndex + 1);
                    input.value = history[historyIndex] || "";
                    event.preventDefault();
                }
            });

            boot();
            input.focus();
        })();

// --- CSP Wave-2: delegated actions (formerly inline on* handlers) ---
(function installCspDelegator() {
    const SPECIALS = {
        goTools: () => { window.location.href = 'tools.html'; },
        goDashboard: () => { window.location.href = 'dashboard.html'; },
        clickFileInput: () => document.getElementById('file-input')?.click(),
    };
    function resolveFn(name) {
        if (name.startsWith('window.')) return window[name.slice(7)];
        if (name.includes('.')) return name.split('.').reduce((o, k) => (o == null ? undefined : o[k]), window);
        return window[name];
    }
    function exprVal(expr, el, event) {
        if (expr === 'this.value') return el.value;
        if (expr === 'this.checked') return el.checked;
        if (expr === 'this') return el;
        if (expr === 'event') return event;
        if (expr === 'this.valueEqTrue') return el.value === 'true';
        if (expr.startsWith('parseInt:')) return parseInt(exprVal(expr.slice(9), el, event), 10);
        return undefined;
    }
    function resolveCall(spec, el, event) {
        const bar = spec.indexOf('|');
        const fnName = bar >= 0 ? spec.slice(0, bar) : spec;
        const mod = bar >= 0 ? spec.slice(bar + 1) : null;
        let args = [];
        if (el.dataset.args) {
            try { args = JSON.parse(el.dataset.args).map(a => (a && typeof a === 'object' && '__expr__' in a) ? exprVal(a.__expr__, el, event) : a); }
            catch (err) { console.warn('[CSP] bad data-args', err); return; }
        } else if (el.dataset.arg !== undefined) {
            args = [/^-?\d+(\.\d+)?$/.test(el.dataset.arg) ? Number(el.dataset.arg) : el.dataset.arg];
        }
        if (mod && mod.startsWith('then:')) {
            const first = SPECIALS[fnName] || resolveFn(fnName);
            if (typeof first === 'function') first(...args);
            const second = resolveFn(mod.slice(5));
            if (typeof second === 'function') second();
            return;
        }
        if (mod === 'thenClose') {
            const fn = SPECIALS[fnName] || resolveFn(fnName);
            if (typeof fn === 'function') fn(...args);
            if (typeof window.closeAllDropdowns === 'function') window.closeAllDropdowns();
            return;
        }
        if (mod && mod !== 'args') args = [exprVal(mod, el, event)];
        const fn = SPECIALS[fnName] || resolveFn(fnName);
        if (typeof fn !== 'function') { console.warn('[CSP] handler not found:', fnName); return; }
        fn(...args);
    }
    ['click', 'change', 'input', 'keyup'].forEach((evName) => {
        document.addEventListener(evName, (e) => {
            const el = e.target.closest && e.target.closest('[data-action^="call:"]');
            if (!el) return;
            if (el.dataset.cspEvent && el.dataset.cspEvent !== 'on' + evName) return;
            resolveCall(el.dataset.action.slice(5), el, e);
        });
    });
})();
