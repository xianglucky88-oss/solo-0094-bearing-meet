import { reachable } from './route.js';
import { key } from './terrain.js';
import { candidates } from './evidence.js';
import { emitting } from './signals.js';
import { activeGroupStations } from './cofreq.js';
export function decide(course, runner) {
    const pending = course.beacons.filter(b => !runner.finds.some(f => f.id === b.id));
    const available = reachable(course, runner.point, course.limit - runner.tick);
    const choices = pending.flatMap(b => candidates(course, runner, b.id).map(p => ({ id: b.id, path: available.get(key(p)) })).filter(x => x.path));
    const local = choices.find(x => !x.path.first && runner.readings.some(r => r.id === x.id));
    if (local)
        return { kind: 'confirm', id: local.id };
    for (const group of course.groups ?? []) {
        const active = activeGroupStations(course, group, runner, runner.tick);
        if (active.length)
            return { kind: 'listenGroup', group: group.id };
    }
    const onAir = pending.find(b => emitting(b, runner.tick) && !runner.readings.some(r => r.id === b.id && key(r.at) === key(runner.point)));
    if (onAir)
        return { kind: 'listen', id: onAir.id };
    choices.sort((a, b) => a.path.cost - b.path.cost);
    const nearest = choices.find(x => x.path.first);
    return nearest ? { kind: 'move', point: nearest.path.first } : { kind: 'wait' };
}
