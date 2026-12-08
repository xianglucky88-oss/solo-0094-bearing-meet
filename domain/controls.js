import { moves, cost } from './terrain.js';
import { over, turn } from './match.js';
import { broadcastTurn, reviewStatus } from './broadcast.js';
import { loadMatch } from './load.js';

function oldControls(state) {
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

function broadcastControls(state) {
    const current = state.result, { field, player } = current;
    const ids = field.beacons.map(b => [b.id, `台号 ${b.id}`]);
    const id = state.options.id ?? ids[0][0];
    const apply = action => () => {
        state.result = broadcastTurn(current, action);
        const event = state.result.player.events.at(-1);
        return `${event.tick} 刻 · ${event.outcome}`;
    };
    const ended = Boolean(current.ended) || current.clock >= field.limit;
    const done = player.finds.some(f => f.id === id);
    const review = reviewStatus(current, 'player', id);
    const reviewAnnouncement = current.announcements.find(a => a.id === id);
    const reviewLabel = review.ok ? `现场复核 ${id} · 1 刻（+2）` : `现场复核 ${id} · ${review.reason}`;
    return [
        { label: '台号', options: ids, value: id, run: value => { state.options.id = value; } },
        ...moves(field, player.point).map((point) => ({ label: `移至 ${point.join(',')} · ${cost(field, point)} 刻`, disabled: ended || player.tick + cost(field, point) > field.limit, run: apply({ kind: 'move', point }) })),
        ...[['listen', '听测'], ['confirm', '现场确认'], ['wait', '等一刻']].map(([kind, label]) => ({ label, disabled: ended || (kind !== 'wait' && done), run: apply(kind === 'wait' ? { kind } : { kind, id }) })),
        {
            label: reviewLabel,
            disabled: ended || !review.ok,
            run: apply({ kind: 'review', id }),
            title: reviewAnnouncement ? `公告刻 ${reviewAnnouncement.tick}，须在 ${reviewAnnouncement.tick + 1}/${reviewAnnouncement.tick + 2} 刻完成` : '该台尚未公告',
        },
        {
            label: '重开本场',
            disabled: false,
            run: () => {
                if (!state.source)
                    return '缺少原始工单，无法重开。';
                state.result = loadMatch(state.source);
                state.options = {};
                return '已按原工单重开并复现指令序列，可继续续赛。';
            },
        },
    ];
}

export function controls(state) {
    return state.result?.mode === 'broadcast' ? broadcastControls(state) : oldControls(state);
}
