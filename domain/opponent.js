import { reachable } from './route.js';
import { key } from './terrain.js';
import { candidates } from './evidence.js';
import { emitting } from './signals.js';
import { survivingPhases, tourConfirmHits, tourEmitting } from './tour.js';
export function decide(course, runner) {
    const pending = course.beacons.filter(b => !runner.finds.some(f => f.id === b.id));
    const tour = pending.find(b => b.kind === 'tour');
    const tourMove = tour ? decideTour(course, runner, tour) : null;
    if (tourMove)
        return tourMove;
    const available = reachable(course, runner.point, course.limit - runner.tick);
    const fixed = pending.filter(b => b.kind !== 'tour');
    const choices = fixed.flatMap(b => candidates(course, runner, b.id).map(p => ({ id: b.id, path: available.get(key(p)) })).filter(x => x.path));
    const local = choices.find(x => !x.path.first && runner.readings.some(r => r.id === x.id));
    if (local)
        return { kind: 'confirm', id: local.id };
    const onAir = pending.find(b => b.kind === 'tour'
        ? tourEmitting(b, runner.tick) && !runner.readings.some(r => r.id === b.id && key(r.at) === key(runner.point))
        : emitting(b, runner.tick) && !runner.readings.some(r => r.id === b.id && key(r.at) === key(runner.point)));
    if (onAir)
        return { kind: 'listen', id: onAir.id };
    choices.sort((a, b) => a.path.cost - b.path.cost);
    const nearest = choices.find(x => x.path.first);
    return nearest ? { kind: 'move', point: nearest.path.first } : { kind: 'wait' };
}

// 巡回台策略：覆盖最多相容起始站，再比完成刻、环线次序；无可达确认则回落到固定台策略。
function decideTour(course, runner, tour) {
    const phases = survivingPhases(tour, runner);
    if (!phases.length)
        return null;
    const horizon = course.limit - runner.tick;
    const paths = reachable(course, runner.point, horizon - 1);
    // 超过一个完整巡回周期的等待不会产生新的覆盖组合，只保留赛限内的前段。
    const maxStart = Math.min(course.limit - 1, runner.tick + tour.cycle);
    const plans = [];
    for (const path of paths.values()) {
        const arrival = runner.tick + path.cost;
        // 确认耗一刻，完成刻不得超出赛限。
        for (let startTick = arrival; startTick <= maxStart; startTick++) {
            const cellKey = key(path.point);
            const covered = phases.filter(phase => tourConfirmHits(tour, phase, cellKey, startTick));
            if (!covered.length)
                continue;
            plans.push({
                point: path.point,
                first: path.first,
                arrival,
                startTick,
                completion: startTick + 1,
                coverage: covered.length,
                loop: tour.route.findIndex(p => key(p) === cellKey),
            });
        }
    }
    if (!plans.length)
        return null;
    plans.sort((a, b) =>
        b.coverage - a.coverage ||
        a.completion - b.completion ||
        a.loop - b.loop ||
        a.startTick - b.startTick);
    const best = plans[0];
    if (key(runner.point) === key(best.point))
        return best.startTick === runner.tick ? { kind: 'confirm', id: tour.id } : { kind: 'wait' };
    return { kind: 'move', point: best.first };
}
