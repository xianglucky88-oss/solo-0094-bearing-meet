import { moves, cost } from './terrain.js';
import { over, turn } from './match.js';
import { decide } from './opponent.js';
import { advise, nextAction } from './advisor.js';
import { totalOutstanding } from './wager.js';

export function controls(state) {
    const current = state.result, { field, player } = current;
    const ids = field.beacons.map(b => [b.id, `信标 ${b.id}`]);
    const id = state.options.id ?? ids[0][0];
    const apply = action => () => {
        state.result = turn(current, action);
        const event = state.result.player.events.at(-1);
        return `${event.tick} 刻 · ${event.outcome}`;
    };
    const ended = over(current), done = player.finds.some(f => f.id === id);
    const advice = advise(field, player);
    const botStep = advice.guaranteed ? nextAction(field, player, advice.plan) : decide(field, player);
    return [{ label: '台号', options: ids, value: id, run: value => { state.options.id = value; } },
        ...moves(field, player.point).map((point) => ({ label: `移至 ${point.join(',')} · ${cost(field, point)} 刻`, disabled: ended || player.tick + cost(field, point) > field.limit, run: apply({ kind: 'move', point }) })),
        ...[['listen', '听测'], ['confirm', '现场确认'], ['wait', '等一刻']].map(([kind, label]) => ({ label, disabled: ended || (kind !== 'wait' && done), run: apply(kind === 'wait' ? { kind } : { kind, id }) })),
        {
            label: advice.guaranteed
                ? `电脑补听（保证·${advice.plan.id}·退分不晚于 ${advice.plan.worstTick} 刻）`
                : '电脑补听（无保证·按原寻台）',
            disabled: ended || totalOutstanding(player) === 0,
            run: apply(botStep),
        }];
}
