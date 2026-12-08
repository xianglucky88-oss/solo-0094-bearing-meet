import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyMeet } from '../tools/meet-check.js';
import { product } from '../domain/product.js';

test('two-round exchange meet rules and workflow output', () => {
    const report = verifyMeet();
    assert.ok(report.metrics.length >= 3);
});

test('product exposes meet workflow and controls', () => {
    assert.ok(product.views.some(view => view.id === 'meet'));
    assert.equal(typeof product.createMeetSession, 'function');
    assert.equal(typeof product.meetControls, 'function');
    const session = product.createMeetSession(product.sampleMeet());
    const state = { view: 'meet', options: {}, meet: session };
    const controls = product.meetControls(state);
    assert.ok(controls.some(control => control.label === '自动推进本轮'));
    const result = product.views.find(view => view.id === 'meet').read(null, {}, state);
    assert.ok(result.art.svg.includes('<svg'));
    assert.ok(result.files[0].body.includes('two-round-exchange'));
});
