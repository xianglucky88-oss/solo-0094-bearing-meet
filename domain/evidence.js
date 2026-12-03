import { supports } from './bearing.js';
import { key } from './terrain.js';
export function candidates(course, runner, id) {
    const found = runner.finds.find(f => f.id === id);
    if (found)
        return [found.point];
    const readings = runner.readings.filter(row => row.id === id);
    const rejected = new Set(runner.rejected.filter(row => row.id === id).map(row => key(row.point)));
    return course.cells.filter(p => readsHere(course, p) && !rejected.has(key(p)) && readings.every(row => supports(row, p)));
}
function readsHere(course, p) { return !course.rough.has(key(p)) && course.start.every(pos => key(pos) !== key(p)); }
