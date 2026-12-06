import assert from 'node:assert/strict';
import { product } from '../domain/product.js';
import { verify } from './usage-check.js';
import { echoAcceptance } from './echo-check.js';
const id = process.argv[2];
if (id === 'echo') {
    const echo = echoAcceptance();
    console.log(`echo | 首案=${echo.first.best.nextAction.kind}@15; B=${echo.first.best.listen.tick}->${echo.first.best.listen.completionTick}@${echo.first.best.listen.point.join(',')}`);
    console.log(`echo | 声距四(0,2)=arrival ${echo.longPath.arrival}, silent ${echo.longPath.silentTick}; C=${echo.maskedC.review.find(r => r.phase === 'listen').status}; 开(0,1)首动=${echo.variant.best.nextAction.kind}@${echo.variant.best.nextAction.point.join(',')}`);
    process.exit(0);
}
const views = id ? product.views.filter(view => view.id === id) : product.views;
assert.ok(views.length, `Unknown workflow: ${id}`);
for (const view of views) {
    const report = verify(product, view);
    assert.ok(report.art?.svg || report.art?.rgba?.length, `${view.id} has no output`);
    console.log(`${view.id} | ${report.metrics.map(([label, value]) => `${label}=${value}`).join(' | ')}`);
}
assert.throws(() => product.load({ version: -1 }));

const echo = echoAcceptance();
console.log(`echo | 首案=${echo.first.best.nextAction.kind}@15; B=${echo.first.best.listen.tick}->${echo.first.best.listen.completionTick}@${echo.first.best.listen.point.join(',')}`);
console.log(`echo | 声距四(0,2)=arrival ${echo.longPath.arrival}, silent ${echo.longPath.silentTick}; C=${echo.maskedC.review.find(r => r.phase === 'listen').status}; 开(0,1)首动=${echo.variant.best.nextAction.kind}@${echo.variant.best.nextAction.point.join(',')}`);
