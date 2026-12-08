import assert from 'node:assert/strict';
import { sampleMeet } from '../domain/sample.js';
import {
    planTwoRoundMeet,
    rotatePoint,
    runMeet,
    scoreMeetRound,
    selectOptimalStartPair,
    shortestMoveCost,
} from '../domain/meet.js';
import { key } from '../domain/terrain.js';
import { scores } from '../domain/scoring.js';
import { createMeetSession, applyMeetAction } from '../domain/meet-session.js';

function checkSetup(source) {
    const plan = planTwoRoundMeet(source);
    const again = planTwoRoundMeet(source);
    assert.deepEqual(plan.beacons, again.beacons, '种子布场必须可复现。');
    assert.deepEqual(plan.beacons.map(beacon => beacon.offset), [0, 2, 4], '发射相位沿用 A/B/C 旧班次。');

    const zoneCells = new Set(plan.zones.flat().map(point => point.join(',')));
    for (const beacon of plan.beacons) {
        assert.ok(!zoneCells.has(beacon.point.join(',')), '台位不得落在任一起跑区开格。');
        assert.ok(!source.blocked.some(point => point.join() === beacon.point.join()), '台位不得在封闭格。');
        assert.ok(!source.rough.some(point => point.join() === beacon.point.join()), '台位沿用普通赛避开慢行格的约束。');
    }

    const bruteSelected = plan.selection.pairs.reduce((best, pair) => pair.worstGap < best.worstGap ? pair : best, plan.selection.pairs[0]);
    assert.equal(plan.selection.selected, bruteSelected, '起点必须取枚举目标最优且按清单顺序平手。');
    assert.ok(plan.selection.tied.every(pair => pair.worstGap === plan.selection.selected.worstGap));

    const size = plan.size;
    const selected = plan.selection.selected;
    assert.deepEqual(
        plan.rounds[1].field.beacons.map(beacon => beacon.point),
        plan.beacons.map(beacon => rotatePoint(beacon.point, size)),
        '第二轮台位必须随全场半转。',
    );
    assert.deepEqual(plan.rounds[1].seats[0].start, rotatePoint(selected.secondPoint, size), '第二轮玩家交换到二区实体起点后半转。');
    assert.deepEqual(plan.rounds[1].seats[1].start, rotatePoint(selected.firstPoint, size), '第二轮对手交换到一区实体起点后半转。');
    assert.deepEqual(plan.rounds[1].toOriginal(plan.rounds[1].seats[0].start), selected.secondPoint, '回看坐标必须能回到布场原起点。');
    assert.deepEqual(plan.rounds[1].toOriginal(plan.rounds[1].field.beacons[0].point), plan.beacons[0].point, '回看坐标必须能回到原台位。');
    return plan;
}

function checkValidation(source) {
    assert.throws(() => planTwoRoundMeet({ ...source, zones: [source.zones[0], source.zones[0]] }), /重叠/);
    assert.throws(() => planTwoRoundMeet({ ...source, zones: [[[4, 3]], source.zones[1]] }), /封闭/);
    assert.throws(() => planTwoRoundMeet({ ...source, zones: [source.zones[0]] }), /两个起跑区/);
    assert.throws(() => planTwoRoundMeet({ ...source, zones: [[[0, 0], [0, 0]], source.zones[1]] }), /重复/);
}

function checkOrdinaryScoringUnchanged() {
    const rows = scores([
        { finds: [{ id: 'A', tick: 5 }] },
        { finds: [{ id: 'A', tick: 5 }] },
        { finds: [{ id: 'A', tick: 9 }] },
    ]);
    assert.deepEqual(rows[0], { finds: 1, early: 1, points: 5 });
    assert.deepEqual(rows[1], { finds: 1, early: 1, points: 5 }, '普通单轮仍按实际确认刻，同刻并列首证。');
    assert.deepEqual(rows[2], { finds: 1, early: 0, points: 3 });
}

function checkTieBreakAndSlowCost() {
    const tiedPairs = [
        { firstIndex: 0, secondIndex: 0, worstGap: 4 },
        { firstIndex: 0, secondIndex: 1, worstGap: 2 },
        { firstIndex: 1, secondIndex: 0, worstGap: 2 },
        { firstIndex: 1, secondIndex: 1, worstGap: 3 },
    ];
    assert.equal(selectOptimalStartPair(tiedPairs).firstIndex, 0);
    assert.equal(selectOptimalStartPair(tiedPairs).secondIndex, 1, '平手必须按一区清单再二区清单的行序选择。');

    const blocked = new Set();
    for (let y = 0; y < 5; y++)
        for (let x = 0; x < 5; x++)
            if (y !== 2)
                blocked.add(key([x, y]));
    const corridor = { size: 5, blocked, rough: new Set([key([2, 2])]) };
    assert.equal(shortestMoveCost(corridor, [0, 2], [2, 2]), 3, '进入慢行中心格应按普通格 1 + 慢行格 2 计费。');
    assert.equal(shortestMoveCost(corridor, [2, 2], [4, 2]), 2, '离开慢行格不重复收取入格费，后续两个普通格各 1 刻。');
}

function checkCorrectedFirstProof() {
    const config = {
        index: 1,
        label: '第一轮',
        field: { size: 5, limit: 20, blocked: new Set(), rough: new Set(), beacons: [{ id: 'A', point: [1, 1] }] },
        seats: [
            { seatIndex: 0, id: 'player', name: '玩家', start: [0, 0], originalStart: [0, 0] },
            { seatIndex: 1, id: 'bot', name: '对手', start: [4, 4], originalStart: [4, 4] },
        ],
        toOriginal: point => point.slice(),
    };
    const makeState = botTick => ({
        field: config.field,
        player: { tick: 4, finds: [{ id: 'A', tick: 4, point: [1, 1] }], rejected: [], events: [] },
        bot: { tick: botTick, finds: [{ id: 'A', tick: botTick, point: [1, 1] }], rejected: [], events: [] },
    });

    const reversed = scoreMeetRound(config, makeState(7));
    const reversedProof = reversed.tableProofs[0];
    assert.equal(reversedProof.proofs[0].routeCost, 2);
    assert.equal(reversedProof.proofs[0].adjustedTick, 2);
    assert.equal(reversedProof.proofs[1].routeCost, 6);
    assert.equal(reversedProof.proofs[1].adjustedTick, 1);
    assert.deepEqual(reversedProof.winners, [1], '折算刻可以改判比实际完成刻更晚的席位为首证。');
    assert.equal(reversed.seatScores[0].points, 3);
    assert.equal(reversed.seatScores[1].points, 5);

    const tied = scoreMeetRound(config, makeState(8));
    assert.deepEqual(tied.tableProofs[0].winners, [0, 1], '折算刻相同必须并列首证。');
    assert.deepEqual(tied.seatScores.map(row => row.points), [5, 5], '并列首证双方都加两分。');
}

function checkEndToEnd(source) {
    const result = runMeet(source, { auto: true });
    assert.equal(result.plan.rounds.length, 2);
    result.states.forEach((state, index) => {
        assert.ok(state.player.tick <= source.limit, `第${index + 1}轮玩家超过实际时限。`);
        assert.ok(state.bot.tick <= source.limit, `第${index + 1}轮对手超过实际时限。`);
        assert.ok(state.player.events.length > 0);
    });
    assert.notEqual(result.states[0].player, result.states[1].player, '两轮 runner 必须清零重建。');

    const score = result.score;
    const roundPointSum = score.roundScores.flatMap(round => round.seatScores).reduce((sum, row) => sum + row.points, 0);
    const totalPointSum = score.totals.reduce((sum, row) => sum + row.points, 0);
    assert.equal(totalPointSum, roundPointSum, '总榜必须等于两轮得分加总。');
    for (const total of score.totals)
        assert.equal(total.points, 3 * total.finds + 2 * total.firsts, '计分必须为每确认 3 分、每首证 2 分。');

    for (const roundScore of score.roundScores) {
        const config = result.plan.rounds[roundScore.roundIndex - 1];
        for (const row of roundScore.confirmationRows) {
            const beacon = config.field.beacons.find(item => item.id === row.tableId);
            assert.deepEqual(row.actualPoint, beacon.point, '确认坐标必须是本轮实际台位。');
            assert.deepEqual(row.originalPoint, config.toOriginal(beacon.point), '回看原坐标必须核对一致。');
        }
    }
    return { result, score };
}

function checkSessionReset(source) {
    const session = createMeetSession(source);
    applyMeetAction(session, 0, { kind: 'listen', id: 'A' });
    assert.equal(session.rounds[0].player.tick, 1);
    assert.equal(session.rounds[1].player.tick, 0, '第二轮时钟必须清零。');
    assert.equal(session.rounds[1].player.readings.length, 0, '第二轮听测记录必须清零。');
    assert.equal(session.rounds[1].player.rejected.length, 0, '第二轮排除记录必须清零。');
    assert.throws(() => applyMeetAction(session, 0, { kind: 'move', point: [4, 3] }), /相邻/);
    assert.equal(session.rounds[0].player.tick, 1, '非法动作不得追加或改变状态。');
}

export function verifyMeet() {
    const source = sampleMeet();
    const plan = checkSetup(source);
    checkValidation(source);
    checkOrdinaryScoringUnchanged();
    checkTieBreakAndSlowCost();
    checkCorrectedFirstProof();
    const { score } = checkEndToEnd(source);
    checkSessionReset(source);
    const confirms = score.totals.reduce((sum, row) => sum + row.finds, 0);
    return {
        metrics: [
            ['两轮换场', '通过'],
            ['最优最大席间差', plan.selection.selected.worstGap],
            ['两组合计确认', confirms],
            ['总榜', score.totals.map(row => `${row.name}=${row.points}`).join('/')],
        ],
    };
}
