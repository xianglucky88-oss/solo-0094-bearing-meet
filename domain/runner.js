import { describe } from './actions.js';
import { sector } from './bearing.js';
import { emitting } from './signals.js';
import { tourEmitting, tourPoint, tourConfirmHits } from './tour.js';
import { key } from './terrain.js';
export const createRunner = point => ({ point, tick: 0, finds: [], readings: [], rejected: [], events: [] });
export function act(course, runner, action) {
    const { cost, beacon } = describe(course, runner, action);
    if (runner.tick + cost > course.limit)
        throw new Error('这项行动会超过比赛时限。');
    const next = { ...runner, tick: runner.tick + cost };
    let outcome = '完成';
    if (action.kind === 'move')
        next.point = action.point.slice();
    if (action.kind === 'listen') {
        const onAir = beacon.kind === 'tour' ? tourEmitting(beacon, runner.tick) : emitting(beacon, runner.tick);
        outcome = onAir ? '收到方位' : '发射窗口关闭';
        if (onAir) {
            const source = beacon.kind === 'tour' ? tourPoint(beacon, runner.tick) : beacon.point;
            const actual = sector(runner.point, source), spread = actual === 8 ? 0 : 1;
            const nominal = actual === 8 ? 8 : (actual + 8 + ((course.seed + runner.tick + beacon.offset + runner.point[0]) % 3) - 1) % 8;
            next.readings = [...runner.readings, { id: beacon.id, at: runner.point, sector: nominal, spread, tick: runner.tick, actualPoint: source.slice() }];
        }
    }
    if (action.kind === 'confirm') {
        const hit = beacon.kind === 'tour'
            ? tourConfirmHits(beacon, beacon.phase, key(runner.point), runner.tick)
            : key(runner.point) === key(beacon.point);
        outcome = hit ? '确认成功' : '台号不在此格';
        if (hit)
            // 凭证留在验中格，按完成刻判首证，凭证不跟车。
            next.finds = [...runner.finds, { id: beacon.id, point: runner.point.slice(), tick: next.tick }];
        else
            // 记录发起刻，供失败确认反推可验中而被排除的起始站。
            next.rejected = [...runner.rejected, { id: beacon.id, point: runner.point.slice(), tick: runner.tick }];
    }
    next.events = [...runner.events, { tick: next.tick, kind: action.kind, id: action.id ?? '', point: next.point.slice(), outcome }];
    return next;
}
