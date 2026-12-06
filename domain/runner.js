import { describe } from './actions.js';
import { sector } from './bearing.js';
import { emitting } from './signals.js';
import { key } from './terrain.js';
import { candidates } from './evidence.js';
import { stake, refund, rejectedAt, refundable } from './wager.js';

export const createRunner = point => ({ point, tick: 0, finds: [], readings: [], rejected: [], events: [], wager: {} });

export function act(course, runner, action) {
    const { cost, beacon } = describe(course, runner, action);
    // 退分前再次确认：同台同格已被排除的误验不受理，且不消耗任何刻。
    if (action.kind === 'confirm' && rejectedAt(runner, beacon.id, runner.point))
        throw new Error('该格已被排除，同台同格确认不受理。');
    if (runner.tick + cost > course.limit)
        throw new Error('这项行动会超过比赛时限。');
    const next = { ...runner, tick: runner.tick + cost };
    let outcome = '完成';
    if (action.kind === 'move')
        next.point = action.point.slice();
    if (action.kind === 'listen') {
        if (emitting(beacon, runner.tick)) {
            const actual = sector(runner.point, beacon.point), spread = actual === 8 ? 0 : 1;
            const nominal = actual === 8 ? 8 : (actual + 8 + ((course.seed + runner.tick + beacon.offset + runner.point[0]) % 3) - 1) % 8;
            const reading = { id: beacon.id, at: runner.point.slice(), sector: nominal, spread, tick: runner.tick };
            next.readings = [...runner.readings, reading];
            // 退分须凭本席一次同台有效听测实际缩小候选；听空、无新排除与别台读数不退分。
            const before = new Set(candidates(course, runner, beacon.id).map(key));
            const afterReadings = next.readings;
            const after = new Set(candidates(course, { ...next, readings: afterReadings }, beacon.id).map(key));
            const narrowed = after.size < before.size && [...after].every(k => before.has(k));
            const amount = narrowed ? refundable(course, runner, beacon.id) : 0;
            if (amount > 0) {
                next.wager = refund(runner.wager, beacon.id, runner.tick, amount);
                outcome = `收到方位·退分 ${amount}`;
            } else
                outcome = narrowed ? '收到方位' : '收到方位·未缩小候选';
        } else
            outcome = '发射窗口关闭';
    }
    if (action.kind === 'confirm') {
        const hit = key(runner.point) === key(beacon.point);
        outcome = hit ? '确认成功' : '台号不在此格·押分一分';
        if (hit)
            next.finds = [...runner.finds, { id: beacon.id, point: runner.point, tick: next.tick }];
        else {
            next.rejected = [...runner.rejected, { id: beacon.id, point: runner.point.slice() }];
            // 误报押分：误验耗一刻、排除该格并扣一分（先押记，终场结算未退部分）。
            next.wager = stake(runner.wager, beacon.id, next.tick);
        }
    }
    next.events = [...runner.events, { tick: next.tick, kind: action.kind, id: action.id ?? '', point: next.point, outcome }];
    return next;
}
