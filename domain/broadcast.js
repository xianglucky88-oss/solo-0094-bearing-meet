import { course } from './course.js';
import { createRunner, act } from './runner.js';
import { describe } from './actions.js';
import { decide } from './opponent.js';
import { key } from './terrain.js';
import { requireThat, sequence } from './guard.js';
import { readBroadcastConfig } from './broadcast-config.js';
import { chooseCurrent, compareStation } from './broadcast-schedule.js';

export const SEATS = ['player', 'bot'];
export const SEAT_LABEL = { player: '玩家', bot: '对手' };
export const REVIEW_COST = 1;

export function createBroadcast(input, field = course(input), config = readBroadcastConfig(input, field)) {
    return {
        mode: 'broadcast',
        field,
        config,
        workOrder: config.workOrder,
        clock: 0,
        player: createRunner(field.start[0]),
        bot: createRunner(field.start[1]),
        announcements: [],
        reviews: [],
        trace: [],
        frames: [],
        log: [],
        pending: { player: null, bot: null },
        finale: null,
        ended: false,
    };
}

export function startBroadcast(input) {
    const field = course(input);
    const config = readBroadcastConfig(input, field);
    const initial = createBroadcast(input, field, config);
    return sequence(input.replay ?? [], 0, field.limit, '行动记录').reduce(broadcastTurn, initial);
}

// 复核资格：返回 null 表示可复核，否则返回中文原因。资格不符时调用方不得推进时钟。
export function reviewProblem(s, seat, id, acceptTick = s.clock) {
    const ann = s.announcements.find(a => a.id === id);
    if (!ann)
        return '该台尚未公告，不能复核。';
    if (ann.first.includes(seat))
        return '该台实际首证者不能复核。';
    if (s.reviews.some(r => r.seat === seat && r.id === id))
        return '每席每台只能复核一次。';
    if (key(s[seat].point) !== key(ann.point))
        return '须在公告台格现场复核。';
    const completeTick = acceptTick + REVIEW_COST;
    if (completeTick !== ann.tick + 1 && completeTick !== ann.tick + 2)
        return '复核须在公告后第一或第二刻完成。';
    if (completeTick > s.field.limit)
        return '复核完成刻超过比赛时限。';
    return null;
}

export function reviewStatus(s, seat, id, atTick = s.clock) {
    const reason = reviewProblem(s, seat, id, atTick);
    return { ok: reason === null, reason };
}

// 电脑在行动起点优先复核：多个合格台按台号择先。
export function botReviewChoice(s, atTick = s.clock) {
    const ids = s.field.beacons.map(b => b.id)
        .filter(id => s.announcements.some(a => a.id === id))
        .sort(compareStation);
    for (const id of ids)
        if (reviewProblem(s, 'bot', id, atTick) === null)
            return id;
    return null;
}

function settleReview(s, seat, action, tick) {
    const runner = s[seat];
    const point = runner.point.slice();
    s.reviews.push({ seat, id: action.id, point, tick });
    s[seat] = {
        ...runner,
        tick,
        events: [...runner.events, { tick, kind: 'review', id: action.id, point: point.slice(), outcome: '复核完成，加 2 分' }],
    };
}

function settleDue(s, tick) {
    for (const seat of SEATS) {
        const pending = s.pending[seat];
        if (!pending || pending.end !== tick)
            continue;
        if (pending.action.kind === 'review')
            settleReview(s, seat, pending.action, tick);
        else
            s[seat] = act(s.field, s[seat], pending.action);
        s.pending[seat] = null;
    }
}

function runBroadcastPhase(s, tick) {
    const candidates = [];
    for (const beacon of s.field.beacons) {
        if (s.announcements.some(a => a.id === beacon.id))
            continue;
        const proofTicks = SEATS.flatMap(seat => s[seat].finds.filter(f => f.id === beacon.id).map(f => f.tick));
        if (!proofTicks.length)
            continue;
        candidates.push({ id: beacon.id, point: beacon.point, firstTick: Math.min(...proofTicks) });
    }
    if (!candidates.length) {
        s.trace.push({ tick, type: 'idle' });
        return;
    }
    const chosen = chooseCurrent(s.config, s.field, candidates, tick);
    if (!chosen) {
        s.trace.push({ tick, type: 'empty', candidates: candidates.map(c => c.id) });
        return;
    }
    const candidate = candidates.find(c => c.id === chosen);
    const first = SEATS.filter(seat => s[seat].finds.some(f => f.id === chosen && f.tick === candidate.firstTick));
    const announcement = { id: chosen, point: candidate.point.slice(), tick, firstTick: candidate.firstTick, first };
    s.announcements.push(announcement);
    s.trace.push({ tick, type: 'announce', id: chosen, firstTick: candidate.firstTick, first: [...first] });
}

// 末刻只揭晓未公开确认及其三分：不发首证加分、不开放复核。
function runFinale(s, tick) {
    const revealed = [];
    for (const beacon of s.field.beacons) {
        if (s.announcements.some(a => a.id === beacon.id))
            continue;
        const confirmations = [];
        for (const seat of SEATS)
            for (const find of s[seat].finds)
                if (find.id === beacon.id)
                    confirmations.push({ seat, tick: find.tick, point: find.point.slice() });
        if (confirmations.length)
            revealed.push({ id: beacon.id, point: beacon.point.slice(), confirmations });
    }
    s.finale = { tick, revealed };
    s.trace.push({ tick, type: 'finale', revealed: revealed.map(r => r.id) });
}

// 电脑在某刻相位三受理行动：先复核，否则沿用原决策；完成刻不得越过玩家本行动的 horizon。
function scheduleBot(s, tick, horizonEnd) {
    if (s.pending.bot)
        return;
    const reviewId = botReviewChoice(s, tick);
    if (reviewId) {
        if (tick + REVIEW_COST <= horizonEnd)
            s.pending.bot = { action: { kind: 'review', id: reviewId }, start: tick, end: tick + REVIEW_COST };
        return;
    }
    const action = decide(s.field, s.bot);
    let cost;
    try {
        cost = describe(s.field, s.bot, action).cost;
    } catch {
        return;
    }
    if (tick + cost > horizonEnd)
        return; // 对手不能执行完成刻超出当前玩家刻的行动
    s.pending.bot = { action, start: tick, end: tick + cost };
}

export function seatScore(s, seat) {
    const runner = s[seat];
    const confirms = runner.finds.length;
    const first = s.announcements.filter(a => a.first.includes(seat)).length;
    const reviews = s.reviews.filter(r => r.seat === seat).length;
    return { confirms, first, reviews, points: confirms * 3 + first * 2 + reviews * 2 };
}

// 本席可见自己的全部确认分；对手确认分随台公告公开，公告后的确认在完成时公开；
// 终场未公告台的确认在揭晓时公开。复核分完成即公开。
export function publicBoard(s) {
    const player = seatScore(s, 'player');
    const announced = new Set(s.announcements.map(a => a.id));
    const finaleOpen = Boolean(s.finale);
    const botConfirms = s.bot.finds.filter(f => finaleOpen || announced.has(f.id)).length;
    const botFirst = s.announcements.filter(a => a.first.includes('bot')).length;
    const botReviews = s.reviews.filter(r => r.seat === 'bot').length;
    return {
        player,
        bot: {
            confirms: botConfirms,
            first: botFirst,
            reviews: botReviews,
            points: botConfirms * 3 + botFirst * 2 + botReviews * 2,
            hiddenConfirms: s.bot.finds.length - botConfirms,
        },
    };
}

function makeFrame(s, action) {
    const lastEvent = s.player.events.at(-1);
    const reviewEligible = s.announcements
        .map(a => a.id)
        .filter(id => reviewProblem(s, 'player', id, s.clock) === null);
    return {
        tick: s.clock,
        action: { kind: action.kind, id: action.id ?? '' },
        outcome: lastEvent?.outcome ?? '',
        announcements: s.announcements.map(a => ({ id: a.id, tick: a.tick, firstTick: a.firstTick, first: [...a.first], point: a.point.slice() })),
        reviewEligible,
        scores: publicBoard(s),
    };
}

// 每刻顺序：结算完成的行动 → 播公告（末刻揭晓）→ 受理新动作。
// 一次玩家指令跨越的所有整数刻都逐刻处理；慢行多耗的中间刻照常开窗，错过的时机不追补。
export function broadcastTurn(previous, action) {
    const s = structuredClone(previous);
    const { field } = s;
    requireThat(s.mode === 'broadcast', '广播引擎只处理广播赛。');
    requireThat(!s.ended && s.clock < field.limit, '比赛已结束。');
    const tick = s.clock;
    requireThat(s.player.tick === tick, '广播时钟与玩家行动刻不一致。');

    let cost;
    if (action && action.kind === 'review') {
        cost = REVIEW_COST;
        const problem = reviewProblem(s, 'player', action.id, tick);
        requireThat(problem === null, problem ?? '复核资格不符。');
    } else {
        cost = describe(field, s.player, action).cost;
    }
    requireThat(Number.isInteger(cost) && cost >= 1, '行动耗时无效。');
    requireThat(tick + cost <= field.limit, '这项行动会超过比赛时限。');

    const playerAction = structuredClone(action);
    s.pending.player = { action: playerAction, start: tick, end: tick + cost };
    s.log.push(playerAction);
    const end = tick + cost;

    // 相位三：与玩家同一受理窗口，电脑先安排本刻行动（完成刻不得越过玩家 horizon）。
    scheduleBot(s, tick, end);

    for (let k = tick + 1; k <= end; k++) {
        settleDue(s, k);
        if (k === field.limit)
            runFinale(s, k);
        else
            runBroadcastPhase(s, k);
        if (k < field.limit)
            scheduleBot(s, k, end);
    }

    s.clock = end;
    s.ended = end >= field.limit;
    s.frames.push(makeFrame(s, playerAction));
    return s;
}
