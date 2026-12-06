import { describe } from './actions.js';
import { sector } from './bearing.js';
import { emitting } from './signals.js';
import { key } from './terrain.js';
import { createGroupRecord, isGroupListenAction } from './cofreq.js';
export const createRunner = point => ({ point, tick: 0, finds: [], readings: [], groupRecords: [], rejected: [], events: [] });
export function act(course, runner, action) {
    const { cost, beacon, group } = describe(course, runner, action);
    if (runner.tick + cost > course.limit)
        throw new Error('这项行动会超过比赛时限。');
    const next = { ...runner, tick: runner.tick + cost };
    let outcome = '完成';
    let groupRecord = null;
    if (action.kind === 'move')
        next.point = action.point.slice();
    if (action.kind === 'listen' && !isGroupListenAction(action)) {
        outcome = emitting(beacon, runner.tick) ? '收到方位' : '发射窗口关闭';
        if (emitting(beacon, runner.tick)) {
            const actual = sector(runner.point, beacon.point), spread = actual === 8 ? 0 : 1;
            const nominal = actual === 8 ? 8 : (actual + 8 + ((course.seed + runner.tick + beacon.offset + runner.point[0]) % 3) - 1) % 8;
            next.readings = [...runner.readings, { id: beacon.id, at: runner.point, sector: nominal, spread, tick: runner.tick }];
        }
    }
    if (isGroupListenAction(action)) {
        groupRecord = createGroupRecord(course, runner, group, runner.tick);
        next.groupRecords = [...(runner.groupRecords ?? []), groupRecord];
        outcome = groupRecord.bearings.length
            ? `组听收到 ${groupRecord.bearings.length} 条无台号方位（可播：${groupRecord.active.join('、') || '无'}）`
            : '组听时没有正在发射且本席未确认的台号';
    }
    if (action.kind === 'confirm') {
        const hit = key(runner.point) === key(beacon.point);
        outcome = hit ? '确认成功' : '台号不在此格';
        if (hit)
            next.finds = [...runner.finds, { id: beacon.id, point: runner.point, tick: next.tick }];
        else
            next.rejected = [...runner.rejected, { id: beacon.id, point: runner.point }];
    }
    next.events = [...runner.events, {
        tick: next.tick,
        kind: isGroupListenAction(action) ? 'listenGroup' : action.kind,
        id: action.id ?? '',
        group: group?.id ?? '',
        point: next.point,
        outcome,
        ...(groupRecord ? {
            recordTick: groupRecord.tick,
            active: groupRecord.active,
            bearingCount: groupRecord.bearings.length,
        } : {}),
    }];
    return next;
}
