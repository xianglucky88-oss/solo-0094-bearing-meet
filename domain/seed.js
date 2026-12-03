export function generator(seed) {
    let state = seed >>> 0;
    return max => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        return Math.floor(state / 4294967296 * max);
    };
}
