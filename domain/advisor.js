import { reachable } from './route.js';
import { key } from './terrain.js';
import { sector, supports } from './bearing.js';
import { emitting } from './signals.js';
import { candidates } from './evidence.js';
import { outstanding, orderDeadline, refundable } from './wager.js';

// 从 from 出发，在不晚于 deadline 完成刻的前提下，最早能在 point 收到该台发射的完成刻。
export function earliestListenTick(field, from, point, beacon, deadline, minTick = 0) {
    const paths = reachable(field, from, deadline);
    const path = paths.get(key(point));
    if (!path)
        return null;
    for (let tick = Math.max(path.cost, minTick); tick <= deadline; tick++)
        if (emitting(beacon, tick))
            return tick;
    return null;
}

// 给定一组候选与一条假设读数，返回读数后仍相容的候选（只读本席可见证据）。
function applyReading(field, runner, id, cells, reading) {
    return cells.filter(p => supports(reading, p));
}

// 某台固定台位 point 在 tick、at 处可能产生的名义读数（含允许的方位误差）。
function possibleReadingsAt(field, beacon, at, tick, point) {
    const actual = sector(at, point);
    if (actual === 8)
        return [{ id: beacon.id, at, sector: 8, spread: 0, tick }];
    const noise = ((field.seed + tick + beacon.offset + at[0]) % 3) - 1;
    const nominal = (actual + 8 + noise) % 8;
    return [{ id: beacon.id, at, sector: nominal, spread: 1, tick }];
}

// 对每个相容固定台位允许的名义读数分组（同名义扇区视为同一可观测分支）。
function branches(field, beacon, at, tick, cells) {
    const groups = new Map();
    for (const point of cells) {
        for (const reading of possibleReadingsAt(field, beacon, at, tick, point)) {
            if (!groups.has(reading.sector))
                groups.set(reading.sector, { reading });
        }
    }
    return [...groups.values()];
}

// 评估在 point1 第一听（完成刻 tick1）能否对全部相容台位保证按时退分。
export function evaluate(field, runner, beacon, cells, deadline, point1, tick1, maxRefunds) {
    const groups = branches(field, beacon, point1, tick1, cells);
    let worstTick = 0;
    let worstLeft = 0;
    const second = [];
    for (const group of groups) {
        const narrowed1 = applyReading(field, runner, beacon.id, cells, group.reading);
        const shrinks = narrowed1.length < cells.length;
        const refundTick = tick1;
        if (shrinks && maxRefunds > 0) {
            worstTick = Math.max(worstTick, refundTick);
            worstLeft = Math.max(worstLeft, narrowed1.length);
            continue;
        }
        // 第一听未缩小（或本次无退分额度），必须安排第二听；第二听可随第一听读数改地点。
        let best = null;
        for (const point2 of field.cells) {
            if (key(point2) === key(point1))
                continue;
            const tick2 = earliestListenTick(field, point1, point2, beacon, deadline, tick1 + 1);
            if (tick2 === null)
                continue;
            const subGroups = branches(field, beacon, point2, tick2, narrowed1);
            let ok = true;
            let subWorstLeft = 0;
            for (const sub of subGroups) {
                const narrowed2 = applyReading(field, runner, beacon.id, narrowed1, sub.reading);
                if (!(narrowed2.length < narrowed1.length && maxRefunds > 0)) {
                    ok = false;
                    break;
                }
                subWorstLeft = Math.max(subWorstLeft, narrowed2.length);
            }
            if (!ok)
                continue;
            const candidate = { point: point2, tick: tick2, left: subWorstLeft };
            if (!best || candidate.tick < best.tick || (candidate.tick === best.tick && candidate.left < best.left))
                best = candidate;
        }
        if (!best)
            return null;
        second.push({ after: group.reading.sector, ...best });
        worstTick = Math.max(worstTick, best.tick);
        worstLeft = Math.max(worstLeft, best.left);
    }
    return { point1, tick1, worstTick, worstLeft, second };
}

// 为一台有未退押分的台位安排至多两次补听；返回保证计划，无保证返回 null。
export function planFor(field, runner, id) {
    const beacon = field.beacons.find(b => b.id === id);
    if (!beacon || runner.finds.some(f => f.id === id) || outstanding(runner, id) <= 0)
        return null;
    const cells = candidates(field, runner, id);
    if (cells.length <= 1)
        return null;
    const deadline = orderDeadline(field, id, runner.tick);
    const reach = reachable(field, runner.point, deadline);
    const budget = refundable(field, runner, id);
    const plans = [];
    for (const point1 of field.cells) {
        const tick1 = earliestListenTick(field, runner.point, point1, beacon, deadline, runner.tick);
        if (tick1 === null || !reach.has(key(point1)))
            continue;
        const plan = evaluate(field, runner, beacon, cells, deadline, point1, tick1, budget);
        if (plan)
            plans.push({ id, ...plan, deadline, candidates: cells.length });
    }
    if (!plans.length)
        return null;
    // 先比最晚退分刻，再比退分时最多可能剩余台位数，均取较小；平手按台号、第一听地点行列。
    plans.sort((a, b) => a.worstTick - b.worstTick || a.worstLeft - b.worstLeft
        || a.id.localeCompare(b.id) || a.point1[1] - b.point1[1] || a.point1[0] - b.point1[0]);
    return plans[0];
}

// 电脑在还有合理台位时的补听建议：逐台求保证计划，取排序最优；无保证则由调用方回退原寻台。
export function advise(field, runner) {
    const plans = field.beacons.map(b => planFor(field, runner, b.id)).filter(Boolean);
    if (!plans.length)
        return { guaranteed: false };
    plans.sort((a, b) => a.worstTick - b.worstTick || a.worstLeft - b.worstLeft
        || a.id.localeCompare(b.id) || a.point1[1] - b.point1[1] || a.point1[0] - b.point1[0]);
    return { guaranteed: true, plan: plans[0], all: plans };
}

// 把保证计划的下一步翻译成可直接执行的合法动作。
export function nextAction(field, runner, plan) {
    if (key(runner.point) === key(plan.point1) && emitting(field.beacons.find(b => b.id === plan.id), runner.tick))
        return { kind: 'listen', id: plan.id };
    const paths = reachable(field, runner.point, field.limit - runner.tick);
    const path = paths.get(key(plan.point1));
    if (path && path.first)
        return { kind: 'move', point: path.first };
    return { kind: 'listen', id: plan.id };
}
