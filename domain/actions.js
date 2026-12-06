import { requireThat } from './guard.js';
import { cost, key, moves } from './terrain.js';
import { candidates } from './evidence.js';
import { isGroupListenAction, resolveGroup } from './cofreq.js';
const ACTION_KINDS = new Set(['move', 'wait', 'listen', 'confirm', 'listenGroup', 'groupListen', 'listen-group', 'group-listen', 'cofreqListen']);
export function describe(course, runner, action) {
    requireThat(action && ACTION_KINDS.has(action.kind), '未知指令。');
    if (action.kind === 'wait')
        return { cost: 1 };
    if (action.kind === 'move') {
        requireThat(Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger) && moves(course, runner.point).some(p => key(p) === key(action.point)), '只能移到相邻开放格。');
        return { cost: cost(course, action.point) };
    }
    if (isGroupListenAction(action)) {
        const group = resolveGroup(course, action);
        return { cost: 1, group };
    }
    const beacon = course.beacons.find(b => b.id === action.id);
    requireThat(beacon && !runner.finds.some(f => f.id === beacon.id), '该台号不可操作。');
    if (action.kind === 'confirm') {
        const eligible = candidates(course, runner, beacon.id)
            .some(point => key(point) === key(runner.point));
        requireThat(eligible, '当前格不是本席证据支持的候选格，确认未受理。');
    }
    return { cost: 1, beacon };
}
