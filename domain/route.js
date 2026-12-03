import { moves, cost, key } from './terrain.js';
export function reachable(course, from, horizon = Infinity) {
    const available = [{ point: from, cost: 0, first: null }], best = new Map([[key(from), available[0]]]);
    while (available.length) {
        available.sort((a, b) => a.cost - b.cost);
        const path = available.shift();
        if (path !== best.get(key(path.point)))
            continue;
        for (const next of moves(course, path.point)) {
            const ticks = path.cost + cost(course, next), id = key(next);
            if (ticks > horizon || ticks >= (best.get(id)?.cost ?? Infinity))
                continue;
            const improved = { point: next, cost: ticks, first: path.first ?? next };
            available.push(improved);
            best.set(id, improved);
        }
    }
    return best;
}
