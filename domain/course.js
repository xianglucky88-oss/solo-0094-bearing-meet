import { integer, revision, sequence, requireThat } from './guard.js';
import { grid, key, moves } from './terrain.js';
import { generator } from './seed.js';
import { applyGroupSchedule, normalizeGroups } from './groups.js';
export function course(input) {
    revision(input);
    const size = integer(input.size, 5, 15, '场地边长');
    const pointSet = (values, label) => new Set(sequence(values, 0, size * size, label).map(point => {
        sequence(point, 2, 2, label);
        point.forEach(v => integer(v, 0, size - 1, label));
        return key(point);
    }));
    const blocked = pointSet(input.blocked, '封闭地块'), rough = pointSet(input.rough, '慢行地块');
    const start = [[0, 0], [size - 1, size - 1]];
    const map = { size, blocked, rough };
    requireThat(start.every(p => !blocked.has(key(p))) && [...rough].every(p => !blocked.has(p)), '起点或慢行地块与封闭地块重叠。');
    const cells = grid(size).filter(p => !blocked.has(key(p)));
    const seen = new Set([key(start[0])]), queue = [start[0]];
    for (const point of queue)
        for (const next of moves(map, point))
            if (!seen.has(key(next))) {
                seen.add(key(next));
                queue.push(next);
            }
    requireThat(seen.size === cells.length && cells.length >= 9, '场地须为至少九格的连通区域。');
    const seed = integer(input.seed, 0, 4294967295, '场次种子'), random = generator(seed);
    const pool = cells.filter(p => start.every(s => key(s) !== key(p)) && !rough.has(key(p)));
    requireThat(pool.length >= 3, '可布设的信标位置不足。');
    const beaconPool = [...pool];
    const groups = normalizeGroups(input);
    const placed = ['A', 'B', 'C'].map((id, index) => ({ id, offset: index * 2, point: pool.splice(random(pool.length), 1)[0] }));
    const beacons = applyGroupSchedule(placed, groups, input);
    return { ...map, start, cells, seed, groups, beaconPool, beacons, limit: integer(input.limit, 8, 120, '比赛时限') };
}
