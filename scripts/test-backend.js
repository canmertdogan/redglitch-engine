#!/usr/bin/env node
/**
 * Run the Python backend tests (backend/tests) portably.
 *
 * The checked-in backend/venv may be stale (e.g. its interpreter symlink
 * points at a toolchain that no longer exists), so:
 *   1. If backend/venv's interpreter is executable, run it with the venv's
 *      own site-packages (globbed by version dir, not hardcoded).
 *   2. Else if a venv site-packages dir exists, run system `python3` with
 *      PYTHONPATH pointing at it (works when its version matches).
 *   3. Else run system `python3 -m pytest` against already-installed deps
 *      (the CI lightweight-deps path).
 * Exits with pytest's exit code.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const BACKEND = path.resolve(__dirname, '..', 'backend');
const venvBinPy = process.platform === 'win32'
    ? path.join(BACKEND, 'venv', 'Scripts', 'python.exe')
    : path.join(BACKEND, 'venv', 'bin', 'python3');

function venvSitePackages() {
    const libDir = path.join(BACKEND, 'venv', 'lib');
    if (!fs.existsSync(libDir)) return null;
    for (const entry of fs.readdirSync(libDir).sort()) {
        const sp = path.join(libDir, entry, 'site-packages');
        if (fs.existsSync(sp)) return sp;
    }
    return null;
}

function isExecutable(file) {
    try { fs.accessSync(file, fs.constants.X_OK); return true; }
    catch { return false; }
}

function run(label, cmd, args, extraEnv) {
    console.log(`[test-backend] ${label}: ${cmd} ${args.join(' ')}`);
    const result = spawnSync(cmd, args, {
        cwd: BACKEND,
        stdio: 'inherit',
        env: { ...process.env, ...extraEnv },
    });
    if (result.error) {
        console.error(`[test-backend] failed to launch ${cmd}: ${result.error.message}`);
        return 1;
    }
    return result.status === null ? 1 : result.status;
}

const sitePackages = venvSitePackages();
let code;
if (isExecutable(venvBinPy) && sitePackages) {
    code = run('venv interpreter', venvBinPy, ['-m', 'pytest', '-q'], { PYTHONPATH: sitePackages });
} else if (sitePackages) {
    code = run('system python3 + venv site-packages', 'python3', ['-m', 'pytest', '-q'], { PYTHONPATH: sitePackages });
} else {
    code = run('system python3 (installed deps)', 'python3', ['-m', 'pytest', '-q'], {});
}
process.exit(code);
