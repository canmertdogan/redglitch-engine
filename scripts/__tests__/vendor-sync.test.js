const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');

test('vendor-sync manifest lists the classic mirrored files', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/vendor-sync.json'), 'utf8'));
    const srcs = manifest.pairs.map(p => p.src);
    for (const expected of ['public/lib/three.min.js', 'public/lib/gif.js', 'public/lib/omggif.js', 'public/lib/blockly.min.js']) {
        assert.ok(srcs.includes(expected), `manifest missing ${expected}`);
    }
    for (const p of manifest.pairs) {
        assert.ok(fs.existsSync(path.join(ROOT, p.src)), `missing source ${p.src}`);
    }
});

test('vendor-sync --check passes (no drift)', () => {
    const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts/vendor-sync.js'), '--check'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(res.status, 0, `vendor drift detected:\n${res.stdout}\n${res.stderr}`);
    assert.match(res.stdout, /drift=0/);
});
