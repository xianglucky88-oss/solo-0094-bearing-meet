import assert from 'node:assert/strict';
import { meetProduct, drillProduct } from '../domain/index.js';
import { verify } from './usage-check.js';
import { verifyDrill } from './verify-drill.js';

const id = process.argv[2];
const isDrill = id?.startsWith('drill');
const active = isDrill ? drillProduct : meetProduct;
const views = id ? active.views.filter(view => view.id === id) : active.views;
assert.ok(views.length, `Unknown workflow: ${id}`);

for (const view of views) {
    const report = isDrill ? verifyDrill(view) : verify(meetProduct, view);
    assert.ok(report.art?.svg || report.art?.rgba?.length || report.columns?.length || report.files?.length, `${view.id} has no output`);
    console.log(`${view.id} | ${(report.metrics ?? []).map(([label, value]) => `${label}=${value}`).join(' | ')}`);
}

// 原定向赛输入守卫仍生效。
assert.throws(() => meetProduct.load({ version: -1 }));
// 演练输入同样拒绝版本不匹配。
assert.throws(() => drillProduct.load({ version: -1, mode: 'drill' }));

// 不带参数时，原定向赛与双席演练两套工作流都要完整跑通。
if (!id) {
    for (const drillView of drillProduct.views) {
        const report = verifyDrill(drillView);
        assert.ok(report.art?.svg || report.columns?.length || report.files?.length, `${drillView.id} has no output`);
        console.log(`${drillView.id} | ${(report.metrics ?? []).map(([label, value]) => `${label}=${value}`).join(' | ')}`);
    }
}
