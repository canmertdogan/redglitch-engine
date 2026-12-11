const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');

test('test:backend is wired to the portable runner (no hardcoded venv version)', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts['test:backend'], 'node scripts/test-backend.js');

    const runner = fs.readFileSync(path.join(ROOT, 'scripts', 'test-backend.js'), 'utf8');
    // Must discover the venv site-packages dir instead of pinning python3.9,
    // and must fall back to a system python3 so CI (fresh deps, no venv)
    // and machines with a stale venv both work.
    assert.ok(!runner.includes('python3.9'), 'runner must not hardcode a Python version');
    assert.ok(runner.includes('site-packages'), 'runner must resolve venv site-packages');
    assert.ok(runner.includes("'python3'"), 'runner must fall back to system python3');
    assert.ok(runner.includes("'-m', 'pytest'"), 'runner must invoke pytest');
});
