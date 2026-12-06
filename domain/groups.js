import { integer, requireThat } from './guard.js';

export const STATION_IDS = ['A', 'B', 'C'];

function memberList(raw) {
    let members = raw.members ?? raw.beacons ?? raw.stations ?? raw.ids ?? raw.tags ?? raw;
    if (typeof members === 'string')
        members = members.split(/[,，\s]+/).filter(Boolean);
    requireThat(Array.isArray(members), '监听组须包含台号数组。');
    const unique = [...new Set(members.map(String))];
    requireThat(unique.length >= 1 && unique.length <= STATION_IDS.length, '监听组须包含 1–3 个台号。');
    return unique;
}

function phaseValue(value, member) {
    const phase = Number.isInteger(value) ? value : Number(value);
    return integer(phase, 0, 5, `台号 ${member} 的发射相位`);
}

function phasesFor(raw, members, index) {
    const source = raw.phases ?? raw.phase ?? raw.offsets ?? raw.offset;
    if (source === undefined || source === null) {
        return Object.fromEntries(members.map(member => [member, STATION_IDS.indexOf(member) * 2]));
    }
    if (Array.isArray(source)) {
        const aligned = source.length === members.length
            ? source
            : members.map(member => source[STATION_IDS.indexOf(member)]);
        requireThat(aligned.every(value => value !== undefined), '相位数组须覆盖组内全部台号。');
        return Object.fromEntries(members.map((member, i) => [member, phaseValue(aligned[i], member)]));
    }
    if (typeof source === 'object') {
        return Object.fromEntries(members.map(member => {
            const value = source[member] ?? source[member.toLowerCase()];
            requireThat(value !== undefined, `缺少台号 ${member} 的相位。`);
            return [member, phaseValue(value, member)];
        }));
    }
    return Object.fromEntries(members.map(member => [member, phaseValue(source, member)]));
}

export function normalizeGroups(input = {}) {
    let rawGroups = input.groups ?? input.listenGroups ?? input.monitorGroups ?? input.watchGroups ?? input.workOrders;
    if (rawGroups === undefined && (input.group ?? input.listenGroup ?? input.groupId !== undefined)) {
        rawGroups = [{
            id: input.groupId ?? input.groupID ?? 'G1',
            members: input.group ?? input.listenGroup ?? STATION_IDS,
            phases: input.phases ?? input.phase,
        }];
    }
    if (rawGroups === undefined || rawGroups === null)
        return [];
    requireThat(Array.isArray(rawGroups), '监听组定义须为数组。');
    const used = new Set();
    return rawGroups.map((raw, index) => {
        requireThat(raw && typeof raw === 'object', '监听组定义无效。');
        const id = String(raw.id ?? raw.groupId ?? raw.name ?? `G${index + 1}`);
        const members = memberList(raw);
        for (const member of members) {
            requireThat(STATION_IDS.includes(member), `未知台号 ${member}。`);
            requireThat(!used.has(member), `台号 ${member} 不能同时属于多个监听组。`);
            used.add(member);
        }
        const phases = phasesFor(raw, members, index);
        return { id, members, phases };
    });
}

export function applyGroupSchedule(beacons, groups, input = {}) {
    const groupByStation = new Map();
    const phaseByStation = new Map();
    for (const group of groups)
        for (const member of group.members) {
            groupByStation.set(member, group.id);
            phaseByStation.set(member, group.phases[member]);
        }
    const topPhases = input.phases ?? input.phase;
    const topMap = new Map();
    if (Array.isArray(topPhases))
        STATION_IDS.forEach((id, i) => topMap.set(id, topPhases[i]));
    else if (topPhases && typeof topPhases === 'object')
        for (const id of STATION_IDS)
            if (topPhases[id] !== undefined) topMap.set(id, topPhases[id]);
    return beacons.map((beacon, index) => {
        const phase = phaseByStation.get(beacon.id) ?? topMap.get(beacon.id) ?? beacon.offset ?? index * 2;
        return { ...beacon, phase, offset: phase, group: groupByStation.get(beacon.id) ?? null };
    });
}
