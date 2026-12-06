import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
    chooseEchoAction,
    createEchoField,
    echoArchive,
    findEchoPlans,
    isMaskedAt,
    keyOf,
    normalizeSound,
    planEcho,
    replayEcho,
    replayEchoArchive,
    samePoint,
    soundTiming,
} from '../domain/echo.js';
import {
    echoBaseField,
    echoCCommands,
    echoCReplay,
    echoFirstScenario,
    echoOpponentStep,
    echoRangeFourCase,
    echoVariantScenario,
} from '../domain/echo-demo.js';

function assertFirstAcceptance() {
    const plans = findEchoPlans(echoFirstScenario);
    const best = planEcho(echoFirstScenario);
    assert.equal(plans.length, 1, '首案在已知遮蔽和21刻限内只有一条合法节奏。');
    assert.ok(best, '第 15 刻应能找到第 20 刻在 (4,1) 听 B 的方案。');
    assert.deepEqual(best.nextAction, { kind: 'wait' }, '第一案的下一指令应是等一刻。');
    assert.equal(best.listen.tick, 20, 'B 应在第 20 刻开听。');
    assert.equal(best.listen.completionTick, 21, 'B 听测应在第 21 刻完成。');
    assert.deepEqual(best.listen.point, [4, 1], 'B 只准在 (4,1) 校听。');

    // 题面给出的完整节奏：先等，再沿第 0 行右移，最后下到 (4,1)。
    const expectedCommands = [
        { kind: 'wait' },
        { kind: 'move', point: [2, 0] },
        { kind: 'move', point: [3, 0] },
        { kind: 'move', point: [4, 0] },
        { kind: 'move', point: [4, 1] },
        { kind: 'listen', id: 'B' },
    ];
    assert.deepEqual(best.commands, expectedCommands, '首案应得到等待后四步右行/下行的唯一节奏。');

    // 遮蔽时间表的关键边界。
    assert.equal(isMaskedAt(echoOpponentStep, [1, 0], 15, echoBaseField), true, '(1,0) 第15刻仍有余响。');
    assert.equal(isMaskedAt(echoOpponentStep, [1, 0], 16, echoBaseField), false, '(1,0) 第16刻已静。');
    assert.equal(isMaskedAt(echoOpponentStep, [2, 0], 16, echoBaseField), true, '右移到 (2,0) 的到达刻仍被余响遮。');
    assert.equal(soundTiming(echoOpponentStep, [2, 0], echoBaseField).arrival, 14);
    assert.equal(soundTiming(echoOpponentStep, [2, 0], echoBaseField).lastTick, 16);

    return { best, planCount: plans.length };
}

function assertRangeFourPropagation() {
    const { sound, atZeroTwo } = echoRangeFourCase();
    assert.ok(atZeroTwo, '声距四应能沿开放绕路到达 (0,2)。');
    assert.equal(atZeroTwo.distance, 4, '(0,2) 绕开 (0,1) 封闭格的最短距离为四。');
    assert.equal(atZeroTwo.arrival, 16, '(0,2) 应在第16刻才闻声。');
    assert.equal(atZeroTwo.firstTick, 16);
    assert.equal(atZeroTwo.lastTick, 18);
    assert.equal(atZeroTwo.silentTick, 19, '留声三刻后第19刻已静。');
    assert.equal(isMaskedAt(sound, [0, 2], 18, echoBaseField), true);
    assert.equal(isMaskedAt(sound, [0, 2], 19, echoBaseField), false);

    // 原声距二不能越过四点路径到达 (0,2)。
    assert.equal(soundTiming(echoOpponentStep, [0, 2], echoBaseField), null);
    return atZeroTwo;
}

function assertCMaskedReplay() {
    const replay = echoCReplay();

    assert.deepEqual(replay.point, [2, 0]);
    assert.equal(replay.tick, 17, '移动在第16刻结算，听 C 占一刻后第17刻完成。');
    const listen = replay.review.find(record => record.phase === 'listen');
    assert.ok(listen, '回看应包含 C 听测。');
    assert.equal(listen.startTick, 16, 'C 按第16刻起步判定。');
    assert.equal(listen.status, 'masked', 'C 应被 (2,0) 的同刻余响遮听。');
    assert.deepEqual(listen.maskedBy, ['opponent-step-12']);
    assert.equal(replay.readings.length, 0, '被遮听测不得入证。');
    assert.equal(replay.evidence.length, 0);
    assert.equal(replay.masking.length, 1);
    assert.equal(replay.noEmission.length, 0);

    const archive = echoArchive(echoFirstScenario, echoCCommands, replay);
    const restored = replayEchoArchive(archive);
    assert.deepEqual(restored.review, replay.review, '存档重放应复现回看事件。');
    assert.deepEqual(restored.masking, replay.masking, '遮听记录应可回导区分。');
    assert.ok(archive.records.propagation.some(item => keyOf(item.point) === '2,0'), '存档应保留传播记录。');
    assert.equal(archive.records.evidence.length, 0, '存档中不应有被遮形成的方位证据。');

    return replay;
}

function assertNoEmissionAndDefaults() {
    const silent = replayEcho(echoFirstScenario, [{ kind: 'listen', id: 'B' }]);
    const record = silent.review.find(item => item.phase === 'listen');
    assert.equal(record.startTick, 15);
    assert.equal(record.status, 'no-emission');
    assert.equal(silent.readings.length, 0);
    assert.equal(silent.evidence.length, 0);
    assert.equal(silent.noEmission.length, 1);

    const field = createEchoField(echoBaseField);
    const defaults = normalizeSound({ source: [0, 0], start: 0 }, field);
    assert.equal(defaults.range, 1, '默认声距为一格。');
    assert.equal(defaults.duration, 3, '默认留声为三刻。');
}

function assertOpenedZeroOneVariant() {
    const action = chooseEchoAction(echoVariantScenario);
    assert.deepEqual(action, { kind: 'move', point: [0, 0] }, '另一版本应先踏入慢行格 (0,0)。');

    const best = planEcho(echoVariantScenario);
    assert.ok(best, '开 (0,1) 版本仍应能赶上第20刻 B 发射。');
    assert.equal(best.nextAction.kind, 'move');
    assert.deepEqual(best.nextAction.point, [0, 0]);
    assert.equal(best.listen.tick, 20);
    assert.equal(best.listen.completionTick, 21);
    assert.deepEqual(best.listen.point, [0, 2]);

    const plans = findEchoPlans(echoVariantScenario);
    assert.ok(!plans.some(plan => plan.commands.some(command => command.point && samePoint(command.point, [1, 1]))),
        '经 (1,1) 的静态短路在余响窗口内无法及时完成校听。');

    // 题面给出的可行节奏：两刻进入 (0,0)，再经打开的 (0,1) 到 (0,2)，
    // 余时等待后在第20刻开听。
    const narrative = plans.find(plan =>
        plan.commands.length === 5
        && plan.commands[0].kind === 'move' && samePoint(plan.commands[0].point, [0, 0])
        && plan.commands[1].kind === 'move' && samePoint(plan.commands[1].point, [0, 1])
        && plan.commands[2].kind === 'move' && samePoint(plan.commands[2].point, [0, 2])
        && plan.commands[3].kind === 'wait'
        && plan.commands[4].kind === 'listen' && plan.commands[4].id === 'B');
    assert.ok(narrative, '应存在先走 (0,0)、经 (0,1) 到 (0,2) 并等待对齐20刻的方案。');

    // 静态更短路的关键遮蔽边界。
    const longResidual = echoVariantScenario.knownSounds[0];
    assert.equal(isMaskedAt(longResidual, [1, 1], 16, echoVariantScenario), true);
    assert.equal(isMaskedAt(longResidual, [1, 1], 18, echoVariantScenario), true);
    assert.equal(isMaskedAt(longResidual, [1, 1], 19, echoVariantScenario), false);
    assert.equal(isMaskedAt(longResidual, [0, 2], 18, echoVariantScenario), true);
    assert.equal(isMaskedAt(longResidual, [0, 2], 19, echoVariantScenario), false);

    return { best, narrative };
}

function assertFootstepPropagationAndFallback() {
    const replay = replayEcho({
        ...echoBaseField,
        tick: 12,
        point: [1, 0],
        stations: [],
        sounds: [],
        footstepTicket: { range: 2, duration: 3 },
    }, [{ kind: 'move', point: [0, 0] }]);
    const footstep = replay.sounds.at(-1);
    assert.equal(footstep.source.join(','), '0,0');
    assert.equal(footstep.start, 12);
    assert.equal(replay.tick, 14, '进入慢行格实际耗时两刻。');
    const arrivalAtTwoZero = replay.propagation.find(item => keyOf(item.point) === '2,0');
    assert.equal(arrivalAtTwoZero.arrival, 14);

    const noPlan = chooseEchoAction({
        ...echoFirstScenario,
        tick: 21,
        limit: 21,
        targetId: 'B',
        fallback: { kind: 'confirm', id: 'B' },
    });
    assert.deepEqual(noPlan, { kind: 'confirm', id: 'B' }, '无解时应沿用原决定。');
}

export function echoAcceptance() {
    const first = assertFirstAcceptance();
    const longPath = assertRangeFourPropagation();
    const maskedC = assertCMaskedReplay();
    assertNoEmissionAndDefaults();
    const variant = assertOpenedZeroOneVariant();
    assertFootstepPropagationAndFallback();

    return { first, longPath, maskedC, variant };
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
    const result = echoAcceptance();
    console.log('echo | 首案下一指令=wait; B 听测=20→21 @(4,1)');
    console.log(`echo | 声距四 (0,2): distance=${result.longPath.distance}, arrival=${result.longPath.arrival}, silent=${result.longPath.silentTick}`);
    const cListen = result.maskedC.review.find(record => record.phase === 'listen');
    console.log(`echo | C 回看: tick=${cListen.startTick}, status=${cListen.status}, readings=${result.maskedC.readings.length}`);
    console.log(`echo | 开(0,1)变体下一指令=${JSON.stringify(result.variant.best.nextAction)}; B=${result.variant.best.listen.tick}→${result.variant.best.listen.completionTick} @${result.variant.best.listen.point.join(',')}`);
    console.log('echo | 全部回声验收断言通过');
}
