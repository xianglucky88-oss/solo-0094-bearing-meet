import { supports } from './bearing.js';
import { key } from './terrain.js';
import { survivingPhases, tourPointAt } from './tour.js';
export function candidates(course, runner, id) {
    const found = runner.finds.find(f => f.id === id);
    if (found)
        return [found.point];
    const beacon = course.beacons.find(b => b.id === id);
    if (beacon?.kind === 'tour') {
        // 各席按当前刻显示与全部历史读数、失败确认相容的位置。
        const phases = survivingPhases(beacon, runner);
        const points = [];
        for (const phase of phases) {
            const point = tourPointAt(beacon, phase, runner.tick);
            if (!points.some(p => key(p) === key(point)))
                points.push(point);
        }
        return points;
    }
    const readings = runner.readings.filter(row => row.id === id);
    const rejected = new Set(runner.rejected.filter(row => row.id === id).map(row => key(row.point)));
    return course.cells.filter(p => readsHere(course, p) && !rejected.has(key(p)) && readings.every(row => supports(row, p)));
}
function readsHere(course, p) { return !course.rough.has(key(p)) && course.start.every(pos => key(pos) !== key(p)); }
