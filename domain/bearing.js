export function sector(at, point) {
    const dx = point[0] - at[0], dy = point[1] - at[1];
    if (!dx && !dy)
        return 8;
    return (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8;
}
export function supports(reading, point) {
    const actual = sector(reading.at, point), nominal = reading.sector;
    return actual === 8 || nominal === 8 ? actual === nominal : Math.min(Math.abs(nominal - actual), 8 - Math.abs(nominal - actual)) <= reading.spread;
}
export function observedBearing(course, beacon, at, tick) {
    const actual = sector(at, beacon.point);
    if (actual === 8)
        return { sector: 8, spread: 0, error: 0 };
    const phase = beacon.phase ?? beacon.offset ?? 0;
    const error = ((course.seed + tick + phase + at[0]) % 3) - 1;
    return { sector: (actual + 8 + error) % 8, spread: 1, error };
}
export const sectorName = index => ['东', '东南', '南', '西南', '西', '西北', '北', '东北', '同格'][index];
