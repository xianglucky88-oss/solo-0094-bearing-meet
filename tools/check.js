import assert from 'node:assert/strict';
import { product } from '../domain/product.js';
import { verify } from './usage-check.js';
import { runHandoverAcceptance } from '../domain/handover-acceptance.js';

if (process.argv[2] === 'handover') {
    for (const line of runHandoverAcceptance())
        console.log(line);
    console.log('handover | 全部返站交凭证验收断言通过');
    process.exit(0);
}

const id = process.argv[2];
const views = id ? product.views.filter(view => view.id === id) : product.views;
assert.ok(views.length, `Unknown workflow: ${id}`);
for (const view of views) {
    const report = verify(product, view);
    assert.ok(report.art?.svg || report.art?.rgba?.length, `${view.id} has no output`);
    console.log(`${view.id} | ${report.metrics.map(([label, value]) => `${label}=${value}`).join(' | ')}`);
}
assert.throws(() => product.load({ version: -1 }));
