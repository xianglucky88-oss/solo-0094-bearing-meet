import { integer, requireThat, sequence } from './guard.js';
import { key, walkable, distance } from './terrain.js';

// 巡回信标：沿公开环线逐站停靠，每站停整数刻且至少两刻。
// 种子决定第 0 刻所在起始站（相位）；路线与节拍公开，相位在确认成功前隐藏。
export function buildTour(field, input) {
    const raw = input.tour;
    if (raw === undefined || raw === null)
        return null;
    requireThat(raw && typeof raw === 'object', '巡回路线须为对象。');
    const routePoints = sequence(raw.route, 4, field.size * field.size, '巡回路线').map((point, index) => {
        sequence(point, 2, 2, `巡回站点 ${index}`);
        point.forEach(v => integer(v, 0, field.size - 1, `巡回站点 ${index}`));
        requireThat(walkable(field, point), `巡回站点 ${index} 不是开放格。`);
        return point.slice();
    });
    const unique = new Set(routePoints.map(key));
    requireThat(unique.size === routePoints.length, '巡回路线各站须互异。');
    for (let i = 0; i < routePoints.length; i++) {
        const here = routePoints[i], there = routePoints[(i + 1) % routePoints.length];
        requireThat(distance(here, there) === 1, '巡回路线相邻站（含首尾）须共边。');
    }
    const dwells = sequence(raw.dwells, routePoints.length, routePoints.length, '巡回停靠刻数')
        .map((value, index) => integer(value, 2, 60, `巡回站点 ${index} 停靠刻数`));
    // 与场地布设共用种子流：在固定台布设完成后再抽出相位，保证可重放。
    // tour.phase 仅用于验收/测试时固定起始站；正式素材缺省，由种子决定。
    const startPhase = Number.isInteger(raw.phase)
        ? integer(raw.phase, 0, routePoints.length - 1, '巡回台起始站')
        : field.random(routePoints.length);
    const offset = integer(raw.offset ?? 0, 0, 5, '巡回台发射相位');
    const cycle = dwells.reduce((sum, value) => sum + value, 0);
    const starts = cumulativeStarts(dwells);
    return {
        kind: 'tour',
        id: 'T',
        route: routePoints,
        dwells,
        cycle,
        starts,
        phase: startPhase,
        offset,
    };
}

export function cumulativeStarts(dwells) {
    const starts = [0];
    for (const dwell of dwells)
        starts.push(starts.at(-1) + dwell);
    return starts;
}

// 给定起始站假设 phase，求第 tick 刻起步时的实位。
// 站满先换站再受理当刻动作，因此每站占用 [起始刻, 起始刻+停靠刻数)。
export function tourPointAt(tour, phase, tick) {
    const local = ((tick + tour.cycle) % tour.cycle);
    const shifted = (local + tour.starts[phase]) % tour.cycle;
    let index = 0;
    while (index < tour.route.length - 1 && shifted >= tour.starts[index + 1])
        index++;
    return tour.route[index];
}

// 真实相位下的当前实位。
export const tourPoint = (tour, tick) => tourPointAt(tour, tour.phase, tick);

// 发射窗口内按起步切实位出方位；静默窗没有读数。
export function tourEmitting(tour, tick) {
    return (tick + 6 - tour.offset) % 6 < 2;
}

// 确认耗时一刻；整段停在同格即成功，完成刻恰好发车也算中。
// 判定只需起步刻（确认发起刻）位于该假设的目标站停靠区间内。
export function tourConfirmHits(tour, phase, cellKey, startTick) {
    return key(tourPointAt(tour, phase, startTick)) === cellKey;
}

// 与当前刻显示、全部历史读数和失败确认相容的起始站（相位）。
export function survivingPhases(tour, runner) {
    const readings = runner.readings.filter(r => r.id === tour.id);
    const failures = runner.rejected.filter(r => r.id === tour.id);
    return tour.route.map((_, phase) => phase).filter(phase =>
        readings.every(reading => key(tourPointAt(tour, phase, reading.tick)) === key(reading.actualPoint)) &&
        failures.every(failure => !tourConfirmHits(tour, phase, key(failure.point), failure.tick)));
}
