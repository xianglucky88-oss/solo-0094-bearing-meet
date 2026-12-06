import { observedBearing, supports } from './bearing.js';
import { emitting } from './signals.js';
import { key } from './terrain.js';
import { requireThat } from './guard.js';

export const GROUP_LISTEN_KINDS = new Set([
    'listenGroup',
    'groupListen',
    'listen-group',
    'group-listen',
    'cofreqListen',
]);

export function isGroupListenAction(action) {
    return Boolean(action && (GROUP_LISTEN_KINDS.has(action.kind) || (action.kind === 'listen' && (action.group ?? action.groupId ?? action.groupID))));
}

export function groupActionId(action) {
    return action.group ?? action.groupId ?? action.groupID;
}

export function findGroup(course, id) {
    const groups = course.groups ?? [];
    if (id === undefined || id === null)
        return groups.length === 1 ? groups[0] : undefined;
    return groups.find(group => group.id === id)
        ?? groups.find(group => group.members.includes(id));
}

export function resolveGroup(course, action) {
    const group = findGroup(course, groupActionId(action));
    requireThat(group, '找不到对应的监听组。');
    return group;
}

export function activeGroupStations(course, group, runner, tick) {
    return group.members
        .map(id => course.beacons.find(beacon => beacon.id === id))
        .filter(Boolean)
        .filter(beacon => emitting(beacon, tick) && !runner.finds.some(find => find.id === beacon.id));
}

export function createGroupRecord(course, runner, group, tick = runner.tick) {
    const at = runner.point.slice();
    const active = activeGroupStations(course, group, runner, tick);
    const bearings = active
        .map(beacon => observedBearing(course, beacon, at, tick))
        .sort((a, b) => a.sector - b.sector || a.error - b.error);
    return {
        kind: 'group',
        groupId: group.id,
        tick,
        at,
        active: active.map(beacon => beacon.id),
        bearings,
    };
}

function domainCells(course) {
    if (Array.isArray(course.beaconPool) && course.beaconPool.length)
        return course.beaconPool.map(point => Array.isArray(point) ? point.slice() : point.split(',').map(Number));
    return course.cells
        .filter(point => !course.rough?.has(key(point)) && !course.start?.some(start => key(start) === key(point)))
        .map(point => point.slice());
}

function evidenceByMember(runner, members) {
    const memberSet = new Set(members);
    const evidence = new Map(members.map(id => [id, {
        named: [],
        confirmed: null,
        rejected: new Set(),
    }]));
    for (const find of runner.finds ?? [])
        if (memberSet.has(find.id))
            evidence.get(find.id).confirmed = key(find.point);
    for (const reading of runner.readings ?? [])
        if (memberSet.has(reading.id))
            evidence.get(reading.id).named.push(reading);
    for (const rejected of runner.rejected ?? [])
        if (memberSet.has(rejected.id))
            evidence.get(rejected.id).rejected.add(key(rejected.point));
    return evidence;
}

function recordBearings(record) {
    return record.bearings ?? record.readings ?? [];
}

function recordActiveIds(record) {
    return record.active ?? record.activeIds ?? record.transmitting ?? [];
}

function* injectiveAssignments(items, count) {
    if (count === 0) {
        yield [];
        return;
    }
    for (let i = 0; i < items.length; i++) {
        const rest = [...items.slice(0, i), ...items.slice(i + 1)];
        for (const tail of injectiveAssignments(rest, count - 1))
            yield [items[i], ...tail];
    }
}

function bearingsExplained(record, positions) {
    const bearings = recordBearings(record);
    const activeIds = recordActiveIds(record).filter(id => positions.has(id));
    if (bearings.length > activeIds.length)
        return false;
    for (const assignment of injectiveAssignments(activeIds, bearings.length)) {
        const explained = bearings.every((bearing, index) => {
            const stationId = assignment[index];
            const point = positions.get(stationId);
            return Boolean(point) && supports({ ...bearing, at: bearing.at ?? record.at }, point);
        });
        if (explained)
            return true;
    }
    return false;
}

function recordsExplained(records, positions) {
    return records.every(record => bearingsExplained(record, positions));
}

const candidateCache = new WeakMap();

export function groupCandidateMap(course, runner, group) {
    let cacheByCourse = candidateCache.get(runner);
    if (!cacheByCourse) {
        cacheByCourse = new WeakMap();
        candidateCache.set(runner, cacheByCourse);
    }
    let cacheByGroup = cacheByCourse.get(course);
    if (!cacheByGroup) {
        cacheByGroup = new Map();
        cacheByCourse.set(course, cacheByGroup);
    }
    if (cacheByGroup.has(group.id))
        return cacheByGroup.get(group.id);

    const members = [...group.members];
    const cells = domainCells(course);
    const evidence = evidenceByMember(runner, members);
    const records = (runner.groupRecords ?? [])
        .filter(record => record.groupId === group.id || record.group?.id === group.id);
    const positions = new Map();
    const feasibleKeys = new Map(members.map(id => [id, new Set()]));

    const baseAllowed = (id, point) => {
        const item = evidence.get(id);
        const cellKey = key(point);
        if (item.confirmed && item.confirmed !== cellKey)
            return false;
        if (item.rejected.has(cellKey))
            return false;
        return item.named.every(reading => supports(reading, point));
    };

    const enumerate = (index) => {
        if (index === members.length) {
            if (recordsExplained(records, positions))
                for (const id of members)
                    feasibleKeys.get(id).add(key(positions.get(id)));
            return;
        }
        const id = members[index];
        for (const point of cells) {
            const cellKey = key(point);
            if ([...positions.values()].some(used => key(used) === cellKey))
                continue;
            if (!baseAllowed(id, point))
                continue;
            positions.set(id, point);
            enumerate(index + 1);
            positions.delete(id);
        }
    };
    enumerate(0);

    const result = new Map(members.map(id => [
        id,
        cells.filter(point => feasibleKeys.get(id).has(key(point))),
    ]));
    cacheByGroup.set(group.id, result);
    return result;
}

export function groupCandidates(course, runner, id) {
    const group = findGroup(course, id);
    if (!group)
        return null;
    return groupCandidateMap(course, runner, group).get(id) ?? [];
}
