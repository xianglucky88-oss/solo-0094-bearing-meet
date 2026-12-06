// 室内听波赛：共用发射机的两刻报文排班、临时静默与原地连续守听。
//
// 时间约定：
// - 第 t 刻的发射段占用半开区间 [t, t + 1)；
// - 一份报文连播两个段，起播刻为 s，完成刻为 s + 2；
// - 完成刻可以等于工单有效期末或赛限；
// - 所有区间均为半开区间，因此 [1, 2) 与 [2, 4) 可以在刻 2 交接。

export const MESSAGE_TICKS = 2;
export const PERIOD_TICKS = 6;
export const MIN_VALIDITY = 2;
export const MAX_VALIDITY = 6;

const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function requireCondition(condition, message) {
    if (!condition) throw new Error(message);
}

export function normalizeBroadcastConfig(input = {}) {
    requireCondition(input && typeof input === 'object' && !Array.isArray(input), '播赛配置必须是对象。');

    const limit = input.limit ?? 8;
    requireCondition(isInt(limit, MESSAGE_TICKS, 120), '赛限必须是 2 至 120 的整数刻。');

    const rawStations = input.stations ?? [
        { id: 'A', phase: 0, validity: 6 },
        { id: 'B', phase: 1, validity: 2 },
        { id: 'C', phase: 5, validity: 2 }
    ];
    requireCondition(Array.isArray(rawStations) && rawStations.length > 0, '至少需要一个申报台。');

    const seenIds = new Set();
    const stations = rawStations.map((raw, index) => {
        requireCondition(raw && typeof raw === 'object', `第 ${index + 1} 个台配置无效。`);
        const id = String(raw.id ?? `S${index}`);
        requireCondition(!seenIds.has(id), `台号重复：${id}`);
        seenIds.add(id);

        const phase = raw.phase ?? index;
        requireCondition(isInt(phase, 0, PERIOD_TICKS - 1), `台 ${id} 的相位必须在 0 至 5 刻之间。`);

        const validity = raw.validity ?? MIN_VALIDITY;
        requireCondition(
            isInt(validity, MIN_VALIDITY, MAX_VALIDITY),
            `台 ${id} 的有效期必须在 2 至 6 刻之间。`
        );
        return { id, phase, validity };
    });

    const rawSilences = input.silences ?? [];
    requireCondition(Array.isArray(rawSilences), '静默区间必须是数组。');
    const silences = rawSilences.map((raw, index) => {
        requireCondition(raw && typeof raw === 'object', `第 ${index + 1} 个静默配置无效。`);
        const start = raw.start;
        const end = raw.end;
        requireCondition(isInt(start, 0, limit - 1), `静默 ${raw.id ?? index} 的起点无效。`);
        requireCondition(isInt(end, start + 1, limit), `静默 ${raw.id ?? index} 的终点必须大于起点且不超过赛限。`);
        const announceAt = raw.announceAt ?? raw.announcedAt ?? 0;
        requireCondition(isInt(announceAt, 0, limit), `静默 ${raw.id ?? index} 的公告刻无效。`);
        return {
            id: String(raw.id ?? `silence-${index}`),
            start,
            end,
            announceAt
        };
    });

    const rawListeners = input.listeners ?? [];
    requireCondition(Array.isArray(rawListeners), '守听席必须是数组。');
    const listeners = rawListeners.map((raw, index) => {
        requireCondition(raw && typeof raw === 'object', `第 ${index + 1} 个守听席配置无效。`);
        const station = String(raw.station ?? '');
        requireCondition(seenIds.has(station), `守听台 ${station} 不存在。`);
        const start = raw.start ?? 0;
        const duration = raw.duration ?? limit;
        requireCondition(isInt(start, 0, limit), `守听席 ${raw.id ?? index} 的开始刻无效。`);
        requireCondition(isInt(duration, 1, 120), `守听席 ${raw.id ?? index} 的上限必须是正整数刻。`);
        const point = Array.isArray(raw.point)
            ? raw.point.map(Number)
            : [0, 0];
        requireCondition(point.length === 2 && point.every(Number.isFinite), '守听点必须是二维坐标。');
        return {
            id: String(raw.id ?? `listener-${index}`),
            station,
            start,
            duration,
            point,
            bearing: raw.bearing
        };
    });

    return { limit, stations, silences, listeners };
}

// 每个台按六刻周期产生申报；申报次序先按申报刻，同刻按台号。
export function createDeclarations(config) {
    const jobs = [];
    for (const station of config.stations) {
        for (let declaredAt = station.phase; declaredAt < config.limit; declaredAt += PERIOD_TICKS) {
            jobs.push({
                key: `${station.id}@${declaredAt}`,
                station: station.id,
                phase: station.phase,
                declaredAt,
                validity: station.validity,
                deadline: Math.min(declaredAt + station.validity, config.limit),
                order: 0
            });
        }
    }
    jobs.sort((a, b) =>
        a.declaredAt - b.declaredAt ||
        (a.station < b.station ? -1 : a.station > b.station ? 1 : 0) ||
        a.key.localeCompare(b.key)
    );
    jobs.forEach((job, order) => { job.order = order; });
    return jobs;
}

export function visibleSilences(silences, now) {
    return silences.filter(silence => silence.announceAt <= now);
}

export function blockedTicks(silences, limit, now = Number.POSITIVE_INFINITY) {
    const blocked = new Set();
    for (const silence of visibleSilences(silences, now)) {
        for (let tick = Math.max(0, silence.start); tick < Math.min(limit, silence.end); tick += 1)
            blocked.add(tick);
    }
    return blocked;
}

function scheduleKey(jobs, starts) {
    // 最小化该元组即对应题目中的三级偏好：
    // 1. 完成数最多（-count 最小）；
    // 2. 按申报次序，早申报的台优先保留（选中记 0，未选中记 1）；
    // 3. 同一保留集合内，按申报次序比较完成刻，越早越好。
    const key = [-starts.size];
    for (const job of jobs)
        key.push(starts.has(job.key) ? 0 : 1);
    for (const job of jobs)
        key.push(starts.has(job.key) ? starts.get(job.key) + MESSAGE_TICKS : Number.POSITIVE_INFINITY);
    return key;
}

function compareKeys(candidate, best) {
    if (!best) return true;
    for (let i = 0; i < candidate.length; i++) {
        if (candidate[i] !== best[i]) return candidate[i] < best[i];
    }
    return false;
}

// 枚举所有长度为两刻、互不重叠且满足申报/有效期/已公告静默的方案，返回最优方案。
// now 是当前已经走到的边界刻；中断后的原申报仍可在 now 之后重播。
export function planSchedule({
    jobs,
    limit,
    silences = [],
    now = 0,
    completed = new Set(),
    baseStarts = {}
}) {
    const blocked = blockedTicks(silences, limit, now);
    const candidates = jobs.filter(job => !completed.has(job.key));
    const effective = new Map(Object.entries(baseStarts));
    const chosen = new Map();
    let best = null;

    const evaluate = () => {
        const all = new Map(effective);
        for (const [key, start] of chosen) all.set(key, start);
        const key = scheduleKey(jobs, all);
        if (compareKeys(key, best?.key)) {
            best = {
                key,
                starts: Object.fromEntries(chosen),
                completions: Object.fromEntries(
                    [...chosen].map(([key, start]) => [key, start + MESSAGE_TICKS])
                )
            };
        }
    };

    const search = (time) => {
        evaluate();
        if (time > limit - MESSAGE_TICKS) return;

        // 当前刻不安排起播，下一刻仍可起播。
        search(time + 1);

        // 一份报文占用 time 与 time+1 两个刻段；任一段落在静默中都不能完整播完。
        if (blocked.has(time) || blocked.has(time + 1)) return;

        for (const job of candidates) {
            if (chosen.has(job.key)) continue;
            const earliest = Math.max(now, job.declaredAt);
            const latestStart = job.deadline - MESSAGE_TICKS;
            if (time < earliest || time > latestStart) continue;

            chosen.set(job.key, time);
            // 起播于 time 的报文占用至 time+2，下一份最早只能在 time+2 起播。
            search(time + MESSAGE_TICKS);
            chosen.delete(job.key);
        }
    };

    search(Math.max(0, now));
    return best ?? { starts: {}, completions: {} };
}

export function defaultBearing(station, tick, point) {
    return { station, tick, at: point?.slice ? point.slice() : point, bearing: null };
}

export function createBroadcastMatch(input = {}, options = {}) {
    return new BroadcastMatch(input, options);
}

export class BroadcastMatch {
    constructor(input = {}, options = {}) {
        this.config = normalizeBroadcastConfig(input);
        this.bearingAt = options.bearingAt ?? defaultBearing;
        this.state = this.initialState();
    }

    initialState() {
        return {
            version: 1,
            tick: 0,
            limit: this.config.limit,
            status: 'running',
            jobs: createDeclarations(this.config).map(job => ({
                ...job,
                status: 'pending', // pending | broadcasting | completed
                successfulStart: null,
                completedAt: null,
                attempts: []
            })),
            silences: this.config.silences.map(silence => ({ ...silence, revealed: false })),
            listeners: this.config.listeners.map((listener, index) => ({
                id: listener.id,
                station: listener.station,
                start: listener.start,
                duration: listener.duration,
                point: listener.point,
                bearing: listener.bearing,
                active: true,
                received: false,
                reading: null,
                startedAt: listener.start,
                expiredAt: null,
                endedAt: null
            })),
            transmitter: null,
            plan: {},
            readings: [],
            events: [{ type: 'match-start', tick: 0, limit: this.config.limit }]
        };
    }

    job(key) {
        const job = this.state.jobs.find(item => item.key === key);
        if (!job) throw new Error(`未知申报：${key}`);
        return job;
    }

    emit(event) {
        this.state.events.push(event);
        return event;
    }

    revealedSilencesAt(tick) {
        return this.state.silences.filter(q => q.revealed && q.start <= tick && tick < q.end);
    }

    isBlocked(tick) {
        return this.revealedSilencesAt(tick).length > 0;
    }

    revealAt(tick) {
        for (const silence of this.state.silences) {
            if (!silence.revealed && silence.announceAt <= tick) {
                silence.revealed = true;
                this.emit({
                    type: 'silence-announced',
                    tick,
                    id: silence.id,
                    interval: [silence.start, silence.end],
                    announceAt: silence.announceAt
                });
            }
        }
    }

    makePlan(tick) {
        const completed = new Set();
        const baseStarts = {};
        for (const job of this.state.jobs) {
            if (job.status === 'completed') {
                completed.add(job.key);
                baseStarts[job.key] = job.successfulStart;
            }
        }
        return planSchedule({
            jobs: this.state.jobs,
            limit: this.state.limit,
            silences: this.state.silences,
            now: tick,
            completed,
            baseStarts
        });
    }

    processSegment(active, slot, blocked) {
        const job = this.job(active.jobKey);
        const attempt = job.attempts[job.attempts.length - 1];

        if (blocked) {
            const quiet = this.revealedSilencesAt(slot)[0] ?? null;
            attempt.result = 'interrupted';
            attempt.interruptedAt = slot;
            job.status = 'pending';
            this.state.transmitter = null;
            this.emit({
                type: 'broadcast-interrupted',
                tick: slot,
                jobKey: job.key,
                station: job.station,
                start: active.start,
                attempt: attempt.index,
                silenceId: quiet?.id ?? null,
                interval: quiet ? [quiet.start, quiet.end] : null
            });
            return;
        }

        active.segments += 1;
        attempt.segments = active.segments;
        this.emit({
            type: 'broadcast-segment',
            tick: slot,
            jobKey: job.key,
            station: job.station,
            start: active.start,
            attempt: attempt.index,
            segmentIndex: active.segments - 1
        });

        if (active.segments === MESSAGE_TICKS) {
            const completedAt = slot + MESSAGE_TICKS - 1; // slot 是第二段起点，完成刻为 slot+1。
            attempt.result = 'completed';
            attempt.completedAt = completedAt;
            job.status = 'completed';
            job.completedAt = completedAt;
            job.successfulStart = active.start;
            this.state.transmitter = null;
            this.emit({
                type: 'broadcast-complete',
                tick: completedAt,
                jobKey: job.key,
                station: job.station,
                start: active.start,
                attempt: attempt.index
            });
            this.deliverReading(job, completedAt);
        }
    }

    deliverReading(job, completedAt) {
        for (const listener of this.state.listeners) {
            if (!listener.active || listener.received || listener.station !== job.station)
                continue;
            // 必须从守听开始后完整覆盖起播刻至完成刻；半报不能拼接。
            if (job.successfulStart < listener.start)
                continue;
            if (completedAt > listener.start + listener.duration)
                continue;

            const bearing = listener.bearing !== undefined
                ? listener.bearing
                : this.bearingAt(job.station, completedAt, listener.point, job);
            const reading = {
                id: `reading-${this.state.readings.length + 1}`,
                station: job.station,
                tick: completedAt,
                at: listener.point.slice(),
                bearing,
                jobKey: job.key,
                start: job.successfulStart,
                mode: 'complete-continuous'
            };
            this.state.readings.push(reading);
            listener.received = true;
            listener.active = false;
            listener.endedAt = completedAt;
            listener.reading = reading;
            this.emit({
                type: 'bearing-recorded',
                tick: completedAt,
                listenerId: listener.id,
                station: job.station,
                readingId: reading.id
            });
        }
    }

    expireListeners() {
        const now = this.state.tick;
        for (const listener of this.state.listeners) {
            if (listener.active && now >= listener.start + listener.duration) {
                listener.active = false;
                listener.expiredAt = now;
                this.emit({
                    type: 'listen-expired',
                    tick: now,
                    listenerId: listener.id,
                    station: listener.station,
                    duration: listener.duration
                });
            }
        }
    }

    // 推进一个刻段；返回推进后的纯状态。
    step() {
        const tick = this.state.tick;
        if (tick >= this.state.limit || this.state.status === 'ended') {
            this.state.status = 'ended';
            return this.state;
        }

        this.revealAt(tick);
        const blocked = this.isBlocked(tick);
        const active = this.state.transmitter;

        if (active) {
            this.processSegment(active, tick, blocked);
        } else {
            const plan = this.makePlan(tick);
            this.state.plan = plan.starts;
            const startingKey = Object.entries(plan.starts).find(([, start]) => start === tick)?.[0];

            if (startingKey && !blocked) {
                const job = this.job(startingKey);
                const nextActive = { jobKey: startingKey, start: tick, segments: 0 };
                this.state.transmitter = nextActive;
                job.status = 'broadcasting';
                const attempt = {
                    index: job.attempts.length + 1,
                    start: tick,
                    segments: 0,
                    result: 'broadcasting'
                };
                job.attempts.push(attempt);
                this.emit({
                    type: 'broadcast-start',
                    tick,
                    jobKey: job.key,
                    station: job.station,
                    attempt: attempt.index
                });
                this.processSegment(nextActive, tick, false);
            } else {
                this.emit({
                    type: blocked ? 'silence-tick' : 'idle-tick',
                    tick,
                    ...(blocked ? { silences: this.revealedSilencesAt(tick).map(q => q.id) } : {})
                });
            }
        }

        this.state.tick = tick + 1;
        this.expireListeners();
        if (this.state.tick >= this.state.limit)
            this.state.status = 'ended';
        return this.state;
    }

    advanceTo(targetTick) {
        const target = Math.max(0, Math.min(targetTick, this.state.limit));
        while (this.state.tick < target && this.state.status === 'running')
            this.step();
        return this.state;
    }

    // 玩家/电脑在当前边界刻开始一个可跨多个推进步骤的原地守听会话。
    watch(station, duration, options = {}) {
        const listener = {
            id: options.id ?? `watch-${this.state.listeners.length + 1}`,
            station,
            start: options.start ?? this.state.tick,
            duration,
            point: Array.isArray(options.point) ? options.point.slice() : [0, 0],
            bearing: options.bearing,
            active: true,
            received: false,
            reading: null,
            startedAt: this.state.tick,
            expiredAt: null,
            endedAt: null
        };
        this.state.listeners.push(listener);
        this.emit({
            type: 'listen-started',
            tick: this.state.tick,
            listenerId: listener.id,
            station,
            duration
        });
        return listener;
    }

    runToEnd() {
        while (this.state.tick < this.state.limit && this.state.status === 'running')
            this.step();
        for (const listener of this.state.listeners) {
            if (listener.active) {
                listener.active = false;
                listener.expiredAt = this.state.limit;
                this.emit({
                    type: 'listen-ended-at-limit',
                    tick: this.state.limit,
                    listenerId: listener.id,
                    station: listener.station
                });
            }
        }
        this.state.status = 'ended';
        return this.state;
    }

    snapshot() {
        return structuredClone(this.state);
    }

    restore(snapshot) {
        this.state = structuredClone(snapshot);
        return this;
    }

    toJSON() {
        return JSON.stringify(this.state);
    }

    static fromSnapshot(input, snapshot, options = {}) {
        const match = new BroadcastMatch(input, options);
        match.restore(snapshot);
        return match;
    }

    static fromJSON(input, text, options = {}) {
        return BroadcastMatch.fromSnapshot(input, JSON.parse(text), options);
    }
}

export function runBroadcast(input, options = {}) {
    const match = createBroadcastMatch(input, options);
    return match.runToEnd();
}

// 电脑决策的室内排班适配：
// 1. 有现成现场确认机会时仍先确认；
// 2. 没有方位且当前公开排班显示本地连续两刻可收全一台时，开始原地守听；
// 3. 否则交回原有走位/确认规则。
export function decideIndoorComputer(match, options = {}) {
    const station = String(options.station ?? match.state.listeners[0]?.station ?? 'A');
    if (options.canConfirm)
        return { kind: 'confirm', station, reason: 'confirm-first' };
    if (options.hasBearing ?? match.state.readings.some(r => r.station === station))
        return options.fallback ? options.fallback() : { kind: 'wait', station, reason: 'bearing-held' };

    const tick = match.state.tick;
    const job = match.state.jobs.find(item => item.station === station && item.status !== 'completed');
    if (job) {
        const plan = match.makePlan(tick);
        if (plan.starts[job.key] === tick && !match.isBlocked(tick))
            return {
                kind: 'watch',
                station,
                duration: options.watchDuration ?? MESSAGE_TICKS,
                start: tick,
                reason: 'two-clear-ticks-complete'
            };
    }
    return options.fallback ? options.fallback() : { kind: 'move', station, reason: 'original-rules' };
}

export function canonicalBroadcastConfig(variant = 'first') {
    if (variant === 'first') {
        return {
            limit: 8,
            stations: [
                { id: 'A', phase: 0, validity: 6 },
                { id: 'B', phase: 1, validity: 2 },
                { id: 'C', phase: 5, validity: 2 }
            ],
            silences: [
                { id: 'pre-3-4', start: 3, end: 4, announceAt: 0 },
                { id: 'pre-6-8', start: 6, end: 8, announceAt: 0 }
            ],
            listeners: []
        };
    }
    if (variant === 'second') {
        return {
            limit: 8,
            stations: [
                { id: 'A', phase: 0, validity: 6 },
                { id: 'B', phase: 4, validity: 2 },
                { id: 'C', phase: 5, validity: 2 }
            ],
            silences: [
                { id: 'temporary-1-2', start: 1, end: 2, announceAt: 1 },
                { id: 'pre-6-8', start: 6, end: 8, announceAt: 0 }
            ],
            listeners: [
                { id: 'fixed-A-4', station: 'A', start: 0, duration: 4, point: [0, 0], bearing: { direction: 'replay-end' } }
            ]
        };
    }
    throw new Error(`未知标准局：${variant}`);
}
