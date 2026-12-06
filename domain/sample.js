export const sample = () => ({ version: 1, seed: 73, size: 9, limit: 30, rough: [[2, 3], [2, 4], [3, 4], [5, 3], [5, 4], [6, 4]], blocked: [[4, 3], [4, 4], [4, 5]], replay: [] });

export const cofreqSample = () => ({
    version: 1,
    seed: 6,
    size: 5,
    limit: 18,
    rough: [],
    blocked: [],
    groups: [{
        id: 'G1',
        members: ['A', 'B', 'C'],
        phases: { A: 0, B: 1, C: 4 },
    }],
    replay: [],
});
