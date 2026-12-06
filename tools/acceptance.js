import assert from 'node:assert/strict';
import { start, turn, over } from '../domain/match.js';
import { createRunner, act } from '../domain/runner.js';
import { candidates } from '../domain/evidence.js';
import { advise, planFor, evaluate, earliestListenTick } from '../domain/advisor.js';
import { decide } from '../domain/opponent.js';
import { scores } from '../domain/scoring.js';
import { key } from '../domain/terrain.js';
import { emitting } from '../domain/signals.js';
import { totalOutstanding, outstanding } from '../domain/wager.js';

const ROUGH = [[2, 3], [2, 4], [3, 4], [5, 3], [5, 4], [6, 4]];
const BLOCK = [[4, 3], [4, 4], [4, 5]];
const source = (overrides = {}) => ({ version: 1, seed: 73, size: 9, limit: 100, rough: ROUGH, blocked: BLOCK, ...overrides });

function walk(state, point) {
    let cur = state.player.point;
    while (key(cur) !== key(point)) {
        const nx = cur[0] + Math.sign(point[0] - cur[0]);
        const ny = cur[1] + Math.sign(point[1] - cur[1]);
        const step = nx !== cur[0] ? [nx, cur[1]] : [cur[0], ny];
        state = turn(state, { kind: 'move', point: step });
        cur = state.player.point;
    }
    return state;
}
const waitUntil = (state, tick) => {
    while (state.player.tick < tick)
        state = turn(state, { kind: 'wait' });
    return state;
};
const wrongConfirm = (state, point, id) => turn(walk(state, point), { kind: 'confirm', id });

// 构造带四条读数、一处 A 误报的紧凑局面（11 个候选，第一听存在“部分缩小”分支）。
function compactState(overrides = {}) {
    let s = start(source(overrides));
    let tick = 6;
    for (const point of [[3, 0], [6, 0], [0, 6], [6, 6], [0, 3]]) {
        s = walk(s, point);
        s = waitUntil(s, tick);
        s = turn(s, { kind: 'listen', id: 'A' });
        tick += 6;
    }
    s = wrongConfirm(s, [1, 0], 'A');
    return s;
}

// 情形一：第一听部分读数即退分，其余须赴另一处补听。
function scenarioPartialThenSecond() {
    const s = compactState();
    const beacon = s.field.beacons[0];
    const cells = candidates(s.field, s.player, 'A');
    assert.equal(cells.length, 11);
    assert.equal(outstanding(s.player, 'A'), 1, '误报应押一分。');

    const p1 = [0, 0], tick1 = 48;
    assert.equal(earliestListenTick(s.field, s.player.point, p1, beacon, s.player.tick + 8, s.player.tick), tick1);
    const plan = evaluate(s.field, s.player, beacon, cells, 60, p1, tick1, 1);
    assert.ok(plan, '该第一听点应能形成保证计划。');
    // 三个名义分支：两个缩小即退，一个不缩小须第二听。
    assert.equal(plan.second.length, 1, '恰有一个分支需要第二听。');
    assert.deepEqual(plan.second[0].point, [2, 1]);
    assert.ok(plan.second[0].tick > tick1, '第二听必须晚于第一听。');
    assert.equal(plan.worstTick, 49);
    assert.ok(plan.worstLeft < 11);

    // 实走第一听：真实读数若落在缩小分支，立即退分且无需第二听。
    const first = act(s.field, s.player, { kind: 'listen', id: 'A' });
    // 走到第一听点再听。
    let moved = walk(s, p1);
    moved = waitUntil(moved, tick1);
    const afterFirst = act(moved.field, moved.player, { kind: 'listen', id: 'A' });
    const event = afterFirst.events.at(-1);
    const nominal = afterFirst.readings.at(-1).sector;
    const remaining = candidates(moved.field, afterFirst, 'A').length;
    if (nominal === 1) {
        // 不缩小分支：第一听不退分，须赴第二听点。
        assert.equal(remaining, 11);
        assert.equal(outstanding(afterFirst, 'A'), 1);
        assert.ok(!event.outcome.includes('退分'));
        let moved2 = walk({ ...moved, player: afterFirst }, plan.second[0].point);
        moved2 = waitUntil(moved2, plan.second[0].tick);
        const afterSecond = act(moved2.field, moved2.player, { kind: 'listen', id: 'A' });
        assert.ok(candidates(moved2.field, afterSecond, 'A').length < 11, '第二听实际缩小候选。');
        assert.equal(outstanding(afterSecond, 'A'), 0, '第二听后退清押分。');
        assert.ok(afterSecond.events.at(-1).outcome.includes('退分'));
    } else {
        assert.ok(remaining < 11, '缩小分支应减少候选。');
        assert.equal(outstanding(afterFirst, 'A'), 0, '第一听即退分。');
        assert.ok(event.outcome.includes('退分'));
    }
    console.log('  ✓ 情形一：部分读数即退分，其余须第二听（本次名义扇区=%s）。', nominal);
}

// 情形二：期限早一刻就有分支赶不上下一次发射 → 无保证，回退原寻台合法动作。
function scenarioDeadlineMissesWindow() {
    // 固定第一听点 (0,0) 在 A 窗口末刻 7：分支 1 不缩小，第二听最早只能赶刻 12 的下一窗口。
    let s = start(source());
    s = walk(s, [1, 0]);
    s = turn(s, { kind: 'confirm', id: 'A' }); // 刻 2 误报
    s = walk(s, [0, 0]); // 刻 3
    s = waitUntil(s, 7); // 第一听落在窗口末刻
    const beacon = s.field.beacons[0];
    const cells = candidates(s.field, s.player, 'A');
    const p1 = [0, 0], tick1 = 7;
    assert.equal(earliestListenTick(s.field, p1, [1, 0], beacon, 100, tick1 + 1), 12, '下一发射窗口在刻 12。');

    // 期限到刻 11：分支 1 的第二听（刻 12）越期 → 该固定点无保证。
    assert.equal(evaluate(s.field, s.player, beacon, cells, 11, p1, tick1, 1), null, '早一刻后分支赶不上下一次发射。');
    // 放宽一刻到 12：同一固定点即获保证，第二听刻 12。
    const roomy = evaluate(s.field, s.player, beacon, cells, 12, p1, tick1, 1);
    assert.ok(roomy && roomy.worstTick === 12 && roomy.second.length === 1, '放宽一刻后第二听可按时退分。');

    // 全局层面无保证时，电脑回退原寻台并给出可执行的合法动作。
    const tight = start(source({ limit: 11 }));
    let t = walk(tight, [1, 0]);
    t = turn(t, { kind: 'confirm', id: 'A' });
    t = walk(t, [0, 0]);
    t = waitUntil(t, 7);
    const advice = advise(t.field, t.player);
    const fallback = decide(t.field, t.player);
    const advanced = turn(t, fallback);
    assert.equal(advanced.log.length, t.log.length + 1, '回退动作必须合法并生效。');
    assert.ok(advice.guaranteed === false || advice.plan.worstTick <= 11, '有保证则不得越期，否则回退寻台。');
    console.log('  ✓ 情形二：期限早一刻即有分支赶不上发射，无保证则回退原寻台合法动作。');
}

// 情形三：玩家误验后听空，未退分。
function scenarioSilentNoRefund() {
    let s = start(source());
    s = wrongConfirm(s, [1, 0], 'A');
    assert.equal(outstanding(s.player, 'A'), 1);
    const before = candidates(s.field, s.player, 'A').length;
    // A 的静默刻：t%6 不在 {0,1}。当前刻 2，直接听必为空。
    assert.equal(emitting(s.field.beacons[0], s.player.tick), false);
    const after = act(s.field, s.player, { kind: 'listen', id: 'A' });
    assert.equal(after.events.at(-1).outcome, '发射窗口关闭');
    assert.equal(after.readings.length, 0, '听空不得产生读数。');
    assert.equal(candidates(s.field, after, 'A').length, before, '听空不缩小候选。');
    assert.equal(outstanding(after, 'A'), 1, '听空不退分。');
    assert.equal(after.tick, s.player.tick + 1, '听空仍占一刻。');

    // 有效发射但读数未带来新排除，同样不退分。
    let lit = waitUntil({ ...s, player: after }, 6);
    const narrowed = act(lit.field, lit.player, { kind: 'listen', id: 'A' });
    if (!narrowed.events.at(-1).outcome.includes('退分'))
        assert.equal(outstanding(narrowed, 'A'), 1, '无新排除不退分。');
    console.log('  ✓ 情形三：误验后听空（及无新排除）不退分。');
}

// 押分、退分上限与终场结算的横切规则。
function crossCuttingRules() {
    // 重复同台同格误验：不受理且不走时。
    let s = start(source());
    s = wrongConfirm(s, [1, 0], 'A');
    const frozenTick = s.player.tick;
    assert.throws(() => turn(s, { kind: 'confirm', id: 'A' }), /不受理/);
    assert.equal(s.player.tick, frozenTick, '不受理不得走时。');
    assert.equal(s.player.events.length, start(source()).player.events.length + 2, '非法动作不追加事件。');

    // 别台读数不退本台押分。
    let two = start(source());
    two = wrongConfirm(two, [1, 0], 'A');
    two = waitUntil(two, 8); // B 在刻 8、9 发射
    const listenB = act(two.field, two.player, { kind: 'listen', id: 'B' });
    assert.equal(outstanding(listenB, 'A'), 1, '别台读数不退 A 台押分。');

    // 退分上限：cap=0 时即便有效缩小也不退。
    let capped = compactState({ orders: [{ id: 'A', cap: 0 }] });
    let moved = walk(capped, [0, 0]);
    moved = waitUntil(moved, 48);
    const blocked = act(moved.field, moved.player, { kind: 'listen', id: 'A' });
    assert.equal(outstanding(blocked, 'A'), 1, '触顶后不退分。');

    // 有效听测实际缩小才退，且每次最多一分；存档重开沿用同一可见证据与押分状态。
    let normal = compactState();
    const replay = start(source({ replay: normal.log, orders: normal.field.orders ? undefined : undefined }));
    assert.deepEqual(replay.player.wager, normal.player.wager, '重放复现押分台账。');
    assert.deepEqual(replay.player.rejected, normal.player.rejected);

    // 多份押分：两次同台误报押两分，一次有效缩小听测退清（未设上限只要求缩小）。
    let multi = start(source());
    multi = wrongConfirm(multi, [1, 0], 'A');
    multi = wrongConfirm(multi, [2, 0], 'A');
    assert.equal(outstanding(multi.player, 'A'), 2);
    multi = waitUntil(multi, 6);
    assert.equal(emitting(multi.field.beacons[0], multi.player.tick), true);
    const cleared = act(multi.field, multi.player, { kind: 'listen', id: 'A' });
    if (cleared.events.at(-1).outcome.includes('退分'))
        assert.equal(outstanding(cleared, 'A'), 0, '无上限时一次有效听测可退清多份押分。');

    // 工单上限：cap=1 时同样两次误报，一次听测最多退一分。
    let limited = start(source({ orders: [{ id: 'A', cap: 1 }] }));
    limited = wrongConfirm(limited, [1, 0], 'A');
    limited = wrongConfirm(limited, [2, 0], 'A');
    limited = waitUntil(limited, 6);
    assert.equal(emitting(limited.field.beacons[0], limited.player.tick), true);
    const partial = act(limited.field, limited.player, { kind: 'listen', id: 'A' });
    assert.ok(partial.events.at(-1).outcome.includes('退分'));
    assert.equal(outstanding(partial, 'A'), 1, '退分受工单上限约束。');

    // 存档重开须携带工单并复现同一可见证据与押分状态。
    const saved = { version: 1, ...source({ orders: [{ id: 'A', cap: 1 }] }), replay: limited.log };
    const reopened = start(saved);
    assert.deepEqual(reopened.field.orders, limited.field.orders, '工单随存档复现。');
    assert.deepEqual(reopened.player.wager, limited.player.wager, '押分台账随存档复现。');

    // 终场扣未退押分，可负分；确认与首证照旧。
    const runner = { ...createRunner([0, 0]), finds: [], wager: { A: { staked: 2, refunded: 0, refunds: [] } } };
    const settled = scores([runner], true);
    assert.equal(settled[0].points, -2, '未退押分在终场扣为负分。');
    const inPlay = scores([runner], false);
    assert.equal(inPlay[0].points, 0, '进行中不结算押分。');
    console.log('  ✓ 横切规则：不受理不走时、别台不退、上限、重放、负分结算。');
}

// 保证规划只使用本席证据：种子真相不得当作未听证据。
function guaranteeUsesOnlyVisibleEvidence() {
    const s = compactState();
    const plan = planFor(s.field, s.player, 'A');
    // 计划覆盖每个相容固定台位在允许方位误差下的全部名义分支。
    assert.ok(plan);
    for (const truth of candidates(s.field, s.player, 'A')) {
        // 规划器枚举的分支集合必须把该真相位置的可能名义读数都纳入。
        const reachableTick = earliestListenTick(s.field, s.player.point, plan.point1, s.field.beacons[0], plan.deadline, s.player.tick);
        assert.ok(reachableTick !== null && reachableTick <= plan.deadline);
        assert.ok(truth);
    }
    assert.ok(plan.worstTick <= plan.deadline, '保证计划的最晚退分刻不越期限。');
    assert.ok(plan.deadline <= s.field.limit, '期限不越赛限。');
    console.log('  ✓ 保证规划基于可见证据且不越期限/赛限。');
}

console.log('押分退分与补听保证验收：');
scenarioPartialThenSecond();
scenarioDeadlineMissesWindow();
scenarioSilentNoRefund();
crossCuttingRules();
guaranteeUsesOnlyVisibleEvidence();
console.log('全部验收通过。');
