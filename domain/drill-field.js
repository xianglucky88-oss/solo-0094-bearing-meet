import { integer, requireThat, sequence, revision } from './guard.js';
import { grid, key } from './terrain.js';

const seatIds = ['A', 'B'];
const seatNames = { A: '甲席', B: '乙席' };

// 双席演练场地：开格台面（一拍可迁至网格内任意合法格、可同格、无慢行），
// 台面具正负整数力臂，两席各带正整数负重，力矩绝对值不超过上限才稳。
export function drillField(input) {
    revision(input);
    const size = integer(input.size, 3, 12, '演练网格边长');
    const inBounds = point => point.every(v => Number.isInteger(v) && v >= 0 && v < size);

    const blocked = new Set(sequence(input.blocked ?? [], 0, size * size, '封闭地块')
        .map(point => {
            sequence(point, 2, 2, '封闭地块');
            requireThat(inBounds(point), '封闭地块坐标越界。');
            return key(point);
        }));
    const open = grid(size).filter(p => !blocked.has(key(p)));

    const start = [0, 0];
    requireThat(inBounds(start) && !blocked.has(key(start)), '岸起点须为网格内开放格。');

    const arms = new Map();
    for (const cell of sequence(input.platform ?? [], 1, size * size, '力臂台面')) {
        sequence(cell.point, 2, 2, '台面格');
        requireThat(inBounds(cell.point) && !blocked.has(key(cell.point)), '台面格须为网格内开放格。');
        const id = key(cell.point);
        requireThat(!arms.has(id), '台面格不可重复标注力臂。');
        integer(cell.arm, -99, 99, '力臂');
        requireThat(cell.arm !== 0, '力臂须为正负整数（非零）。');
        arms.set(id, cell.arm);
    }

    const loads = {};
    for (const id of seatIds) {
        loads[id] = integer(input.loads?.[id], 1, 999, `${seatNames[id]}负重`);
    }

    const torqueLimit = integer(input.torqueLimit, 0, 9999, '力矩绝对值上限');

    // 六刻发射沿用原排班：offset 决定每 6 拍中前 2 拍发射。
    const beacons = sequence(input.beacons ?? [], 1, 8, '信标').map((raw, index) => {
        requireThat(typeof raw.id === 'string' && raw.id.length === 1, '信标须带单字符台号。');
        sequence(raw.point, 2, 2, '信标坐标');
        requireThat(inBounds(raw.point) && arms.has(key(raw.point)), '信标须布设在台面格上。');
        const offset = integer(raw.offset ?? index * 2, 0, 5, '发射偏移');
        return { id: raw.id, point: raw.point.slice(), offset };
    });
    const seenIds = new Set();
    for (const b of beacons) {
        requireThat(!seenIds.has(b.id), '信标台号不可重复。');
        seenIds.add(b.id);
    }

    const required = sequence(input.required ?? [], 1, 12, '必需取证').map(raw => {
        requireThat(['listen', 'confirm'].includes(raw.kind), '必需取证须为监听或确认。');
        requireThat(beacons.some(b => b.id === raw.beacon), '必需取证的信标不存在。');
        requireThat(seatIds.includes(raw.seat), '必需取证须指定甲席 A 或乙席 B。');
        sequence(raw.ticks, 1, 6, '许可拍');
        raw.ticks.forEach(t => integer(t, 0, 5, '许可拍'));
        requireThat(new Set(raw.ticks).size === raw.ticks.length, '同一必需项的许可拍不可重复。');
        return { key: `${raw.kind}:${raw.beacon}:${raw.seat}`, kind: raw.kind, beacon: raw.beacon, seat: raw.seat, ticks: [...raw.ticks].sort((a, b) => a - b) };
    });
    const requiredKeys = new Set();
    for (const item of required) {
        requireThat(!requiredKeys.has(item.key), '必需取证项（动作/信标/席别）不可重复。');
        requiredKeys.add(item.key);
    }

    return {
        kind: 'drill',
        size, blocked, open, start, arms, loads, torqueLimit,
        beacons, required,
        horizon: 6,
        armAt: point => arms.get(key(point)) ?? 0,
        isPlatform: point => arms.has(key(point)),
        beacon: id => beacons.find(b => b.id === id),
    };
}

export { seatIds, seatNames };
