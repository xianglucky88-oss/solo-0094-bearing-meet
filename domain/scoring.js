import { totalOutstanding } from './wager.js';

export function scores(runners, settled = false) {
    const first = new Map();
    for (const runner of runners)
        for (const find of runner.finds)
            first.set(find.id, Math.min(first.get(find.id) ?? Infinity, find.tick));
    return runners.map(r => {
        const early = r.finds.filter(f => f.tick === first.get(f.id)).length;
        const base = 3 * r.finds.length + 2 * early;
        // 终场扣未退押分，可负分；进行中押记先不结算。
        const penalty = settled ? totalOutstanding(r) : 0;
        return { finds: r.finds.length, early, staked: r.wager ? totalOutstanding(r) : 0, points: base - penalty };
    });
}
