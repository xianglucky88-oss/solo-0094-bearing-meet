import { moves, cost, key } from './terrain.js';
import { over, turn } from './match.js';
import { candidates } from './evidence.js';
export function controls(state) {
    const current = state.result, { field, player } = current;
    const ids = field.beacons.map(b => [b.id, `信标 ${b.id}`]);
    const id = state.options.id ?? ids[0][0];
    const groups = field.groups ?? [];
    const groupId = state.options.group ?? groups[0]?.id;
    const apply = action => () => {
        state.result = turn(current, action);
        const event = state.result.player.events.at(-1);
        return `${event.tick} 刻 · ${event.outcome}`;
    };
    const ended = over(current), done = player.finds.some(f => f.id === id);
    const confirmEligible = !done && candidates(field, player, id).some(point => key(point) === key(player.point));
    const listenTimeAvailable = player.tick + 1 <= field.limit;
    return [
        { label: '台号', options: ids, value: id, run: value => { state.options.id = value; } },
        ...(groups.length ? [{
            label: '监听组',
            options: groups.map(group => [group.id, `${group.id}（${group.members.join('/')}）`]),
            value: groupId,
            run: value => { state.options.group = value; },
        }] : []),
        ...moves(field, player.point).map((point) => ({ label: `移至 ${point.join(',')} · ${cost(field, point)} 刻`, disabled: ended || player.tick + cost(field, point) > field.limit, run: apply({ kind: 'move', point }) })),
        { label: '具名听测', disabled: ended || done || !listenTimeAvailable, run: apply({ kind: 'listen', id }) },
        { label: '现场确认', disabled: ended || done || !confirmEligible || !listenTimeAvailable, run: apply({ kind: 'confirm', id }) },
        { label: '等一刻', disabled: ended || !listenTimeAvailable, run: apply({ kind: 'wait' }) },
        ...(groups.length ? [{
            label: `对组开听 · ${groupId}`,
            disabled: ended || !listenTimeAvailable,
            run: apply({ kind: 'listenGroup', group: groupId }),
        }] : []),
    ];
}
