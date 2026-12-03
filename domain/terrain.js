export const key = ([x, y]) => `${x},${y}`;
export const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const distance = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
export function grid(size) { return Array.from({ length: size * size }, (_, i) => [i % size, Math.floor(i / size)]); }
export function walkable(course, point) { return point.every(v => v >= 0 && v < course.size) && !course.blocked.has(key(point)); }
export function moves(course, point) { return directions.map(([x, y]) => [point[0] + x, point[1] + y]).filter(p => walkable(course, p)); }
export const cost = (course, point) => course.rough.has(key(point)) ? 2 : 1;
