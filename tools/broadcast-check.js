import assert from 'node:assert/strict';
import { product } from '../domain/product.js';
import { createBroadcast, broadcastTurn, reviewProblem, publicBoard } from '../domain/broadcast.js';
import { lexSchedule, chooseCurrent } from '../domain/broadcast-schedule.js';

const LAYOUT = {
    version: 1,
    seed: 73,
    size: 9,
    limit: 30,
    rough: [[2, 3], [2, 4], [3, 4], [5, 3], [5, 4], [6, 4]],
    blocked: [[4, 3], [4, 4], [4, 5]],
};

function queueInput() {
    return {
        ...LAYOUT,
        broadcast: {
            delay: 2,
            seatTicks: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29],
            permits: {
                A: [7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29],
                B: [9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29],
                C: [11, 13, 15, 17, 19, 21, 23, 25, 27, 29],
            },
        },
        replay: [
            { kind: 'move', point: [0, 1] },
            { kind: 'move', point: [1, 1] },
            { kind: 'move', point: [1, 2] },
            { kind: 'confirm', id: 'A' },
            { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' },
        ],
    };
}

function checkScheduler() {
    const all = (id, t) => t >= 0;
    // 同刻多台竞争：台号最小者优先，空档排在最后。
    const plan = lexSchedule(['B', 'A', 'C'], [0, 1, 2], all);
    assert.equal(plan.get(0), 'A');
    assert.equal(plan.get(1), 'B');
    assert.equal(plan.get(2), 'C');

    // 台数最多优先于台号：A 只能在第 2 刻播，B 可在 1、2 刻；最大排期为 B@1、A@2，
    // 因此第 1 刻兑现的是 B（A 台号虽小但本刻不可播）。
    const feasible = (id, t) => (id === 'A' ? t === 2 : id === 'B' ? t === 1 || t === 2 : false);
    const plan2 = lexSchedule(['A', 'B'], [0, 1, 2], feasible);
    assert.equal(plan2.get(1), 'B');
    assert.equal(plan2.get(2), 'A');

    // 只有 A 且最早可播刻为 3：0–2 刻为空档，第 3 刻播 A（空档不抢占）。
    const plan3 = lexSchedule(['A'], [0, 1, 2, 3, 4], (id, t) => id === 'A' && t >= 3);
    assert.equal(plan3.get(0), null);
    assert.equal(plan3.get(1), null);
    assert.equal(plan3.get(2), null);
    assert.equal(plan3.get(3), 'A');

    // chooseCurrent 只兑现当前刻，并遵守延时、席可用刻与台许可刻。
    const field = { limit: 10 };
    const config = { delay: 1, seatSet: new Set([2, 3, 4]), permits: { A: new Set([3]) } };
    assert.equal(chooseCurrent(config, field, [{ id: 'A', firstTick: 1 }], 2), null); // 许可刻只有 3
    assert.equal(chooseCurrent(config, field, [{ id: 'A', firstTick: 1 }], 3), 'A'); // 1+1=2 已满足且许可
    assert.equal(chooseCurrent(config, field, [{ id: 'A', firstTick: 5 }], 6), null); // 6+? first+delay=6 但 A 许可仅 3
    assert.equal(chooseCurrent(config, field, [{ id: 'A', firstTick: 0 }], 10), null); // 末刻不播
}

function checkSampleReviewDemo() {
    const source = product.broadcastSample();
    assert.equal(source.seed, 52);
    const s = product.load(source);
    assert.equal(s.mode, 'broadcast');
    assert.equal(s.clock, 15);
    assert.equal(s.player.point.join(','), '7,8');
    assert.equal(s.announcements.length, 1);
    const ann = s.announcements[0];
    assert.deepEqual({ id: ann.id, point: ann.point, tick: ann.tick, firstTick: ann.firstTick, first: ann.first },
        { id: 'B', point: [7, 8], tick: 15, firstTick: 5, first: ['bot'] });
    assert.equal(s.bot.finds[0].id, 'B');
    assert.equal(s.bot.finds[0].tick, 5);
    assert.equal(reviewProblem(s, 'player', 'B', 15), null);
    assert.match(reviewProblem(s, 'player', 'A', 15), /尚未公告/);
    assert.match(reviewProblem(s, 'bot', 'B', 15), /首证者/);

    // 玩家在公告刻当刻受理复核，第 16 刻（公告后第一刻）完成，+2 公开。
    const s2 = broadcastTurn(s, { kind: 'review', id: 'B' });
    assert.equal(s2.clock, 16);
    assert.equal(s2.reviews.length, 1);
    assert.deepEqual(s2.reviews[0], { seat: 'player', id: 'B', point: [7, 8], tick: 16 });
    assert.equal(s2.player.events.at(-1).kind, 'review');
    const board = publicBoard(s2);
    assert.deepEqual(board.player, { confirms: 0, first: 0, reviews: 1, points: 2 });
    assert.deepEqual(board.bot, { confirms: 1, first: 1, reviews: 0, points: 5, hiddenConfirms: 0 });

    // 每席每台只得一次复核分：再次复核资格不符，且输入状态不被推进。
    assert.match(reviewProblem(s2, 'player', 'B', 16), /只能复核一次/);
    const beforeClock = s2.clock, beforeEvents = s2.player.events.length, beforeLog = s2.log.length;
    assert.throws(() => broadcastTurn(s2, { kind: 'review', id: 'B' }), /只能复核一次/);
    assert.equal(s2.clock, beforeClock);
    assert.equal(s2.player.events.length, beforeEvents);
    assert.equal(s2.log.length, beforeLog);

    // 不在台格不能复核且不走时。
    const away = structuredClone(s);
    away.player.point = [0, 0];
    assert.throws(() => broadcastTurn(away, { kind: 'review', id: 'B' }), /台格/);

    // 窗口边界：公告刻 15，受理刻 16 完成于 17（公告后第二刻）仍可复核；受理刻 17 完成于 18 则过期。
    const secondSlot = structuredClone(s);
    secondSlot.clock = 16;
    secondSlot.player.tick = 16;
    assert.equal(reviewProblem(secondSlot, 'player', 'B', 16), null);
    const late = structuredClone(s);
    late.clock = 17;
    late.player.tick = 17;
    assert.match(reviewProblem(late, 'player', 'B', 17), /第一或第二刻/);
}

function checkQueueTimelineAndCompetition() {
    const s = product.load(queueInput());
    assert.equal(s.clock, 7);
    assert.equal(s.announcements.length, 1);
    assert.deepEqual(s.announcements[0], { id: 'A', point: [1, 2], tick: 7, firstTick: 4, first: ['player'] });
    assert.equal(publicBoard(s).player.points, 5); // 确认 3 + 首证 2

    // 慢行（进入 [2,3] 慢行格多耗一刻）跨越的中间刻仍逐刻结算广播痕迹。
    let t = broadcastTurn(s, { kind: 'move', point: [1, 3] });
    assert.equal(t.clock, 8);
    t = broadcastTurn(t, { kind: 'move', point: [2, 3] });
    assert.equal(t.clock, 10);
    assert.equal(t.player.tick, 10);
    assert.ok(t.trace.some(row => row.tick === 9), '慢行跨越的第 9 刻必须处理广播相位');
    assert.equal(t.player.events.at(-1).tick, 10);

    // 引擎级竞争：第 5 刻 A、B 均已确认且都可在本刻播，逐刻台号取 A。
    const input = { ...LAYOUT, broadcast: { delay: 0, seatTicks: Array.from({ length: 30 }, (_, i) => i), permits: { A: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], B: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], C: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] } } };
    const state = createBroadcast(input);
    state.clock = 4;
    state.player.tick = 4;
    state.player.finds = [
        { id: 'A', point: [1, 2], tick: 3 },
        { id: 'B', point: [1, 8], tick: 4 },
    ];
    const out = broadcastTurn(state, { kind: 'wait' });
    assert.equal(out.announcements.length, 1);
    assert.equal(out.announcements[0].id, 'A');
    assert.equal(out.announcements[0].tick, 5);
    assert.deepEqual(out.announcements[0].first, ['player']);

    // 台数最多优先：A 仅许可第 6 刻，B 许可第 5、6 刻；第 5 刻先兑现 B，第 6 刻再兑现 A。
    const scarce = createBroadcast({ ...LAYOUT, broadcast: { delay: 0, seatTicks: Array.from({ length: 30 }, (_, i) => i), permits: { A: [6], B: [5, 6], C: [] } } });
    scarce.clock = 4;
    scarce.player.tick = 4;
    scarce.player.finds = [
        { id: 'A', point: [1, 2], tick: 3 },
        { id: 'B', point: [1, 8], tick: 4 },
    ];
    const at5 = broadcastTurn(scarce, { kind: 'wait' });
    assert.equal(at5.announcements[0].id, 'B');
    assert.equal(at5.announcements[0].tick, 5);
    const at6 = broadcastTurn(at5, { kind: 'wait' });
    assert.equal(at6.announcements.length, 2);
    assert.equal(at6.announcements[1].id, 'A');
    assert.equal(at6.announcements[1].tick, 6);
}

function checkFinaleAndMasking() {
    // 无任何许可刻：全场不公告；第 30 刻终场只揭晓未公开确认及其三分，不发首证。
    const input = { ...LAYOUT, limit: 30, broadcast: { delay: 0, seatTicks: Array.from({ length: 30 }, (_, i) => i), permits: { A: [], B: [], C: [] } } };
    const s = createBroadcast(input);
    s.clock = 29;
    s.player.tick = 29;
    s.bot.finds = [{ id: 'A', point: [0, 2], tick: 10 }]; // 种子 73 的 A 实际在 [1,2]，此处仅验证揭晓机制
    const end = broadcastTurn(s, { kind: 'wait' });
    assert.equal(end.clock, 30);
    assert.equal(end.ended, true);
    assert.equal(end.announcements.length, 0);
    assert.ok(end.finale);
    assert.deepEqual(end.finale.revealed.map(r => r.id), ['A']);
    const board = publicBoard(end);
    assert.equal(board.bot.confirms, 1);
    assert.equal(board.bot.points, 3); // 只有确认三分，没有首证 +2
    assert.throws(() => broadcastTurn(end, { kind: 'wait' }), /比赛已结束/);
    assert.match(reviewProblem(end, 'player', 'A', 30), /尚未公告/);
}

function checkConfigValidationAndRoundTrip() {
    assert.equal(product.load(product.sample()).mode, undefined, '普通素材必须沿用原赛制');
    assert.throws(() => product.load({ ...LAYOUT, broadcast: { delay: -1, seatTicks: [1], permits: { A: [], B: [], C: [] } } }), /延时/);
    assert.throws(() => product.load({ ...LAYOUT, broadcast: { delay: 1, permits: { A: [], B: [], C: [] } } }), /广播席可用刻/);
    assert.throws(() => product.load({ ...LAYOUT, broadcast: { delay: 1, seatTicks: [31], permits: { A: [], B: [], C: [] } } }), /广播席可用刻/);
    assert.throws(() => product.load({ version: -1 }), /version/);

    const s = product.load(product.broadcastSample());
    const reviewed = broadcastTurn(s, { kind: 'review', id: 'B' });
    const view = product.views.find(v => v.id === 'broadcast');
    const report = view.read(reviewed, {});
    assert.ok(report.art?.svg?.includes('<svg'));
    assert.equal(report.columns[0], '台号');
    assert.equal(report.tables.length, 2);
    assert.ok(report.files.length === 1);
    const reparsed = product.load(JSON.parse(report.files[0].body));
    assert.equal(reparsed.mode, 'broadcast');
    assert.equal(reparsed.clock, 16);
    assert.equal(reparsed.announcements.length, 1);
    assert.equal(reparsed.reviews.length, 1);

    const reviewView = product.views.find(v => v.id === 'review');
    const framesReport = reviewView.read(s, {});
    assert.equal(framesReport.rows.length, 15);
    assert.equal(framesReport.columns[0], '结束刻');
    const ranking = product.views.find(v => v.id === 'ranking').read(reviewed, {});
    assert.ok(ranking.columns.includes('复核加分'));
}

export function verifyBroadcast(productRef = product) {
    checkScheduler();
    checkSampleReviewDemo();
    checkQueueTimelineAndCompetition();
    checkFinaleAndMasking();
    checkConfigValidationAndRoundTrip();
    const view = productRef.views.find(v => v.id === 'broadcast');
    assert.ok(view, '必须注册赛场广播视图');
    console.log('broadcast | 调度/复核/公告/终场/回导 全部断言通过');
}
