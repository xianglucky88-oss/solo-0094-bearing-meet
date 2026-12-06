import assert from 'node:assert/strict';
import {
    createHandoverField,
    createHandoverSeat,
    restoreHandoverArchive,
    serializeHandoverArchive,
    planHandoverSeat,
    executeHandoverPlan,
    applyHandoverAction,
    handoverScores,
    decideHandover,
} from './handover.js';
import { firstHandoverArchive, secondHandoverArchive } from './handover-scenarios.js';

function runSeat(archive) {
    const restored = restoreHandoverArchive(archive);
    const plans = restored.seats.map(seat => planHandoverSeat(restored.field, seat));
    const seats = restored.seats.map((seat, index) => executeHandoverPlan(restored.field, seat, plans[index]));
    return { field: restored.field, seats, plans, scores: handoverScores(seats) };
}

function assertWindowAndCapacityRules() {
    const field = createHandoverField({
        version: 1,
        seed: 12720,
        size: 5,
        limit: 38,
        rough: [[1, 0]],
        blocked: [],
        exchangeWindows: { A: [23, 23] },
    });
    const seat = createHandoverSeat(field, {
        id: 'RULE',
        station: [0, 0],
        point: [0, 0],
        tick: 22,
        certificates: ['A'],
        obtained: ['A'],
    });

    assert.throws(() => applyHandoverAction(field, seat, { kind: 'submit', ids: [] }), /空交/);
    assert.throws(() => applyHandoverAction(field, seat, { kind: 'submit', ids: ['B'] }), /只能交验/);
    assert.equal(seat.tick, 22, '非法交验不得推进时钟');
    assert.deepEqual(seat.certificates, ['A']);

    const early = applyHandoverAction(field, seat, { kind: 'submit', ids: ['A'] });
    assert.equal(early.tick, 23);
    assert.deepEqual(early.receipts, [{ id: 'A', seat: 'RULE', tick: 23 }]);
    assert.deepEqual(early.certificates, []);

    const lateField = createHandoverField({
        version: 1,
        seed: 12720,
        size: 5,
        limit: 38,
        rough: [[1, 0]],
        blocked: [],
        exchangeWindows: { A: [24, 24] },
    });
    const lateSeat = createHandoverSeat(lateField, {
        id: 'LATE',
        station: [0, 0],
        point: [0, 0],
        tick: 22,
        certificates: ['A'],
        obtained: ['A'],
    });
    const outside = applyHandoverAction(lateField, lateSeat, { kind: 'submit', ids: ['A'] });
    assert.equal(outside.tick, 23);
    assert.deepEqual(outside.certificates, ['A'], '窗口外的票必须仍由席位持有');
    assert.deepEqual(outside.receipts, []);
    assert.deepEqual(outside.events.at(-1).deferred, ['A']);
    const later = applyHandoverAction(lateField, outside, { kind: 'submit', ids: ['A'] });
    assert.equal(later.tick, 24);
    assert.deepEqual(later.receipts, [{ id: 'A', seat: 'LATE', tick: 24 }]);
    assert.deepEqual(later.certificates, []);

    assert.throws(() => createHandoverSeat(field, {
        id: 'OVERFLOW',
        station: [0, 0],
        point: [0, 0],
        tick: 0,
        certificates: ['A', 'B', 'C'],
        obtained: ['A', 'B', 'C'],
    }), /最多持有/);

    const full = createHandoverSeat(field, {
        id: 'FULL',
        station: [0, 0],
        point: [2, 0],
        tick: 26,
        certificates: ['A', 'B'],
        obtained: ['A', 'B'],
        known: { C: [0, 2] },
    });
    assert.equal(full.certificates.length, 2);
    const freeDuplicate = applyHandoverAction(field, full, { kind: 'confirm', id: 'B' });
    assert.equal(freeDuplicate.tick, 26, '已拿过同台时确认不耗时');
    assert.deepEqual(freeDuplicate.certificates, ['A', 'B']);

    const atLimit = createHandoverSeat(field, {
        id: 'AT_LIMIT',
        station: [0, 0],
        point: [2, 0],
        tick: 38,
        certificates: ['A', 'B'],
        obtained: ['A', 'B'],
    });
    const zeroAtLimit = applyHandoverAction(field, atLimit, { kind: 'confirm', id: 'B' });
    assert.equal(zeroAtLimit.tick, 38, '零耗时重复确认不应被时限拒绝');
}

export function runHandoverAcceptance() {
    const lines = [];

    const firstArchiveValue = firstHandoverArchive(31);
    const first = runSeat(firstArchiveValue);
    const firstSeat = first.seats[0];
    const firstPlan = first.plans[0];
    assert.deepEqual(firstPlan.actions, [
        { kind: 'move', point: [0, 0] },
        { kind: 'submit', ids: ['A'] },
        { kind: 'move', point: [1, 0] },
        { kind: 'move', point: [2, 0] },
        { kind: 'confirm', id: 'B' },
        { kind: 'move', point: [1, 0] },
        { kind: 'move', point: [0, 0] },
        { kind: 'submit', ids: ['B'] },
        { kind: 'move', point: [0, 1] },
        { kind: 'move', point: [0, 2] },
        { kind: 'confirm', id: 'C' },
        { kind: 'move', point: [0, 1] },
        { kind: 'move', point: [0, 0] },
        { kind: 'submit', ids: ['C'] },
    ], '种子 12720 的接手序列必须先走站并按 A/B/C 窗口交验');
    assert.deepEqual(firstSeat.events.map(event => event.tick), [
        22, 23, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37,
    ], '真实地形耗时和动作完成刻不符');
    assert.deepEqual(firstSeat.receipts, [
        { id: 'A', seat: 'UL', tick: 23 },
        { id: 'B', seat: 'UL', tick: 31 },
        { id: 'C', seat: 'UL', tick: 37 },
    ]);
    assert.deepEqual(firstPlan.rank, { count: 3, times: [23, 31, 37], ids: ['A', 'B', 'C'] });

    const inTransit = restoreHandoverArchive(firstArchiveValue);
    const takeover = decideHandover(inTransit.field, inTransit.seats[0]);
    assert.equal(takeover.mode, 'handover');
    assert.deepEqual(takeover.action, { kind: 'move', point: [0, 0] }, '电脑接手的第一个真实动作必须是返左上站');
    const savedInTransit = serializeHandoverArchive(inTransit);
    const reloadedInTransit = restoreHandoverArchive(JSON.parse(JSON.stringify(savedInTransit)));
    assert.equal(reloadedInTransit.seats[0].tick, 21);
    assert.deepEqual(reloadedInTransit.seats[0].point, [1, 0]);
    assert.deepEqual(reloadedInTransit.seats[0].certificates, ['A']);
    assert.deepEqual(reloadedInTransit.seats[0].known, { B: [2, 0], C: [0, 2] });
    const savedCompleted = serializeHandoverArchive(first);
    const reloadedCompleted = restoreHandoverArchive(JSON.parse(JSON.stringify(savedCompleted)));
    assert.deepEqual(reloadedCompleted.seats[0].receipts, firstSeat.receipts);
    assert.equal(reloadedCompleted.seats[0].tick, 37);
    lines.push('场景1 种子12720：第22刻返站，23/31/37刻实收 A/B/C；慢行格真实耗2刻。');

    const earlyB = runSeat(firstHandoverArchive(30));
    const earlyBSeat = earlyB.seats[0];
    const earlyBPlan = earlyB.plans[0];
    assert.deepEqual(earlyBPlan.rank, { count: 2, times: [23, 37], ids: ['A', 'C'] },
        'B 窗口提前到30刻后，应在最多实收张数相同的方案中优先较早完成序列 A、C');
    assert.deepEqual(earlyBSeat.receipts.map(r => [r.id, r.tick]), [['A', 23], ['C', 37]]);
    assert.equal(earlyBSeat.receipts.some(r => r.id === 'B'), false, '错过/不可兑现的 B 不得计实收');
    assert.deepEqual(earlyBSeat.certificates, []);
    lines.push('变体 B=30：按最早完成序列选择 A@23、C@37；B@30 与先交 A 冲突，只计实收 A、C。');

    const secondArchiveValue = secondHandoverArchive();
    const restoredSecond = restoreHandoverArchive(secondArchiveValue);
    assert.deepEqual(restoredSecond.seats.map(s => s.receipts.length), [0, 0]);
    assert.equal(restoredSecond.seats[0].tick, 10);
    assert.equal(restoredSecond.seats[1].tick, 10);

    const second = runSeat(secondArchiveValue);
    assert.deepEqual(second.seats[0].receipts, [{ id: 'A', seat: 'UL', tick: 16 }]);
    assert.deepEqual(second.seats[1].receipts, [{ id: 'A', seat: 'LR', tick: 11 }]);
    assert.deepEqual(second.plans[1].actions, [{ kind: 'submit', ids: ['A'] }]);
    assert.deepEqual(second.plans[0].actions.map(a => a.kind), [
        'move', 'move', 'move', 'move', 'move', 'submit',
    ]);
    assert.deepEqual(second.scores, [
        { seatId: 'UL', name: '左上席', accepted: 1, early: 0, points: 3,
            receipts: [{ id: 'A', seat: 'UL', tick: 16 }] },
        { seatId: 'LR', name: '右下席', accepted: 1, early: 1, points: 5,
            receipts: [{ id: 'A', seat: 'LR', tick: 11 }] },
    ]);
    lines.push('场景2 种子1859：第10刻账空；右下席11刻首交得5分，左上席16刻交验得3分。');

    assertWindowAndCapacityRules();
    lines.push('规则断言：空交/报未持证不耗时、每席容量2、重复确认零耗时、窗口外凭证保留、存档可恢复。');

    return lines;
}
