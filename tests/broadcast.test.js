import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyBroadcastScenarios } from '../tools/check-broadcast.js';

test('室内听波赛题面两局、动态静默与存档恢复', () => {
    const summary = verifyBroadcastScenarios();
    assert.deepEqual(summary.first, { A: 6, B: 3 });
    assert.deepEqual(summary.second, { A: 4, B: 6 });
    assert.equal(summary.readingTick, 4);
});
