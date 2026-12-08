export const sample = () => ({
    version: 1,
    seed: 73,
    size: 9,
    limit: 30,
    rough: [[2, 3], [2, 4], [3, 4], [5, 3], [5, 4], [6, 4]],
    blocked: [[4, 3], [4, 4], [4, 5]],
    zones: [
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[8, 8], [7, 8], [8, 7], [7, 7]],
    ],
    replay: [],
});
export const sampleMeet = () => sample();
