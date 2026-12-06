import { createEchoField, planEcho, propagationReport, replayEcho, samePoint } from './echo.js';
import { map } from './map.js';

// 题面验收的固定 5×5 场景。坐标顺序为 [列, 行]。
export const echoBaseField = Object.freeze({
    size: 5,
    blocked: [[0, 1], [2, 1], [3, 1]],
    rough: [[0, 0]],
});

export const echoOpponentStep = Object.freeze({
    id: 'opponent-step-12',
    source: [0, 0],
    start: 12,
    range: 2,
    duration: 3,
    actor: 'opponent',
    kind: 'footstep',
});

export const echoFirstScenario = {
    ...echoBaseField,
    tick: 15,
    point: [1, 0],
    limit: 21,
    knownSounds: [{ ...echoOpponentStep }],
    targetId: 'B',
    stations: [
        { id: 'B', allowedPoints: [[4, 1]], windows: [20], priority: 2 },
        { id: 'C', allowedPoints: 'all', windows: [16], priority: 1 },
    ],
};

export const echoCCommands = [
    { kind: 'move', point: [2, 0] },
    { kind: 'listen', id: 'C' },
];

export const echoVariantScenario = {
    size: 5,
    blocked: [[2, 1], [3, 1]], // 仅把原封闭的 (0,1) 打开
    rough: [[0, 0]],
    tick: 15,
    point: [1, 0],
    limit: 21,
    knownSounds: [{ ...echoOpponentStep, id: 'opponent-step-12-d5', range: 2, duration: 5 }],
    targetId: 'B',
    stations: [{ id: 'B', allowedPoints: [[0, 2]], windows: [20], priority: 2 }],
};

export function echoCReplay() {
    return replayEcho(echoFirstScenario, echoCCommands);
}

export function echoRangeFourCase() {
    const sound = { ...echoOpponentStep, id: 'opponent-step-12-r4', range: 4, duration: 3 };
    const report = propagationReport(sound, echoBaseField);
    return { sound, report, atZeroTwo: report.find(item => samePoint(item.point, [0, 2])) };
}

function uniquePoints(points) {
    const result = [];
    for (const point of points)
        if (!result.some(existing => samePoint(existing, point)))
            result.push(point.slice());
    return result;
}

function actionLabel(action) {
    if (action.kind === 'move')
        return `移动到 ${action.point.join(',')}`;
    if (action.kind === 'wait')
        return '等待';
    return `听测 ${action.id ?? ''}`;
}

// 供“碎石回声”工作流直接渲染同一套领域结果；检查脚本也复用这些场景。
export function echoDemoView() {
    const plan = planEcho(echoFirstScenario);
    const cReplay = echoCReplay();
    const rangeCase = echoRangeFourCase();
    const variantPlan = planEcho(echoVariantScenario);
    const field = createEchoField(echoBaseField);
    const cListen = cReplay.review.find(record => record.phase === 'listen');

    const routePoints = uniquePoints(plan.completionSequence);
    const art = map({
        field,
        player: { point: plan.listen.point.slice(), finds: [], readings: [] },
        bot: { point: [0, 0], finds: [], readings: [] },
    }, routePoints, []);

    const rows = [
        ...plan.prefix.map(action => [
            action.completionTick,
            actionLabel(action),
            action.completionPoint.join(','),
            `起步 ${action.tick}，耗时 ${action.cost} 刻`,
        ]),
        [
            plan.listen.completionTick,
            `听 B（起步 ${plan.listen.tick}）`,
            plan.listen.point.join(','),
            '发射窗内且无已知遮听',
        ],
        [16, '回看：右移后听 C', '2,0', `${cListen.status}；新增方位 ${cReplay.readings.length}`],
        [rangeCase.atZeroTwo.arrival, '声距改四的传播', '0,2', `最短距离 ${rangeCase.atZeroTwo.distance}；第 ${rangeCase.atZeroTwo.arrival} 刻闻声，第 ${rangeCase.atZeroTwo.silentTick} 刻已静`],
        [15, '仅打开 (0,1) 变体', '0,0', `下一指令 ${variantPlan.nextAction.kind} → ${variantPlan.nextAction.point.join(',')}；B ${variantPlan.listen.tick}→${variantPlan.listen.completionTick}`],
    ];

    return {
        art,
        metrics: [
            ['首案下一指令', '等待'],
            ['B 开听/完成', `${plan.listen.tick}/${plan.listen.completionTick}`],
            ['C 第16刻回看', cListen.status],
            ['(0,2) 声距四静默刻', String(rangeCase.atZeroTwo.silentTick)],
        ],
        columns: ['完成刻', '动作 / 验收', '完成格', '领域记录'],
        rows,
        description: '回声按开放格最短路径传播；移动查到达刻，等待查经过刻，被遮或无发射均不入方位证据。',
    };
}
