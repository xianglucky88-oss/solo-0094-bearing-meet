import { sampleMeet } from './sample.js';
import { meetViewData, runMeet, scoreMeet } from './meet.js';
import { meetRoundSvg, meetSetupSvg } from './meet-map.js';
import { jsonFile } from './format.js';

let demoResult;
function getDemoResult() {
    if (!demoResult)
        demoResult = runMeet(sampleMeet(), { auto: true });
    return demoResult;
}

export function readMeetView(_ordinaryState, options = {}, uiState) {
    let plan;
    let states;
    let score;
    let sessionIndex = null;
    if (uiState?.meet?.plan && Array.isArray(uiState.meet.rounds)) {
        const session = uiState.meet;
        plan = session.plan;
        states = session.rounds;
        score = scoreMeet(plan, states);
        sessionIndex = Number.isInteger(options.meetRound) ? options.meetRound : session.current;
    } else {
        const demo = getDemoResult();
        plan = demo.plan;
        states = demo.states;
        score = demo.score;
        sessionIndex = 0;
    }
    const data = meetViewData({ plan, states, score });
    const section = options.meetSection ?? 'live';
    const selected = plan.selection.selected;
    const totalText = score.totals.map(row => `${row.name} ${row.points}分`).join(' / ');
    const baseMetrics = [
        ['最优最大席间差', selected.worstGap],
        ['平手候选数', plan.selection.tiedCount],
        ['总榜', totalText],
    ];

    if (section === 'setup')
        return {
            art: { svg: meetSetupSvg(plan) },
            metrics: [...baseMetrics, ['坐标基准', '布场原坐标']],
            description: '种子依次确定 A/B/C 台位与 0、2、4 相位偏移；台位避开两区全部开格和慢行格。起点按枚举目标和清单顺序选定。',
            columns: ['台号', '发射相位偏移', '布场原坐标', '第一轮实际坐标', '第二轮实际坐标', '半转回看核对'],
            rows: data.setupRows.map(row => [row.table, row.phaseOffset, row.originalPoint, row.roundOnePoint, row.roundTwoActualPoint, row.roundTwoOriginalCheck]),
        };

    if (section === 'starts')
        return {
            art: { svg: meetSetupSvg(plan) },
            metrics: [...baseMetrics, ['选点规则', '最小最大席间差，清单顺序平手']],
            description: '第一轮各席从所属清单选出的格子开赛；第二轮交换实体起点后随全场半转。回看坐标由本轮实际坐标逆半转得到。',
            columns: ['轮次', '席位', '所属起跑区', '清单序号', '布场原起点', '本轮实际起点', '回看核对坐标'],
            rows: data.startRows.map(row => [row.round, row.seat, row.zone, row.listIndex, row.originalStart, row.actualStart, row.reviewCoordinate]),
        };

    if (section === 'pairs')
        return {
            art: { svg: meetSetupSvg(plan) },
            metrics: [...baseMetrics, ['枚举组合', data.pairRows.length]],
            description: '每格最短路按进入格地形计费：普通格 1 刻，慢行格入格 2 刻。逐对计算 A/B/C 同台两席耗时差，先取最大差最小，再按一区、二区清单顺序取首个最优。',
            columns: ['一区序号:坐标', '二区序号:坐标', 'A 差', 'B 差', 'C 差', '最大席间差', '结论'],
            rows: data.pairRows.map(row => [row.zoneOne, row.zoneTwo, row.gapA, row.gapB, row.gapC, row.worstGap, row.selected]),
        };

    if (section === 'proofs')
        return {
            art: { svg: meetRoundSvg(plan, sessionIndex ?? 0, states[sessionIndex ?? 0]) },
            metrics: [...baseMetrics, ['折算公式', '实际完成刻 − 本轮起点到台最短走位耗时']],
            description: '动作、发射窗口和到时仍按实际时钟；首证改按折算刻比较，未确认不参评，折算刻相同则同获首证。进行中的结果会随后续确认改判。',
            columns: ['轮次', '席位', '台号', '实际完成刻', '最短走位', '折算刻', '实际坐标', '回看原坐标', '首证', '状态'],
            rows: data.confirmationRows.map(row => [row.round, row.seat, row.table, row.actualTick, row.routeCost, row.adjustedTick, row.actualPoint, row.originalPoint, row.proof, row.state]),
        };

    if (section === 'review') {
        const actionNames = { listen: '听测', move: '移动', confirm: '确认', wait: '等待' };
        const reviewRows = plan.rounds.flatMap((roundConfig, roundIndex) => {
            const runners = [['player', '玩家'], ['bot', '对手']];
            return runners.flatMap(([runnerId, runnerName]) =>
                states[roundIndex][runnerId].events.map(event => ({
                    round: roundConfig.label,
                    seat: runnerName,
                    tick: event.tick,
                    action: actionNames[event.kind] ?? event.kind,
                    table: event.id ?? '',
                    actualPoint: event.point.join(','),
                    originalPoint: roundConfig.toOriginal(event.point).join(','),
                    outcome: event.outcome,
                })),
            );
        });
        return {
            art: { svg: meetSetupSvg(plan) },
            metrics: [...baseMetrics, ['生效事件', reviewRows.length]],
            description: '只保留实际生效动作；第二轮事件的实际坐标经逆半转回到布场原坐标，可核对起点、台位和确认位置。',
            columns: ['轮次', '席位', '完成刻', '行动', '台号', '本轮实际坐标', '布场原坐标', '结果'],
            rows: reviewRows.map(row => [row.round, row.seat, row.tick, row.action, row.table, row.actualPoint, row.originalPoint, row.outcome]),
        };
    }

    if (section === 'totals')
        return {
            art: { svg: meetSetupSvg(plan) },
            metrics: [...baseMetrics, ['计分', '每台实际确认 3 分；每轮每台首证 +2']],
            description: '总榜加总两轮；第二轮为交换实体起点后全场半转。回看始终用布场原坐标核对起点、台位和首证。普通单轮仍使用实际确认先后。',
            columns: ['席位', '第一轮分', '第二轮分', '确认台次', '首证次数', '总榜分', '结果'],
            rows: data.totalRows.map(row => [row.seat, row.roundOne, row.roundTwo, row.confirms, row.firstProofs, row.total, row.result]),
        };

    const roundIndex = sessionIndex ?? 0;
    const roundScore = score.roundScores[roundIndex];
    const roundState = states[roundIndex];
    return {
        art: { svg: meetRoundSvg(plan, roundIndex, roundState) },
        metrics: [
            ['当前轮', plan.rounds[roundIndex].label],
            ['玩家实际刻', roundState.player.tick],
            ['对手实际刻', roundState.bot.tick],
            ['时限', plan.limit],
            ...baseMetrics,
        ],
        description: '在上方操作区选择轮次、台号并移动/听测/确认；也可自动推进本轮。表格内容可切换到布场、起点枚举、折算首证和两轮总榜。',
        columns: ['席位', '实际刻', '确认数', '首证数', '本轮分', '状态'],
        rows: roundScore.seatScores.map((row, index) => {
            const runner = index === 0 ? roundState.player : roundState.bot;
            return [row.name, runner.tick, row.finds, row.firsts, row.points, roundScore.ended ? '本轮结束' : '进行中'];
        }),
    };
}

function meetReviewFile(uiState) {
    let result;
    let source;
    if (uiState?.meet?.plan && Array.isArray(uiState.meet.rounds)) {
        const session = uiState.meet;
        source = session.source;
        result = { plan: session.plan, states: session.rounds, score: scoreMeet(session.plan, session.rounds) };
    } else {
        result = getDemoResult();
        source = sampleMeet();
    }
    const payload = {
        format: 'bearing-meet-two-round-review',
        mode: result.plan.mode,
        version: 1,
        source,
        selection: {
            objective: result.plan.selection.objective,
            tieBreak: result.plan.selection.tieBreak,
            selected: result.plan.selection.selected,
            tied: result.plan.selection.tied,
            pairs: result.plan.selection.pairs,
        },
        rounds: result.plan.rounds.map((roundConfig, index) => ({
            index: roundConfig.index,
            label: roundConfig.label,
            frame: roundConfig.frame,
            coordinateNote: roundConfig.coordinateNote,
            zones: roundConfig.field.zones,
            blocked: roundConfig.field.blockedList,
            rough: roundConfig.field.roughList,
            beacons: roundConfig.field.beacons,
            seats: roundConfig.seats,
            playerEvents: result.states[index].player.events,
            botEvents: result.states[index].bot.events,
            playerFinds: result.states[index].player.finds,
            botFinds: result.states[index].bot.finds,
            playerRejected: result.states[index].player.rejected,
            botRejected: result.states[index].bot.rejected,
        })),
        scoring: result.score,
        tables: meetViewData(result),
    };
    return jsonFile('bearing-meet-two-round-review', payload, '下载两轮换场回看 JSON');
}

export const meetView = {
    id: 'meet',
    label: '两轮换场',
    read: (state, options, uiState) => {
        const result = readMeetView(state, options, uiState);
        result.files = [meetReviewFile(uiState)];
        return result;
    },
};
