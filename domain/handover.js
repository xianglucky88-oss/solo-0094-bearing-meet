import { course } from './course.js';
import { key, moves, cost as moveCost } from './terrain.js';
import { requireThat } from './guard.js';
import { sector } from './bearing.js';
import { emitting } from './signals.js';
import { decide as decideListening } from './opponent.js';

export const HANDOVER_VERSION = 1;
export const CERTIFICATE_CAPACITY = 2;
const ID_ORDER = new Map(['A', 'B', 'C', 'D', 'E'].map((id, index) => [id, index]));

const pointOf = (value, label = '坐标') => {
    requireThat(Array.isArray(value) && value.length === 2 && value.every(Number.isInteger), `${label}须为两个整数。`);
    return [value[0], value[1]];
};

const idList = (value, label) => {
    const list = Array.isArray(value) ? value : [];
    requireThat(list.every(id => typeof id === 'string' && id.length > 0), `${label}须为台号数组。`);
    requireThat(new Set(list).size === list.length, `${label}不能重复。`);
    return [...list];
};

export function normalizeExchangeWindow(value, label = '交验窗口') {
    let lo;
    let hi;
    if (typeof value === 'number' && Number.isInteger(value)) {
        lo = hi = value;
    } else if (Array.isArray(value) && value.length === 2) {
        [lo, hi] = value;
    } else if (value && typeof value === 'object') {
        lo = value.start ?? value.from ?? value[0];
        hi = value.end ?? value.to ?? value[1];
    }
    requireThat(Number.isInteger(lo) && Number.isInteger(hi), `${label}须为整数闭区间或单个整数刻。`);
    requireThat(lo <= hi, `${label}的起刻不能晚于止刻。`);
    return [lo, hi];
}

export function createHandoverField(input = {}) {
    const field = course(input);
    const rawWindows = input.exchangeWindows ?? input.windows ?? input.acceptanceWindows ?? {};
    requireThat(rawWindows && typeof rawWindows === 'object' && !Array.isArray(rawWindows), '交验窗口须为台号到闭区间的映射。');
    const exchangeWindows = {};
    for (const beacon of field.beacons) {
        const raw = rawWindows[beacon.id] ?? rawWindows[beacon.id.toLowerCase()];
        if (raw === undefined || raw === null)
            continue;
        const [lo, hi] = normalizeExchangeWindow(raw, `${beacon.id} 交验窗口`);
        requireThat(lo >= 0 && hi <= field.limit, `${beacon.id} 交验窗口须在比赛刻数内。`);
        exchangeWindows[beacon.id] = [lo, hi];
    }
    const stations = Array.isArray(input.stations) && input.stations.length
        ? input.stations.map((p, i) => {
            const point = pointOf(p, `第 ${i + 1} 个起跑站`);
            requireThat(field.cells.some(cell => key(cell) === key(point)), `起跑站 ${point.join(',')} 不在开放场地。`);
            return point;
        })
        : field.start.map(p => [...p]);
    requireThat(stations.length <= 2, '两席赛况最多包含两个起跑站。');
    return { ...field, stations, exchangeWindows };
}

export function createHandoverSeat(field, raw = {}, index = 0) {
    const station = raw.station ? pointOf(raw.station, '交验站') : [...field.stations[index % field.stations.length]];
    requireThat(field.cells.some(cell => key(cell) === key(station)), '交验站必须是开放格。');
    const point = raw.point ? pointOf(raw.point, '当前位置') : [...station];
    requireThat(point[0] >= 0 && point[0] < field.size && point[1] >= 0 && point[1] < field.size
        && !field.blocked.has(key(point)), '席位当前位置必须在开放场地内。');
    const tick = Number.isInteger(raw.tick) ? raw.tick : 0;
    requireThat(tick >= 0 && tick <= field.limit, '席位刻数超出比赛时限。');

    const certificates = idList(raw.certificates ?? raw.credentials ?? raw.held ?? [], '持有凭证');
    const beaconIds = new Set(field.beacons.map(b => b.id));
    requireThat(certificates.every(id => beaconIds.has(id)), '持有凭证包含未知台号。');
    requireThat(certificates.length <= CERTIFICATE_CAPACITY, `每席最多持有 ${CERTIFICATE_CAPACITY} 张凭证。`);

    const confirmed = idList(raw.confirmed ?? [], '已现场确认台号');
    const obtained = idList(raw.obtained ?? [...new Set([...confirmed, ...certificates])], '已取得凭证台号');
    requireThat(obtained.every(id => beaconIds.has(id)), '已取得凭证包含未知台号。');
    requireThat(certificates.every(id => obtained.includes(id)), '持有凭证必须属于已取得凭证。');

    const known = {};
    const rawKnown = raw.known ?? raw.located ?? raw.uniqueCandidates ?? {};
    requireThat(rawKnown && typeof rawKnown === 'object' && !Array.isArray(rawKnown), '唯一定位表须为台号到格点的映射。');
    for (const [id, position] of Object.entries(rawKnown)) {
        requireThat(beaconIds.has(id), `唯一定位表包含未知台号 ${id}。`);
        const p = pointOf(position, `${id} 唯一候选格`);
        requireThat(p[0] >= 0 && p[0] < field.size && p[1] >= 0 && p[1] < field.size
            && !field.blocked.has(key(p)), `${id} 的唯一候选格不在开放场地。`);
        known[id] = p;
    }

    const receipts = (Array.isArray(raw.receipts ?? raw.deliveries ?? raw.ledger)
        ? raw.receipts ?? raw.deliveries ?? raw.ledger
        : []).map((entry, i) => {
            requireThat(entry && beaconIds.has(entry.id), `第 ${i + 1} 条已收凭证的台号无效。`);
            requireThat(Number.isInteger(entry.tick) && entry.tick >= 0 && entry.tick <= field.limit, `第 ${i + 1} 条已收凭证刻数无效。`);
            return { id: entry.id, seat: raw.id ?? `seat-${index + 1}`, tick: entry.tick };
        });

    const readings = Array.isArray(raw.readings)
        ? raw.readings.map(row => ({ ...row, at: Array.isArray(row.at) ? [...row.at] : row.at }))
        : [];
    const rejected = Array.isArray(raw.rejected)
        ? raw.rejected.map(row => ({ id: row.id, point: Array.isArray(row.point) ? [...row.point] : row.point }))
        : [];

    return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : `seat-${index + 1}`,
        name: raw.name ?? (index === 0 ? '左上席' : '右下席'),
        station,
        point,
        tick,
        certificates,
        obtained,
        confirmed,
        known,
        receipts,
        readings,
        rejected,
        events: Array.isArray(raw.events) ? structuredClone(raw.events) : [],
    };
}

export function serializeHandoverArchive({ field, seats }) {
    return {
        version: HANDOVER_VERSION,
        type: 'bearing-meet-handover-archive',
        field: {
            version: 1,
            size: field.size,
            seed: field.seed,
            limit: field.limit,
            rough: [...field.rough].map(cell => cell.split(',').map(Number)),
            blocked: [...field.blocked].map(cell => cell.split(',').map(Number)),
            exchangeWindows: Object.fromEntries(
                Object.entries(field.exchangeWindows).map(([id, window]) => [id, [...window]]),
            ),
            stations: field.stations.map(point => [...point]),
        },
        seats: seats.map(seat => ({
            id: seat.id,
            name: seat.name,
            station: [...seat.station],
            point: [...seat.point],
            tick: seat.tick,
            certificates: [...seat.certificates],
            obtained: [...seat.obtained],
            confirmed: [...seat.confirmed],
            known: Object.fromEntries(Object.entries(seat.known).map(([id, point]) => [id, [...point]])),
            receipts: seat.receipts.map(receipt => ({ ...receipt })),
            readings: seat.readings?.map(row => ({ ...row, at: [...row.at] })) ?? [],
            rejected: (seat.rejected ?? []).map(row => ({ id: row.id, point: [...row.point] })),
            events: (seat.events ?? []).map(event => ({ ...event, point: [...(event.point ?? seat.point)], ids: [...(event.ids ?? [])] })),
        })),
    };
}

export function restoreHandoverArchive(archive = {}) {
    requireThat(archive && typeof archive === 'object', '存档须为 JSON 对象。');
    const fieldInput = archive.field ?? archive.source ?? archive;
    const field = createHandoverField(fieldInput);
    const rawSeats = archive.seats ?? archive.players ?? (archive.seat ? [archive.seat] : null);
    requireThat(Array.isArray(rawSeats) && rawSeats.length >= 1 && rawSeats.length <= 2, '存档须包含一至两个席位的在途状态。');
    const seats = rawSeats.map((seat, index) => createHandoverSeat(field, seat, index));
    return { version: HANDOVER_VERSION, field, seats, restoredAt: null };
}

function eventBase(action, seat, outcome) {
    return {
        tick: seat.tick,
        kind: action.kind,
        id: action.id ?? '',
        ids: Array.isArray(action.ids) ? [...action.ids] : [],
        point: [...seat.point],
        outcome,
    };
}

export function describeHandoverAction(field, seat, action) {
    requireThat(action && ['move', 'wait', 'listen', 'confirm', 'submit'].includes(action.kind), '未知返站交验指令。');
    if (action.kind === 'wait' || action.kind === 'listen')
        return { cost: 1 };
    if (action.kind === 'move') {
        requireThat(Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger), '移动坐标无效。');
        requireThat(moves(field, seat.point).some(p => key(p) === key(action.point)), '只能移到相邻开放格。');
        return { cost: moveCost(field, action.point) };
    }
    if (action.kind === 'confirm') {
        const beacon = field.beacons.find(b => b.id === action.id);
        requireThat(beacon, '该台号不存在。');
        const atBeacon = key(seat.point) === key(beacon.point);
        const duplicate = seat.obtained.includes(beacon.id);
        const fullWithoutThis = seat.certificates.length >= CERTIFICATE_CAPACITY
            && !seat.certificates.includes(beacon.id);
        const cost = atBeacon && (duplicate || fullWithoutThis) ? 0 : 1;
        return { cost, beacon };
    }
    const ids = idList(action.ids ?? [], '交验凭证');
    requireThat(ids.length > 0, '空交不消耗刻数。');
    requireThat(new Set(ids).size === ids.length, '同一次交验不能重复报同一张凭证。');
    requireThat(ids.every(id => seat.certificates.includes(id)), '只能交验当前持有的凭证。');
    requireThat(key(seat.point) === key(seat.station), '只能在本席起跑交验站交验。');
    return { cost: 1, ids };
}

export function applyHandoverAction(field, seat, action) {
    const description = describeHandoverAction(field, seat, action);
    if (seat.tick + description.cost > field.limit)
        throw new Error('这项行动会超过比赛时限。');

    const next = {
        ...seat,
        station: [...seat.station],
        point: [...seat.point],
        certificates: [...seat.certificates],
        obtained: [...seat.obtained],
        confirmed: [...seat.confirmed],
        known: Object.fromEntries(Object.entries(seat.known).map(([id, p]) => [id, [...p]])),
        receipts: seat.receipts.map(r => ({ ...r })),
        readings: (seat.readings ?? []).map(row => ({ ...row, at: [...row.at] })),
        events: [...seat.events],
        rejected: [...(seat.rejected ?? [])],
    };
    let outcome = '完成';
    let cost = description.cost;
    let accepted = [];
    let deferred = [];

    if (action.kind === 'move') {
        next.point = [...action.point];
        outcome = `移动至 ${action.point.join(',')}`;
    } else if (action.kind === 'wait') {
        outcome = '等待一刻';
    } else if (action.kind === 'listen') {
        const beacon = field.beacons.find(b => b.id === action.id);
        if (beacon && emitting(beacon, seat.tick)) {
            const actual = sector(seat.point, beacon.point);
            const spread = actual === 8 ? 0 : 1;
            const nominal = actual === 8
                ? 8
                : (actual + 8 + ((field.seed + seat.tick + beacon.offset + seat.point[0]) % 3) - 1) % 8;
            next.readings.push({ id: beacon.id, at: [...seat.point], sector: nominal, spread, tick: seat.tick });
            outcome = '收到方位';
        } else {
            outcome = '发射窗口关闭';
        }
    } else if (action.kind === 'confirm') {
        const beacon = description.beacon;
        const hit = key(next.point) === key(beacon.point);
        const alreadyObtained = next.obtained.includes(beacon.id);
        const fullWithoutThis = next.certificates.length >= CERTIFICATE_CAPACITY && !next.certificates.includes(beacon.id);
        if (!hit) {
            outcome = '台号不在此格';
            next.rejected = [...(next.rejected ?? []), { id: beacon.id, point: [...next.point] }];
        } else if (alreadyObtained) {
            cost = 0;
            outcome = '已拿过同台凭证，现场确认不耗时';
        } else if (fullWithoutThis) {
            cost = 0;
            outcome = '凭证已满，现场确认不耗时且不能新增持证';
            next.confirmed = [...new Set([...next.confirmed, beacon.id])];
        } else {
            outcome = '确认成功并取得凭证';
            next.confirmed = [...new Set([...next.confirmed, beacon.id])];
            next.obtained.push(beacon.id);
            next.certificates.push(beacon.id);
        }
    } else if (action.kind === 'submit') {
        const ids = [...action.ids];
        next.tick += description.cost;
        for (const id of ids) {
            const window = field.exchangeWindows[id];
            const inWindow = !window || (next.tick >= window[0] && next.tick <= window[1]);
            if (inWindow) {
                const index = next.certificates.indexOf(id);
                if (index >= 0)
                    next.certificates.splice(index, 1);
                const receipt = { id, seat: seat.id, tick: next.tick };
                next.receipts.push(receipt);
                accepted.push(id);
            } else {
                deferred.push(id);
            }
        }
        outcome = accepted.length
            ? `受理 ${accepted.join('、')}${deferred.length ? `；窗口外保留 ${deferred.join('、')}` : ''}`
            : `交验窗口外，${deferred.join('、')} 仍持有`;
        next.events.push({ ...eventBase(action, seat, outcome), tick: next.tick, accepted, deferred });
        return next;
    }

    next.tick += cost;
    next.events.push({ ...eventBase(action, seat, outcome), tick: next.tick, accepted, deferred });
    return next;
}

export function receiptRank(receipts) {
    const ordered = [...receipts].sort((a, b) =>
        a.tick - b.tick
        || (ID_ORDER.get(a.id) ?? 999) - (ID_ORDER.get(b.id) ?? 999)
        || a.id.localeCompare(b.id));
    return {
        count: receipts.length,
        times: ordered.map(r => r.tick),
        ids: ordered.map(r => r.id),
    };
}

export function planMovementCost(field, actions = []) {
    return actions.reduce((total, action) =>
        total + (action.kind === 'move' ? moveCost(field, action.point) : 0), 0);
}

export function compareHandoverPlans(a, b, field = null) {
    const ra = receiptRank(a.receipts);
    const rb = receiptRank(b.receipts);
    if (ra.count !== rb.count)
        return rb.count - ra.count;
    for (let i = 0; i < ra.times.length; i += 1) {
        if (ra.times[i] !== rb.times[i])
            return ra.times[i] - rb.times[i];
    }
    for (let i = 0; i < ra.ids.length; i += 1) {
        const ai = ID_ORDER.get(ra.ids[i]) ?? 999;
        const bi = ID_ORDER.get(rb.ids[i]) ?? 999;
        if (ai !== bi)
            return ai - bi;
        const lexical = ra.ids[i].localeCompare(rb.ids[i]);
        if (lexical !== 0)
            return lexical;
    }
    if (field) {
        const movementDifference = planMovementCost(field, a.actions) - planMovementCost(field, b.actions);
        if (movementDifference !== 0)
            return movementDifference;
    }
    return (a.actions?.length ?? 0) - (b.actions?.length ?? 0);
}

function planActions(field, seat, node) {
    const actions = [];
    if (node.tick < field.limit)
        actions.push({ kind: 'wait' });

    for (const nextPoint of moves(field, node.point)) {
        const cost = moveCost(field, nextPoint);
        if (node.tick + cost <= field.limit)
            actions.push({ kind: 'move', point: nextPoint });
    }

    for (const [id, position] of Object.entries(seat.known)) {
        if (key(node.point) !== key(position))
            continue;
        if (node.obtained.includes(id))
            continue;
        if (node.held.length >= CERTIFICATE_CAPACITY && !node.held.includes(id))
            continue;
        if (node.tick + 1 <= field.limit)
            actions.push({ kind: 'confirm', id });
    }

    if (key(node.point) === key(seat.station) && node.held.length > 0 && node.tick + 1 <= field.limit) {
        const held = [...node.held].sort((a, b) => (ID_ORDER.get(a) ?? 999) - (ID_ORDER.get(b) ?? 999));
        for (let mask = 1; mask < (1 << held.length); mask += 1) {
            const ids = held.filter((_, index) => mask & (1 << index));
            actions.push({ kind: 'submit', ids });
        }
    }
    return actions;
}

function advancePlanNode(field, node, action) {
    const next = {
        tick: node.tick,
        point: [...node.point],
        held: [...node.held],
        obtained: [...node.obtained],
    };
    const produced = [];
    if (action.kind === 'wait') {
        next.tick += 1;
        return { node: next, produced };
    }
    if (action.kind === 'move') {
        next.point = [...action.point];
        next.tick += moveCost(field, action.point);
        return { node: next, produced };
    }
    if (action.kind === 'confirm') {
        const beacon = field.beacons.find(b => b.id === action.id);
        next.tick += 1;
        if (beacon && key(next.point) === key(beacon.point)
            && !next.obtained.includes(action.id)
            && (next.held.length < CERTIFICATE_CAPACITY || next.held.includes(action.id))) {
            next.obtained.push(action.id);
            next.held.push(action.id);
        }
        return { node: next, produced };
    }
    if (action.kind === 'submit') {
        next.tick += 1;
        for (const id of action.ids) {
            const window = field.exchangeWindows[id];
            const accepted = !window || (next.tick >= window[0] && next.tick <= window[1]);
            if (accepted) {
                const index = next.held.indexOf(id);
                if (index >= 0)
                    next.held.splice(index, 1);
                produced.push({ id, tick: next.tick });
            }
        }
        return { node: next, produced };
    }
    throw new Error(`规划器不支持动作 ${action.kind}`);
}

export function planHandoverSeat(field, seat, options = {}) {
    const memo = new Map();
    let explored = 0;
    const nodeKey = node => [
        node.tick,
        key(node.point),
        [...node.held].sort().join(''),
        [...node.obtained].sort().join(''),
    ].join('|');

    const solve = (node) => {
        explored += 1;
        if (explored > (options.nodeLimit ?? 200000))
            throw new Error('返站交证规划搜索超过节点上限。');
        const cacheKey = nodeKey(node);
        const cached = memo.get(cacheKey);
        if (cached)
            return cached;

        let best = { actions: [], receipts: [] };
        for (const action of planActions(field, seat, node)) {
            const { node: next, produced } = advancePlanNode(field, node, action);
            const tail = solve(next);
            const candidate = {
                actions: [action, ...tail.actions],
                receipts: [...produced.map(r => ({ ...r, seat: seat.id })), ...tail.receipts],
            };
            if (compareHandoverPlans(candidate, best, field) < 0)
                best = candidate;
        }
        memo.set(cacheKey, best);
        return best;
    };

    const initial = {
        tick: seat.tick,
        point: [...seat.point],
        held: [...seat.certificates],
        obtained: [...seat.obtained],
    };
    const plan = solve(initial);
    return {
        ...plan,
        rank: receiptRank(plan.receipts),
        explored,
        feasible: plan.receipts.length > 0,
    };
}

export function executeHandoverPlan(field, seat, plan) {
    let current = seat;
    for (const action of plan.actions)
        current = applyHandoverAction(field, current, action);
    return current;
}

export function handoverScores(seats) {
    const firstTick = new Map();
    for (const seat of seats)
        for (const receipt of seat.receipts)
            firstTick.set(receipt.id, Math.min(firstTick.get(receipt.id) ?? Infinity, receipt.tick));
    return seats.map(seat => {
        const early = seat.receipts.filter(r => r.tick === firstTick.get(r.id)).length;
        return {
            seatId: seat.id,
            name: seat.name,
            accepted: seat.receipts.length,
            early,
            points: 3 * seat.receipts.length + 2 * early,
            receipts: seat.receipts.map(r => ({ ...r })),
        };
    });
}

export function planHandoverArchive(archive, options = {}) {
    const restored = restoreHandoverArchive(archive);
    const plans = restored.seats.map(seat => planHandoverSeat(restored.field, seat, options));
    const finalSeats = restored.seats.map((seat, index) => executeHandoverPlan(restored.field, seat, plans[index]));
    return {
        field: restored.field,
        seats: finalSeats,
        plans,
        scores: handoverScores(finalSeats),
    };
}

export function handoverTimeline(field, seat, plan) {
    const initialEventCount = seat.events.length;
    const finalSeat = executeHandoverPlan(field, seat, plan);
    return finalSeat.events.slice(initialEventCount);
}

export function hasHandoverTask(seat) {
    return seat.certificates.length > 0
        || Object.keys(seat.known).some(id => !seat.obtained.includes(id));
}

export function decideHandover(field, seat, options = {}) {
    if (hasHandoverTask(seat)) {
        const plan = planHandoverSeat(field, seat, options);
        if (plan.actions.length > 0)
            return { mode: 'handover', action: plan.actions[0], plan };
    }

    const runner = {
        point: [...seat.point],
        tick: seat.tick,
        finds: seat.confirmed.map(id => ({
            id,
            point: seat.known[id] ?? field.beacons.find(beacon => beacon.id === id)?.point ?? [...seat.point],
            tick: seat.tick,
        })),
        readings: seat.readings,
        rejected: seat.rejected,
    };
    return { mode: 'listen', action: decideListening(field, runner) };
}

export function stepHandoverComputer(field, seat, options = {}) {
    const decision = decideHandover(field, seat, options);
    const next = applyHandoverAction(field, seat, decision.action);
    return { seat: next, decision };
}
