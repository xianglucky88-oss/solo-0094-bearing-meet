import { requireThat } from './guard.js';
import { cost, key, moves } from './terrain.js';
export function describe(course, runner, action) {
    requireThat(action && ['move', 'wait', 'listen', 'confirm'].includes(action.kind), '未知指令。');
    if (action.kind === 'wait')
        return { cost: 1 };
    if (action.kind === 'move') {
        requireThat(Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger) && moves(course, runner.point).some(p => key(p) === key(action.point)), '只能移到相邻开放格。');
        return { cost: cost(course, action.point) };
    }
    const beacon = course.beacons.find(b => b.id === action.id);
    requireThat(beacon && !runner.finds.some(f => f.id === beacon.id), '该台号不可操作。');
    return { cost: 1, beacon };
}
