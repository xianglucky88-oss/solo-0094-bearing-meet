// 听波赛：碎石回声传播、遮蔽判定与校听路线规划。
//
// 时间约定与题面验收一致：
// - 状态中的 tick 是下一条指令的起步刻；动作完成刻为 tick + cost。
// - 听测按起步刻判定；收听点取上一次行动结算后的当前格。
// - 慢行格移动代价为 2，脚步声从该次移动的起步刻、在目标格发出。
// - 声音按开放格最短路径传播；到达某格后的 D 个整数刻为留声区间。

export const ECHO_ARCHIVE_VERSION = 'tingbo-echo-1';
const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export const keyOf = ([x, y]) => `${x},${y}`;
export const samePoint = (a, b) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];

function requireCondition(condition, message) {
    if (!condition)
        throw new Error(message);
}

function asPoint(value, label = '坐标') {
    requireCondition(Array.isArray(value) && value.length === 2, `${label}须为 [列, 行] 二元坐标。`);
    const [x, y] = value;
    requireCondition(Number.isInteger(x) && Number.isInteger(y), `${label}的列、行均须为整数。`);
    return [x, y];
}

function asNonNegativeInteger(value, label) {
    requireCondition(Number.isInteger(value) && value >= 0, `${label}须为非负整数。`);
    return value;
}

function asPositiveInteger(value, label) {
    requireCondition(Number.isInteger(value) && value > 0, `${label}须为正整数。`);
    return value;
}

export function compareCoords(a, b) {
    if (a[0] !== b[0])
        return a[0] - b[0];
    return a[1] - b[1];
}

export function comparePointSequences(a, b) {
    const length = Math.min(a.length, b.length);
    for (let i = 0; i < length; i++) {
        const compared = compareCoords(a[i], b[i]);
        if (compared !== 0)
            return compared;
    }
    return a.length - b.length;
}

export function createEchoField(input = {}) {
    const size = Number.isInteger(input.size) ? input.size : 5;
    requireCondition(size >= 1 && size <= 30, '场地边长须为 1–30 的整数。');

    const blocked = new Set((input.blocked ?? []).map(point => keyOf(asPoint(point, '封闭坐标'))));
    const rough = new Set((input.rough ?? []).map(point => keyOf(asPoint(point, '慢行坐标'))));
    for (const key of rough)
        requireCondition(!blocked.has(key), '慢行格不能同时是封闭格。');

    const isOpen = point => {
        const [x, y] = asPoint(point, '场地坐标');
        return x >= 0 && y >= 0 && x < size && y < size && !blocked.has(keyOf(point));
    };

    const cells = [];
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const point = [x, y];
            if (isOpen(point))
                cells.push(point);
        }

    const neighbors = point => {
        const [x, y] = asPoint(point, '移动起点');
        return DIRECTIONS
            .map(([dx, dy]) => [x + dx, y + dy])
            .filter(isOpen);
    };

    // 声音只按开放格边数传播；慢行代价影响行动耗时，但不影响每刻传播一格。
    const distanceMap = (source, maxDistance = Number.POSITIVE_INFINITY) => {
        requireCondition(isOpen(source), '声音起声格必须是开放格。');
        const distances = new Map([[keyOf(source), 0]]);
        const queue = [source];
        for (let index = 0; index < queue.length; index++) {
            const point = queue[index];
            const distance = distances.get(keyOf(point));
            if (distance >= maxDistance)
                continue;
            for (const next of neighbors(point)) {
                const key = keyOf(next);
                if (!distances.has(key)) {
                    distances.set(key, distance + 1);
                    queue.push(next);
                }
            }
        }
        return distances;
    };

    const shortestDistance = (source, target) => distanceMap(source).get(keyOf(target)) ?? null;

    return { size, blocked, rough, cells, isOpen, neighbors, distanceMap, shortestDistance };
}

function resolveField(field) {
    return field && typeof field.shortestDistance === 'function' ? field : createEchoField(field ?? {});
}

export function normalizeSound(input, field) {
    const source = asPoint(input.source ?? [0, 0], '起声格');
    requireCondition(field.isOpen(source), '声音起声格不能是封闭格或场外。');
    const range = asNonNegativeInteger(input.range ?? 1, '声距');
    const duration = asPositiveInteger(input.duration ?? 3, '留声刻数');
    const start = Number.isInteger(input.start) ? input.start : 0;
    requireCondition(start >= 0, '起声刻须为非负整数。');
    return {
        id: input.id ?? `sound-${start}-${keyOf(source)}`,
        source: source.slice(),
        start,
        range,
        duration,
        actor: input.actor ?? 'unknown',
        kind: input.kind ?? 'footstep',
    };
}

// 返回某格收到该声的时间窗。到达刻为 start + 最短开放路径距离；
// 留声 D 刻对应整数刻 [arrival, arrival + D - 1]。
export function soundTiming(sound, point, fieldInput) {
    const field = resolveField(fieldInput);
    const distance = field.shortestDistance(sound.source, point);
    if (distance === null || distance > sound.range)
        return null;
    const arrival = sound.start + distance;
    return {
        distance,
        arrival,
        firstTick: arrival,
        lastTick: arrival + sound.duration - 1,
        silentTick: arrival + sound.duration,
        activeTicks: Array.from({ length: sound.duration }, (_, index) => arrival + index),
    };
}

export function isMaskedAt(sound, point, tick, field) {
    const timing = soundTiming(sound, point, field);
    return timing !== null && Number.isInteger(tick) && tick >= timing.firstTick && tick <= timing.lastTick;
}

export function maskingSounds(sounds, point, tick, field) {
    return (sounds ?? []).filter(sound => isMaskedAt(sound, point, tick, field));
}

export function propagationReport(sound, fieldInput) {
    const field = resolveField(fieldInput);
    const distances = field.distanceMap(sound.source);
    return [...distances.entries()]
        .filter(([, distance]) => distance <= sound.range)
        .map(([key, distance]) => {
            const point = key.split(',').map(Number);
            const timing = soundTiming(sound, point, field);
            return {
                soundId: sound.id,
                actor: sound.actor,
                source: sound.source.slice(),
                point,
                distance,
                range: sound.range,
                duration: sound.duration,
                ...timing,
            };
        })
        .sort((a, b) => compareCoords(a.point, b.point));
}

function normalizeStation(station, field) {
    requireCondition(station && typeof station.id === 'string', '台号须为字符串。');
    const windows = [...new Set((station.windows ?? station.ticks ?? [])
        .map(tick => asNonNegativeInteger(tick, `${station.id} 发射刻`)))]
        .sort((a, b) => a - b);
    const allowedPoints = station.allowedPoints == null || station.allowedPoints === 'all'
        ? field.cells.map(point => point.slice())
        : station.allowedPoints.map(point => {
            const normalized = asPoint(point, `${station.id} 校听点`);
            requireCondition(field.isOpen(normalized), `${station.id} 的校听点必须开放。`);
            return normalized;
        });
    return {
        id: station.id,
        windows,
        allowedPoints,
        priority: Number.isInteger(station.priority) ? station.priority : 0,
    };
}

function directiveFromAction(action) {
    if (action.kind === 'move')
        return { kind: 'move', point: action.point.slice() };
    return { kind: action.kind };
}

// 枚举从当前刻到各个合法发射刻之间的移动/等待前缀。题面规模很小；
// 时间严格前进，因此搜索不会循环。
export function findEchoPlans(input) {
    const field = createEchoField(input);
    const now = asNonNegativeInteger(input.tick ?? 0, '当前刻');
    const startPoint = asPoint(input.point ?? [0, 0], '当前格');
    requireCondition(field.isOpen(startPoint), '当前格必须开放。');
    const limit = asPositiveInteger(input.limit ?? 21, '比赛限刻');
    const maxListenTick = limit - 1; // 听测自身占一刻，完成刻不得超过 limit。

    const sounds = (input.knownSounds ?? input.sounds ?? []).map(sound => normalizeSound(sound, field));
    const stations = (input.stations ?? []).map(station => normalizeStation(station, field));
    const target = stations.find(station => station.id === input.targetId)
        ?? [...stations].sort((a, b) => b.priority - a.priority)[0];
    requireCondition(target, '至少需要一个目标发射台。');

    const plans = [];

    const walk = (tick, point, actions, hasMoved) => {
        if (tick > maxListenTick)
            return;

        if (target.windows.includes(tick)
            && target.allowedPoints.some(allowed => samePoint(allowed, point))
            && maskingSounds(sounds, point, tick, field).length === 0) {
            const listen = {
                kind: 'listen',
                id: target.id,
                tick,
                cost: 1,
                completionTick: tick + 1,
                point: point.slice(),
            };
            plans.push({
                targetId: target.id,
                startTick: now,
                listen,
                prefix: actions.map(action => ({ ...action, from: action.from.slice(), point: action.point.slice(), completionPoint: action.completionPoint.slice() })),
                commands: [...actions.map(directiveFromAction), { kind: 'listen', id: target.id }],
                nextAction: actions.length ? directiveFromAction(actions[0]) : { kind: 'listen', id: target.id },
                completionSequence: [...actions.map(action => action.completionPoint.slice()), point.slice()],
                finishTick: listen.completionTick,
            });
        }

        // 等待占一刻。原格等待是题面允许的“等声过”，可连续等待；
        // 离开原格后的等待检查经过的每个整数刻。
        const waitEnd = tick + 1;
        if (waitEnd <= maxListenTick) {
            const isOriginWait = samePoint(point, startPoint) && !hasMoved;
            let safe = isOriginWait;
            if (!safe) {
                safe = true;
                for (let checkedTick = tick; checkedTick <= waitEnd; checkedTick++) {
                    if (maskingSounds(sounds, point, checkedTick, field).length) {
                        safe = false;
                        break;
                    }
                }
            }
            if (safe) {
                const action = {
                    kind: 'wait',
                    tick,
                    cost: 1,
                    from: point.slice(),
                    point: point.slice(),
                    completionTick: waitEnd,
                    completionPoint: point.slice(),
                };
                actions.push(action);
                walk(waitEnd, point, actions, hasMoved);
                actions.pop();
            }
        }

        // 移动查到达刻；进入慢行格的实际代价为 2。
        for (const destination of field.neighbors(point)) {
            const cost = field.rough.has(keyOf(destination)) ? 2 : 1;
            const arrivalTick = tick + cost;
            if (arrivalTick > maxListenTick)
                continue;
            if (maskingSounds(sounds, destination, arrivalTick, field).length)
                continue;

            const action = {
                kind: 'move',
                tick,
                cost,
                from: point.slice(),
                point: destination.slice(),
                completionTick: arrivalTick,
                completionPoint: destination.slice(),
            };
            actions.push(action);
            walk(arrivalTick, destination, actions, true);
            actions.pop();
        }
    };

    walk(now, startPoint, [], false);

    plans.sort((a, b) =>
        a.finishTick - b.finishTick
        || compareCoords(a.listen.point, b.listen.point)
        || comparePointSequences(a.completionSequence, b.completionSequence));

    return plans;
}

export function planEcho(input) {
    return findEchoPlans(input)[0] ?? null;
}

// 无解时沿用调用方给出的原决定；没有原决定时保守等待。
export function chooseEchoAction(input) {
    const plan = planEcho(input);
    if (plan)
        return plan.nextAction;
    return input.fallback ? structuredClone(input.fallback) : { kind: 'wait' };
}

export function replayEcho(input, commands = [], options = {}) {
    const field = createEchoField(input);
    const sounds = (input.sounds ?? input.knownSounds ?? []).map(sound => normalizeSound(sound, field));
    const stations = (input.stations ?? []).map(station => normalizeStation(station, field));

    let tick = Number.isInteger(input.tick) ? input.tick : 0;
    let point = asPoint(input.point ?? [0, 0], '听者当前格');
    requireCondition(field.isOpen(point), '听者当前格必须开放。');
    const readings = Array.isArray(input.readings) ? structuredClone(input.readings) : [];
    const review = [];
    const maskingRecords = [];
    const evidence = [];
    const noEmission = [];
    const generateFootsteps = options.generateFootsteps ?? input.generateFootsteps ?? true;
    const footstepTicket = options.footstepTicket ?? input.footstepTicket ?? { range: 1, duration: 3 };

    for (const rawCommand of commands) {
        const command = rawCommand ?? {};
        if (command.kind === 'wait') {
            const startTick = tick;
            const completionTick = startTick + 1;
            const record = {
                phase: 'wait',
                kind: 'wait',
                startTick,
                completionTick,
                cost: 1,
                point: point.slice(),
                outcome: '等待一刻',
            };
            review.push(record);
            tick = completionTick;
            continue;
        }

        if (command.kind === 'move') {
            const destination = asPoint(command.point, '移动目标格');
            requireCondition(field.neighbors(point).some(next => samePoint(next, destination)), '只能移到相邻开放格。');
            const cost = field.rough.has(keyOf(destination)) ? 2 : 1;
            const startTick = tick;
            const completionTick = startTick + cost;
            const record = {
                phase: 'move',
                kind: 'move',
                startTick,
                completionTick,
                cost,
                from: point.slice(),
                point: destination.slice(),
                outcome: cost === 2 ? '进入慢行格，耗时两刻' : '移动完成',
            };
            review.push(record);
            point = destination;
            tick = completionTick;

            if (field.rough.has(keyOf(destination)) && generateFootsteps) {
                const footstep = normalizeSound({
                    id: command.soundId ?? `footstep-${startTick}-${keyOf(destination)}`,
                    source: destination,
                    start: startTick,
                    range: footstepTicket.range,
                    duration: footstepTicket.duration,
                    actor: input.actor ?? 'computer',
                    kind: 'footstep',
                }, field);
                sounds.push(footstep);
                record.footstepSoundId = footstep.id;
            }
            continue;
        }

        if (command.kind === 'listen') {
            const station = stations.find(item => item.id === command.id);
            requireCondition(station, `未知发射台：${command.id}`);
            const startTick = tick;
            const completionTick = startTick + 1;
            const calibrationAllowed = station.allowedPoints.some(allowed => samePoint(allowed, point));
            const emitting = station.windows.includes(startTick)
                || (typeof station.emits === 'function' && station.emits(startTick, { point: point.slice(), tick: startTick }));
            const masks = maskingSounds(sounds, point, startTick, field);
            const base = {
                phase: 'listen',
                kind: 'listen',
                id: station.id,
                startTick,
                completionTick,
                cost: 1,
                point: point.slice(),
            };

            if (!emitting) {
                const record = { ...base, status: 'no-emission', outcome: '无发射', reading: null };
                review.push(record);
                noEmission.push(record);
            }
            else if (!calibrationAllowed) {
                const record = { ...base, status: 'outside-calibration', outcome: '不在该校听点', reading: null };
                review.push(record);
                noEmission.push(record);
            }
            else if (masks.length > 0) {
                const maskDetails = masks.map(sound => ({
                    soundId: sound.id,
                    actor: sound.actor,
                    source: sound.source.slice(),
                    start: sound.start,
                    range: sound.range,
                    duration: sound.duration,
                    timing: soundTiming(sound, point, field),
                }));
                const record = {
                    ...base,
                    status: 'masked',
                    outcome: '被已知或同场回声遮听',
                    reading: null,
                    maskedBy: masks.map(sound => sound.id),
                    maskDetails,
                };
                review.push(record);
                maskingRecords.push(record);
            }
            else {
                // 只有实际执行且未被遮的听测才进入方位证据；调用方可注入真实读数。
                const reading = command.reading ?? {
                    id: station.id,
                    at: point.slice(),
                    tick: startTick,
                    completionTick,
                    sector: command.sector ?? null,
                    source: 'echo-listen',
                };
                readings.push(reading);
                const record = { ...base, status: 'received', outcome: '收到方位', reading };
                review.push(record);
                evidence.push(record);
            }

            tick = completionTick;
            continue;
        }

        throw new Error(`未知指令：${command.kind ?? String(command)}`);
    }

    const propagation = sounds.flatMap(sound => propagationReport(sound, field));
    return {
        tick,
        point: point.slice(),
        readings,
        sounds,
        propagation,
        review,
        masking: maskingRecords,
        noEmission,
        evidence,
    };
}

export function echoArchive(input, commands, result) {
    const replay = result ?? replayEcho(input, commands);
    return {
        version: ECHO_ARCHIVE_VERSION,
        scenario: structuredClone(input),
        commands: structuredClone(commands),
        records: {
            review: structuredClone(replay.review),
            propagation: structuredClone(replay.propagation),
            masking: structuredClone(replay.masking),
            evidence: structuredClone(replay.evidence),
            readings: structuredClone(replay.readings),
        },
    };
}

export function replayEchoArchive(archive) {
    requireCondition(archive && archive.version === ECHO_ARCHIVE_VERSION, '回声存档版本不匹配。');
    return replayEcho(archive.scenario, archive.commands);
}
