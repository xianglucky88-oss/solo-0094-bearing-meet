export function scores(runners) {
    const first = new Map();
    for (const runner of runners)
        for (const find of runner.finds)
            first.set(find.id, Math.min(first.get(find.id) ?? Infinity, find.tick));
    return runners.map(r => {
        const early = r.finds.filter(f => f.tick === first.get(f.id)).length;
        return { finds: r.finds.length, early, points: 3 * r.finds.length + 2 * early };
    });
}
