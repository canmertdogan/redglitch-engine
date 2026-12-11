#!/usr/bin/env node
/**
 * Vendor drift check/sync for the classic files mirrored from public/lib
 * into projects/Default Project/lib (see scripts/vendor-sync.json).
 *
 *   node scripts/vendor-sync.js --check   (exit 1 on drift; CI gate)
 *   node scripts/vendor-sync.js --apply   (copy src -> dst, create dirs)
 *
 * The ESM-only trees (three/, cannon-es/, orama/, three-mesh-bvh/,
 * transformers/, vox-loader/) intentionally do NOT mirror: the Default
 * Project loads classic scripts only.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'vendor-sync.json'), 'utf8'));

function walk(dir, base, out) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, base, out);
        else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
    }
    return out;
}

function expand(pair) {
    const srcAbs = path.join(ROOT, pair.src);
    const dstAbs = path.join(ROOT, pair.dst);
    if (!pair.dir) return [{ src: pair.src, dst: pair.dst, srcAbs, dstAbs }];
    if (!fs.existsSync(srcAbs)) return [];
    return walk(srcAbs, srcAbs, []).map(rel => ({
        src: `${pair.src}/${rel}`,
        dst: `${pair.dst}/${rel}`,
        srcAbs: path.join(srcAbs, rel),
        dstAbs: path.join(dstAbs, rel),
    }));
}

function hashFile(file) {
    return require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function main() {
    const args = process.argv.slice(2);
    const apply = args.includes('--apply');
    const check = args.includes('--check');
    if (!apply && !check) {
        console.log('Usage: node scripts/vendor-sync.js --check | --apply');
        process.exit(2);
    }

    let drift = 0;
    let checked = 0;
    for (const pair of manifest.pairs) {
        for (const item of expand(pair)) {
            checked++;
            if (!fs.existsSync(item.srcAbs)) { console.log(`MISSING-SRC ${item.src}`); drift++; continue; }
            if (!fs.existsSync(item.dstAbs)) {
                console.log(`MISSING-DST ${item.dst} (src ${item.src})`);
                drift++;
                if (apply) { fs.mkdirSync(path.dirname(item.dstAbs), { recursive: true }); fs.copyFileSync(item.srcAbs, item.dstAbs); }
                continue;
            }
            if (hashFile(item.srcAbs) !== hashFile(item.dstAbs)) {
                console.log(`DIFF ${item.dst} <- ${item.src}`);
                drift++;
                if (apply) fs.copyFileSync(item.srcAbs, item.dstAbs);
            }
        }
    }

    console.log(`[vendor-sync] checked=${checked} drift=${drift} mode=${apply ? 'apply' : 'check'}`);
    if (check && drift > 0) process.exit(1);
}

main();
