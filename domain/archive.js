import { jsonFile } from './format.js';
import { candidates } from './evidence.js';

const ARCHIVE_KIND = 'bearing-meet-tournament-archive';
const SHARE_KIND = 'bearing-meet-public-record';

function pointArray(point) {
    return Array.isArray(point) ? point.map(Number) : String(point).split(',').map(Number);
}

function cellList(values) {
    return [...(values ?? [])].map(value => Array.isArray(value) ? pointArray(value) : value.split(',').map(Number));
}

function runnerEvidence(runner) {
    return structuredClone({
        point: runner.point,
        tick: runner.tick,
        finds: runner.finds ?? [],
        readings: runner.readings ?? [],
        groupRecords: runner.groupRecords ?? [],
        rejected: runner.rejected ?? [],
        events: runner.events ?? [],
    });
}

export function publicRecord(state, seat = 'player') {
    const runner = state[seat] ?? state.player;
    const field = state.field;
    return {
        version: 1,
        kind: SHARE_KIND,
        seat,
        field: {
            size: field.size,
            limit: field.limit,
            start: field.start.map(point => point.slice()),
            blocked: cellList(field.blocked),
            rough: cellList(field.rough),
            groups: (field.groups ?? []).map(group => ({
                id: group.id,
                members: [...group.members],
                phases: { ...group.phases },
            })),
        },
        evidence: runnerEvidence(runner),
        actions: structuredClone(state.log ?? []),
        candidates: Object.fromEntries(field.beacons.map(beacon => [
            beacon.id,
            candidates(field, runner, beacon.id).map(point => point.slice()),
        ])),
    };
}

export function publicShareFile(state, seat = 'player') {
    return jsonFile('bearing-meet-public-share', publicRecord(state, seat), '下载本席公开记录');
}

export function tournamentArchive(state) {
    const source = state.source ?? {};
    return {
        ...structuredClone(source),
        version: 1,
        kind: ARCHIVE_KIND,
        replay: structuredClone(state.log ?? []),
        seats: {
            player: runnerEvidence(state.player),
            bot: runnerEvidence(state.bot),
        },
    };
}

export function tournamentArchiveFile(state) {
    return jsonFile('bearing-meet-tournament-archive', tournamentArchive(state), '下载赛务存档');
}

export function isTournamentArchive(input) {
    return Boolean(input && (input.kind === ARCHIVE_KIND || input.tournamentArchive === true));
}
