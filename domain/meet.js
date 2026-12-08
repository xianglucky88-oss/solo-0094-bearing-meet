import { integer, requireThat, revision, sequence } from './guard.js';
import { generator } from './seed.js';
import { grid, key, moves } from './terrain.js';
import { reachable } from './route.js';
import { createRunner } from './runner.js';
import { decide } from './opponent.js';
import { over, turn } from './match.js';

const TABLE_IDS = ['A', 'B', 'C'];
const ZONE_KEYS = ['zones', 'startZones', 'startAreas', 'startingZones', 'startingAreas', '起跑区', '起跑区域'];

export const rotatePoint = (point, size) => [size - 1 - point[0], size - 1 - point[1]];
export const rotateKey = (id, size) => {
    const [x, y] = id.split(',').map(Number);
    return key(rotatePoint([x, y], size));
};

function asPoint(value, label) {
    const point = typeof value === 'string' ? value.split(',').map(part => Number(part.trim())) : value;
    requireThat(Array.isArray(point) && point.length === 2 && point.every(Number.isInteger), `${label}须为 [x,y] 整数坐标。`);
    return [point[0], point[1]];
}

function parseTerrain(input) {
    revision(input);
    const size = integer(input.size, 5, 15, '场地边长');
    const coordinateSet = (values, label) => {
        const list = sequence(values ?? [], 0, size * size, label).map(raw => {
            const point = asPoint(raw, label);
            integer(point[0], 0, size - 1, `${label}横坐标`);
            integer(point[1], 0, size - 1, `${label}纵坐标`);
            return point;
        });
        return { list, set: new Set(list.map(key)) };
    };
    const blocked = coordinateSet(input.blocked, '封闭地块');
    const rough = coordinateSet(input.rough, '慢行地块');
    requireThat([...rough.set].every(id => !blocked.set.has(id)), '慢行地块与封闭地块重叠。');
    const limit = integer(input.limit, 8, 120, '比赛时限');
    const seed = integer(input.seed, 0, 4294967295, '场次种子');
    const cells = grid(size).filter(point => !blocked.set.has(key(point)));
    const seen = new Set([key(cells[0])]), queue = [cells[0]];
    for (const point of queue)
        for (const next of moves({ size, blocked: blocked.set, rough: rough.set }, point))
            if (!seen.has(key(next))) {
                seen.add(key(next));
                queue.push(next);
            }
    requireThat(seen.size === cells.length && cells.length >= 9, '场地须为至少九格的连通区域。');
    return { size, blocked: blocked.set, rough: rough.set, blockedList: blocked.list, roughList: rough.list, cells, seed, limit };
}

function zoneRaw(input) {
    for (const name of ZONE_KEYS)
        if (input[name] !== undefined)
            return input[name];
    return undefined;
}

function parseZones(input, terrain) {
    let raw = zoneRaw(input);
    if (raw && !Array.isArray(raw) && Array.isArray(raw.cells))
        raw = raw.cells;
    requireThat(Array.isArray(raw) && raw.length === 2, '两轮换场赛须提供两个起跑区 zones: [[...], [...]]。');
    const zones = raw.map((zone, zoneIndex) => {
        const values = Array.isArray(zone) ? zone : zone?.cells ?? zone?.points ?? zone?.coordinates;
        const label = `第${zoneIndex + 1}起跑区`;
        requireThat(Array.isArray(values) && values.length > 0, `${label}须按清单列出至少一个可用开格。`);
        const list = values.map(rawPoint => {
            const point = asPoint(rawPoint, label);
            integer(point[0], 0, terrain.size - 1, `${label}横坐标`);
            integer(point[1], 0, terrain.size - 1, `${label}纵坐标`);
            requireThat(!terrain.blocked.has(key(point)), `${label}包含封闭格 ${point.join(',')}。`);
            return point;
        });
        const ids = list.map(key);
        requireThat(new Set(ids).size === ids.length, `${label}清单内坐标重复。`);
        return list;
    });
    const occupied = new Set();
    zones.forEach((zone, zoneIndex) => zone.forEach(point => {
        const id = key(point);
        requireThat(!occupied.has(id), `起跑区 ${zoneIndex + 1} 与另一区重叠于 ${point.join(',')}。`);
        occupied.add(id);
    }));
    return zones;
}

export function distanceCosts(field, from) {
    const reached = reachable(field, from);
    return new Map([...reached.values()].map(path => [key(path.point), path.cost]));
}

export function shortestMoveCost(field, from, to) {
    const cost = distanceCosts(field, from).get(key(to));
    requireThat(Number.isInteger(cost), `从 ${from.join(',')} 到 ${to.join(',')} 不可达。`);
    return cost;
}

export function selectOptimalStartPair(pairs) {
    // Pairs are generated in zone-one outer / zone-two inner list order.
    // Strict improvement keeps the earliest pair when objective values tie.
    return pairs.reduce((best, pair) => pair.worstGap < best.worstGap ? pair : best, pairs[0]);
}

export function evaluateStartPairs(field, zones, beacons) {
    const distances = zones.map(zone => zone.map(point => distanceCosts(field, point)));
    const pairs = [];
    zones[0].forEach((firstPoint, firstIndex) => {
        zones[1].forEach((secondPoint, secondIndex) => {
            const gaps = beacons.map((beacon, tableIndex) => {
                const firstCost = distances[0][firstIndex].get(key(beacon.point));
                const secondCost = distances[1][secondIndex].get(key(beacon.point));
                return {
                    id: beacon.id,
                    tableIndex,
                    firstCost,
                    secondCost,
                    gap: Math.abs(firstCost - secondCost),
                };
            });
            pairs.push({
                firstIndex,
                firstPoint: firstPoint.slice(),
                secondIndex,
                secondPoint: secondPoint.slice(),
                gaps,
                worstGap: Math.max(...gaps.map(gap => gap.gap)),
            });
        });
    });
    const selected = selectOptimalStartPair(pairs);
    const tied = pairs.filter(pair => pair.worstGap === selected.worstGap);
    return { pairs, selected, tied };
}

export function planTwoRoundMeet(input) {
    const terrain = parseTerrain(input);
    const zones = parseZones(input, terrain);
    const random = generator(terrain.seed);
    const reserved = new Set(zones.flat().map(key));
    // 台位沿用普通赛的布场约束：不落在两区开格和慢行格。
    const pool = terrain.cells.filter(point => !reserved.has(key(point)) && !terrain.rough.has(key(point)));
    requireThat(pool.length >= TABLE_IDS.length, '避开两区全部开格后，可布设台位不足三个。');
    const beacons = TABLE_IDS.map((id, index) => ({
        id,
        offset: index * 2,
        point: pool.splice(random(pool.length), 1)[0].slice(),
    }));
    const originalField = {
        ...terrain,
        blockedList: terrain.blockedList,
        roughList: terrain.roughList,
        zones: zones.map(zone => zone.map(point => point.slice())),
        beacons,
        start: [],
        frame: 'original',
    };
    const evaluation = evaluateStartPairs(originalField, zones, beacons);
    const firstStart = evaluation.selected.firstPoint.slice();
    const secondStart = evaluation.selected.secondPoint.slice();
    originalField.start = [firstStart, secondStart];

    const halfTurn = point => rotatePoint(point, terrain.size);
    const roundTwoBlocked = new Set([...terrain.blocked].map(id => rotateKey(id, terrain.size)));
    const roundTwoRough = new Set([...terrain.rough].map(id => rotateKey(id, terrain.size)));
    const roundTwoZones = zones.map(zone => zone.map(halfTurn));
    const roundTwoBeacons = beacons.map(beacon => ({ ...beacon, point: halfTurn(beacon.point).slice() }));
    const playerRoundTwoStart = halfTurn(secondStart);
    const botRoundTwoStart = halfTurn(firstStart);
    const roundTwoField = {
        size: terrain.size,
        seed: terrain.seed,
        limit: terrain.limit,
        blocked: roundTwoBlocked,
        rough: roundTwoRough,
        blockedList: [...roundTwoBlocked].map(id => id.split(',').map(Number)),
        roughList: [...roundTwoRough].map(id => id.split(',').map(Number)),
        cells: terrain.cells.map(point => halfTurn(point).slice()),
        zones: roundTwoZones,
        beacons: roundTwoBeacons,
        start: [playerRoundTwoStart, botRoundTwoStart],
        frame: 'half-turn',
    };

    const rounds = [
        {
            index: 1,
            label: '第一轮',
            frame: 'original',
            coordinateNote: '实际坐标即布场原坐标。',
            field: originalField,
            seats: [
                { seatIndex: 0, id: 'player', name: '玩家', zoneIndex: 0, listIndex: evaluation.selected.firstIndex, listedPoint: firstStart.slice(), start: firstStart.slice(), originalStart: firstStart.slice() },
                { seatIndex: 1, id: 'bot', name: '对手', zoneIndex: 1, listIndex: evaluation.selected.secondIndex, listedPoint: secondStart.slice(), start: secondStart.slice(), originalStart: secondStart.slice() },
            ],
            toOriginal: point => point.slice(),
        },
        {
            index: 2,
            label: '第二轮',
            frame: 'half-turn',
            coordinateNote: '先交换实体起点，再将全场半转；回看用逆半转回到布场原坐标。',
            field: roundTwoField,
            seats: [
                { seatIndex: 0, id: 'player', name: '玩家', zoneIndex: 1, listIndex: evaluation.selected.secondIndex, listedPoint: secondStart.slice(), start: playerRoundTwoStart.slice(), originalStart: secondStart.slice(), exchangedFromSeat: 1 },
                { seatIndex: 1, id: 'bot', name: '对手', zoneIndex: 0, listIndex: evaluation.selected.firstIndex, listedPoint: firstStart.slice(), start: botRoundTwoStart.slice(), originalStart: firstStart.slice(), exchangedFromSeat: 0 },
            ],
            toOriginal: point => rotatePoint(point, terrain.size),
        },
    ];

    return {
        version: 1,
        mode: 'two-round-exchange-meet',
        seed: terrain.seed,
        size: terrain.size,
        limit: terrain.limit,
        zones: zones.map(zone => zone.map(point => point.slice())),
        beacons,
        selection: {
            objective: 'minimize max over tables of |seat1 shortest cost - seat2 shortest cost|',
            tieBreak: 'row-major order of zone one list then zone two list',
            selected: evaluation.selected,
            tiedCount: evaluation.tied.length,
            tied: evaluation.tied,
            pairs: evaluation.pairs,
        },
        rounds,
    };
}

export function chooseStartCells(input) {
    const plan = planTwoRoundMeet(input);
    return {
        zoneOneStart: plan.selection.selected.firstPoint.slice(),
        zoneTwoStart: plan.selection.selected.secondPoint.slice(),
        selected: plan.selection.selected,
        plan,
    };
}

export function createMeetRoundState(roundConfig) {
    return {
        field: roundConfig.field,
        player: createRunner(roundConfig.seats[0].start),
        bot: createRunner(roundConfig.seats[1].start),
        log: [],
    };
}

export function runMeetRound(roundConfig, actions) {
    let state = createMeetRoundState(roundConfig);
    if (Array.isArray(actions)) {
        for (const action of actions)
            state = turn(state, action);
        return state;
    }
    let guard = 0;
    while (!over(state)) {
        const action = decide(roundConfig.field, state.player);
        state = turn(state, action);
        guard += 1;
        requireThat(guard < 10000, '两轮换场自动演练未能在有限步内结束。');
    }
    return state;
}

export function evaluateRoundProofs(roundConfig, state) {
    return roundConfig.field.beacons.map(beacon => {
        const proofs = roundConfig.seats.map(seat => {
            const runner = state[seat.id];
            const find = runner.finds.find(item => item.id === beacon.id);
            if (!find)
                return null;
            const routeCost = shortestMoveCost(roundConfig.field, seat.start, beacon.point);
            return {
                seatIndex: seat.seatIndex,
                seatId: seat.id,
                seatName: seat.name,
                tableId: beacon.id,
                actualTick: find.tick,
                actualPoint: find.point.slice(),
                originalPoint: roundConfig.toOriginal(find.point).slice(),
                startActual: seat.start.slice(),
                startOriginal: seat.originalStart.slice(),
                routeCost,
                adjustedTick: find.tick - routeCost,
                rejectedCount: runner.rejected.filter(item => item.id === beacon.id).length,
            };
        }).filter(Boolean);
        if (proofs.length === 0)
            return { tableId: beacon.id, proofs, winners: [], tied: false };
        const bestAdjusted = Math.min(...proofs.map(proof => proof.adjustedTick));
        const winners = proofs.filter(proof => proof.adjustedTick === bestAdjusted).map(proof => proof.seatIndex);
        return { tableId: beacon.id, proofs, winners, tied: winners.length > 1 };
    });
}

export function scoreMeetRound(roundConfig, state) {
    const tableProofs = evaluateRoundProofs(roundConfig, state);
    const ended = state.player.tick >= roundConfig.field.limit
        || state.player.finds.length === roundConfig.field.beacons.length;
    const seatScores = roundConfig.seats.map(seat => {
        const runner = state[seat.id];
        const firstTables = tableProofs.filter(table => table.winners.includes(seat.seatIndex)).map(table => table.tableId);
        const finds = runner.finds.length;
        const firsts = firstTables.length;
        return {
            seatIndex: seat.seatIndex,
            id: seat.id,
            name: seat.name,
            finds,
            firsts,
            points: 3 * finds + 2 * firsts,
            firstTables,
        };
    });
    const confirmationRows = tableProofs.flatMap(table => table.proofs.map(proof => ({
        ...proof,
        roundIndex: roundConfig.index,
        roundLabel: roundConfig.label,
        isFirst: table.winners.includes(proof.seatIndex),
        isTieFirst: table.tied && table.winners.includes(proof.seatIndex),
        provisional: !ended,
    })));
    return {
        roundIndex: roundConfig.index,
        roundLabel: roundConfig.label,
        ended,
        clock: state.player.tick,
        limit: roundConfig.field.limit,
        tableProofs,
        seatScores,
        confirmationRows,
        events: state.player.events,
        botEvents: state.bot.events,
    };
}

export function scoreMeet(plan, states) {
    const roundScores = plan.rounds.map((roundConfig, index) => scoreMeetRound(roundConfig, states[index]));
    const totals = plan.rounds[0].seats.map(seat => {
        const perRound = roundScores.map(round => round.seatScores[seat.seatIndex]);
        const finds = perRound.reduce((sum, row) => sum + row.finds, 0);
        const firsts = perRound.reduce((sum, row) => sum + row.firsts, 0);
        return {
            seatIndex: seat.seatIndex,
            id: seat.id,
            name: seat.name,
            finds,
            firsts,
            points: perRound.reduce((sum, row) => sum + row.points, 0),
            roundScores: perRound.map(row => ({ finds: row.finds, firsts: row.firsts, points: row.points })),
        };
    });
    const bestPoints = Math.max(...totals.map(row => row.points));
    const leaders = totals.filter(row => row.points === bestPoints).map(row => row.seatIndex);
    return {
        roundScores,
        totals,
        leaderSeatIndexes: leaders,
        tiedTotal: leaders.length > 1,
    };
}

export function runMeet(source, options = {}) {
    const plan = planTwoRoundMeet(source);
    const suppliedRounds = options.replays
        ?? source.meetReplay
        ?? (Array.isArray(source.rounds) ? source.rounds.map(round => round?.replay ?? round?.actions) : undefined);
    const states = plan.rounds.map((roundConfig, index) => {
        if (options.auto || suppliedRounds === undefined)
            return runMeetRound(roundConfig);
        return runMeetRound(roundConfig, suppliedRounds[index] ?? []);
    });
    return { plan, states, score: scoreMeet(plan, states) };
}

export function meetViewData(result) {
    const { plan, states, score } = result;
    const selected = plan.selection.selected;
    const setupRows = plan.beacons.map((beacon, index) => ({
        table: beacon.id,
        phaseOffset: beacon.offset,
        originalPoint: beacon.point.join(','),
        roundOnePoint: plan.rounds[0].field.beacons[index].point.join(','),
        roundTwoActualPoint: plan.rounds[1].field.beacons[index].point.join(','),
        roundTwoOriginalCheck: plan.rounds[1].toOriginal(plan.rounds[1].field.beacons[index].point).join(','),
    }));
    const startRows = plan.rounds.flatMap(round => round.seats.map(seat => ({
        round: round.label,
        seat: seat.name,
        zone: `区${seat.zoneIndex + 1}`,
        listIndex: seat.listIndex + 1,
        originalStart: seat.originalStart.join(','),
        actualStart: seat.start.join(','),
        reviewCoordinate: round.toOriginal(seat.start).join(','),
    })));
    const pairRows = plan.selection.pairs.map(pair => ({
        zoneOne: `${pair.firstIndex + 1}:${pair.firstPoint.join(',')}`,
        zoneTwo: `${pair.secondIndex + 1}:${pair.secondPoint.join(',')}`,
        gapA: pair.gaps[0].gap,
        gapB: pair.gaps[1].gap,
        gapC: pair.gaps[2].gap,
        worstGap: pair.worstGap,
        selected: pair === selected ? '选定' : (plan.selection.tied.some(item => item === pair) ? '平手备选' : ''),
    }));
    const confirmationRows = score.roundScores.flatMap(round => round.confirmationRows.map(row => ({
        round: row.roundLabel,
        seat: row.seatName,
        table: row.tableId,
        actualTick: row.actualTick,
        routeCost: row.routeCost,
        adjustedTick: row.adjustedTick,
        actualPoint: row.actualPoint.join(','),
        originalPoint: row.originalPoint.join(','),
        proof: row.isFirst ? (row.isTieFirst ? '并列首证' : '首证') : '已确认',
        state: row.provisional ? '进行中可改判' : '本轮终局',
    })));
    const totalRows = score.totals.map(row => ({
        seat: row.name,
        roundOne: row.roundScores[0].points,
        roundTwo: row.roundScores[1].points,
        confirms: row.finds,
        firstProofs: row.firsts,
        total: row.points,
        result: score.tiedTotal ? '总榜并列' : row.seatIndex === score.leaderSeatIndexes[0] ? '总榜领先' : '总榜落后',
    }));
    return { setupRows, startRows, pairRows, confirmationRows, totalRows, score };
}
