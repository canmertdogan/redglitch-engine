#!/usr/bin/env node
/**
 * Migrate authored 2D levels to the canonical LevelFormat schema.
 * Usage: node scripts/migrate-levels.js [--dry-run] [file-or-dir ...]
 * Defaults to public/dunyalar and projects/Default Project/dunyalar.
 * 3D payloads (unified/topdown/fps/platformer-3d) are left untouched.
 */
const fs = require('fs');
const path = require('path');
const LevelFormat = require('../public/shared/LevelFormat');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const explicit = args.filter(a => a !== '--dry-run');
const roots = explicit.length ? explicit.map(p => path.resolve(p)) : [
    path.join(ROOT, 'public', 'dunyalar'),
    path.join(ROOT, 'projects', 'Default Project', 'dunyalar'),
];
const THREE_D = new Set(['unified-3d', 'topdown-3d', 'fps-3d', 'platformer-3d']);
let changed = 0;
let skipped = 0;
let problemsFound = 0;

function collect(file, out) {
    const stat = fs.statSync(file);
    if (stat.isDirectory()) {
        if (path.basename(file) === 'definitions') return;
        for (const entry of fs.readdirSync(file)) collect(path.join(file, entry), out);
    } else if (file.endsWith('.json')) out.push(file);
}

for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const files = [];
    collect(root, files);
    for (const file of files.sort()) {
        let data;
        try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
        catch (err) { console.log(`SKIP invalid JSON ${file}: ${err.message}`); skipped++; continue; }
        if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
        const inferred = LevelFormat.inferEngineType(data);
        if (THREE_D.has(inferred)) { skipped++; continue; }
        const id = path.basename(file, '.json');
        const normalized = LevelFormat.normalizeLevel(data, id);
        normalized.id = id;
        const problems = LevelFormat.validateLevel(normalized);
        const before = JSON.stringify(data);
        const after = JSON.stringify(normalized);
        const rel = path.relative(ROOT, file);
        if (before === after) {
            console.log(`OK ${rel}`);
        } else {
            console.log(`${dryRun ? 'WOULD MIGRATE' : 'MIGRATE'} ${rel}`);
            if (!dryRun) fs.writeFileSync(file, JSON.stringify(normalized, null, 2) + '\n');
            changed++;
        }
        if (problems.length) {
            problemsFound += problems.length;
            console.log(`  WARNINGS ${rel}: ${problems.join('; ')}`);
        }
    }
}
console.log(`Done. migrated=${changed} skipped3d/invalid=${skipped} validationProblems=${problemsFound} dryRun=${dryRun}`);
