import { cost, moves } from './terrain.js';
import { over } from './match.js';
import { activeMeetRound, applyMeetAction, autoPlayMeetRound, createMeetSession } from './meet-session.js';

const SECTION_OPTIONS = [
    ['live', '当前赛况'],
    ['setup', '台位坐标'],
    ['starts', '起点核对'],
    ['pairs', '起点枚举'],
    ['proofs', '折算首证'],
    ['review', '坐标回看'],
    ['totals', '两轮总榜'],
];

export function meetControls(state) {
    const session = state.meet;
    if (!session?.plan)
        return [];
    state.options ??= {};
    const active = activeMeetRound(session, state.options);
    const { index, config, state: roundState } = active;
    const ended = over(roundState);
    const tableId = state.options.meetId ?? config.field.beacons[0].id;
    const tableDone = roundState.player.finds.some(find => find.id === tableId);
    const controls = [
        {
            label: '操作轮次',
            options: session.plan.rounds.map((round, roundIndex) => [roundIndex, round.label]),
            value: index,
            run: value => {
                const nextIndex = Number(value);
                state.options.meetRound = nextIndex;
                session.current = nextIndex;
                return `已切换到${session.plan.rounds[nextIndex].label}。`;
            },
        },
        {
            label: '表格内容',
            options: SECTION_OPTIONS,
            value: state.options.meetSection ?? 'live',
            run: value => {
                state.options.meetSection = value;
                return '';
            },
        },
        {
            label: '台号',
            options: config.field.beacons.map(beacon => [beacon.id, `信标 ${beacon.id}`]),
            value: tableId,
            run: value => {
                state.options.meetId = value;
                return '';
            },
        },
    ];

    for (const point of moves(config.field, roundState.player.point)) {
        const moveCost = cost(config.field, point);
        controls.push({
            label: `移至 ${point.join(',')} · ${moveCost} 刻`,
            disabled: ended || roundState.player.tick + moveCost > config.field.limit,
            run: () => applyMeetAction(session, index, { kind: 'move', point }),
        });
    }

    for (const [kind, label] of [['listen', '听测'], ['confirm', '现场确认'], ['wait', '等一刻']]) {
        controls.push({
            label,
            disabled: ended || (kind !== 'wait' && tableDone),
            run: () => applyMeetAction(session, index, kind === 'wait' ? { kind } : { kind, id: tableId }),
        });
    }

    controls.push({
        label: '自动推进本轮',
        disabled: ended,
        run: () => autoPlayMeetRound(session, index),
    });

    if (index === 0)
        controls.push({
            label: '进入第二轮（交换起点并半转）',
            disabled: !ended,
            run: () => {
                session.current = 1;
                state.options.meetRound = 1;
                state.options.meetSection = 'live';
                return '第二轮已开始：双方起点已交换，全场坐标半转，时钟与记录清零。';
            },
        });
    else
        controls.push({
            label: '返回第一轮',
            run: () => {
                session.current = 0;
                state.options.meetRound = 0;
                return '已返回第一轮记录。';
            },
        });

    controls.push({
        label: '重开两轮换场',
        run: () => {
            state.meet = createMeetSession(session.source);
            state.options.meetRound = 0;
            state.options.meetSection = 'live';
            state.options.meetId = undefined;
            return '两轮换场已按同一素材重新布场。';
        },
    });

    return controls;
}
