import { moves, cost } from './terrain.js';
import { over, turn } from './match.js';
export function controls(state) {
    if (state.view === 'echo')
        return [];
    const current = state.result, { field, player } = current;
    const ids = field.beacons.map(b => [b.id, `信标 ${b.id}`]);
    const id = state.options.id ?? ids[0][0];
    const apply = action => () => {
        state.result = turn(current, action);
        const event = state.result.player.events.at(-1);
        return `${event.tick} 刻 · ${event.outcome}`;
    };
    const ended = over(current), done = player.finds.some(f => f.id === id);
    return [{ label: '台号', options: ids, value: id, run: value => { state.options.id = value; } },
        ...moves(field, player.point).map((point) => ({ label: `移至 ${point.join(',')} · ${cost(field, point)} 刻`, disabled: ended || player.tick + cost(field, point) > field.limit, run: apply({ kind: 'move', point }) })),
        ...[['listen', '听测'], ['confirm', '现场确认'], ['wait', '等一刻']].map(([kind, label]) => ({ label, disabled: ended || (kind !== 'wait' && done), run: apply(kind === 'wait' ? { kind } : { kind, id }) }))];
}
