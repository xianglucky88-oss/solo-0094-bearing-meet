import { key } from './terrain.js';
import { emitting } from './signals.js';
import { seatIds, seatNames } from './drill-field.js';

// 开格台面的合法移动：一拍可迁至网格内任意非封闭格（可同格、无慢行）。
// 原定向赛的四邻移动仅限原赛事；演练首版按工单“开格”语义处理。
export function legalMoves(field, point) {
    return field.open.filter(p => key(p) !== key(point));
}

export function legalAction(field, seat, action) {
    if (!action || typeof action.kind !== 'string')
        return { ok: false, reason: '未知指令。' };
    if (action.kind === 'wait')
        return { ok: true };
    if (action.kind === 'move') {
        const point = action.point;
        if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isInteger))
            return { ok: false, reason: '移动目标须为整数坐标。' };
        if (!field.open.some(p => key(p) === key(point)))
            return { ok: false, reason: '只能迁至网格内开放格。' };
        return { ok: true };
    }
    if (action.kind === 'listen' || action.kind === 'confirm') {
        if (!field.beacon(action.id))
            return { ok: false, reason: `信标 ${action.id ?? ''} 不存在。` };
        return { ok: true };
    }
    return { ok: false, reason: '未知指令。' };
}

export function createSeat(field, id) {
    return {
        id,
        name: seatNames[id],
        point: field.start.slice(),
        onShore: true,
        retreat: field.start.slice(),      // 本次上台前最后的岸格
        readings: [],                       // 有效监听读数
        confirms: [],                       // 成功确认记录
        events: [],
    };
}

export function createDrill(field, plan = {}) {
    const seats = Object.fromEntries(seatIds.map(id => [id, createSeat(field, id)]));
    return {
        field,
        tick: 0,
        seats,
        plan: {
            A: Array.isArray(plan.A) ? plan.A : [],
            B: Array.isArray(plan.B) ? plan.B : [],
        },
        // 已满足的必需项 key -> 取证刻
        satisfied: new Map(),
        // 每项必需取证的失效原因（发射窗未开 / 倾倒丢证 / 错误确认 / 错过许可拍）
        requirementNotes: Object.fromEntries(field.required.map(r => [r.key, []])),
        logs: [],
        finished: false,
        verdict: '',
    };
}

const actionLabel = { move: '移动', wait: '等候', listen: '监听', confirm: '确认' };

function note(state, requirement, text) {
    if (state.requirementNotes[requirement.key])
        state.requirementNotes[requirement.key].push({ tick: state.tick, text });
}

// 执行一拍：两席各自一个动作，先结算动作与位置，再按动作后仍在台的人计算力矩。
export function step(state) {
    const field = state.field;
    const tick = state.tick;
    const perSeat = {};

    for (const id of seatIds) {
        const seat = state.seats[id];
        const raw = state.plan[id][tick];
        let action = raw;
        let waited = false;
        let reason = '';
        if (!action) {
            action = { kind: 'wait' };
        }
        else {
            const check = legalAction(field, seat, action);
            if (!check.ok) {
                reason = check.reason;
                action = { kind: 'wait' };
                waited = true;
            }
        }

        const from = seat.point.slice();
        let point = from.slice();
        if (action.kind === 'move')
            point = action.point.slice();

        const ontoPlatform = field.isPlatform(point);
        // 记录动作后位置；力矩与退处在统一结算后再定。
        perSeat[id] = {
            seat, raw, action, waited, reason, from, point,
            ontoPlatform,
            listening: action.kind === 'listen',
            confirming: action.kind === 'confirm',
            collapsed: false,
            outcome: '',
        };
    }

    // 动作后仍在台的人参与力矩加总；岸上（含岸格起点）不计。
    let torque = 0;
    for (const id of seatIds) {
        const item = perSeat[id];
        if (item.ontoPlatform)
            torque += field.loads[id] * field.armAt(item.point);
    }
    const stable = Math.abs(torque) <= field.torqueLimit;

    for (const id of seatIds) {
        const item = perSeat[id];
        const { seat, action } = item;
        let point = item.point.slice();

        if (!stable && item.ontoPlatform) {
            // 超限：台上人退至本次上台前最后的岸格（换台不换退处）。
            item.collapsed = true;
            point = seat.retreat.slice();
            item.outcome = '倾倒退岸';
        }

        const nowOnShore = !field.isPlatform(point);
        const event = {
            tick,
            seat: id,
            kind: item.waited ? 'wait' : action.kind,
            intended: item.waited ? item.raw?.kind ?? '' : action.kind,
            id: action.id ?? '',
            from: item.from.slice(),
            point: point.slice(),
            torque,
            stable,
            collapsed: item.collapsed,
            outcome: item.outcome,
            waited: item.waited,
            reason: item.reason,
        };

        if (item.waited)
            event.outcome = `等待（原指令不可执行：${item.reason}）`;
        else if (action.kind === 'move')
            event.outcome = item.collapsed ? '倾倒退岸' : (nowOnShore ? '回到岸上' : '登上台面');
        else if (action.kind === 'wait')
            event.outcome = '等候';

        // 监听：稳时按开始刻与按键格出证；倾倒则监听作废。
        if (item.listening) {
            if (item.collapsed) {
                event.outcome = '倾倒丢证（监听作废）';
                for (const r of field.required)
                    if (r.kind === 'listen' && r.beacon === action.id && r.seat === id)
                        note(state, r, '倾倒丢证');
            }
            else if (!item.ontoPlatform) {
                event.outcome = '岸上无台面读数';
            }
            else {
                const beacon = field.beacon(action.id);
                if (emitting(beacon, tick)) {
                    const reading = { id: beacon.id, at: item.point.slice(), tick };
                    seat.readings.push(reading);
                    event.outcome = `收到 ${beacon.id} 读数`;
                    satisfy(state, r => r.kind === 'listen' && r.beacon === beacon.id && r.seat === id, tick, point);
                }
                else {
                    event.outcome = '发射窗口未开（听空）';
                    for (const r of field.required)
                        if (r.kind === 'listen' && r.beacon === action.id && r.seat === id)
                            note(state, r, '发射窗口未开');
                }
            }
        }

        // 确认：按结束刻计分；倾倒则确认作废。
        if (item.confirming) {
            if (item.collapsed) {
                event.outcome = '倾倒丢证（确认作废）';
                for (const r of field.required)
                    if (r.kind === 'confirm' && r.beacon === action.id && r.seat === id)
                        note(state, r, '倾倒丢证');
            }
            else if (!item.ontoPlatform) {
                event.outcome = '岸上无法确认';
            }
            else {
                const beacon = field.beacon(action.id);
                const hit = key(beacon.point) === key(item.point);
                if (hit) {
                    const record = { id: beacon.id, at: item.point.slice(), tick: tick + 1 };
                    seat.confirms.push(record);
                    event.outcome = `确认 ${beacon.id} 成功`;
                    satisfy(state, r => r.kind === 'confirm' && r.beacon === beacon.id && r.seat === id, tick + 1, point);
                }
                else {
                    event.outcome = `台号 ${beacon.id} 不在此格`;
                    for (const r of field.required)
                        if (r.kind === 'confirm' && r.beacon === beacon.id && r.seat === id)
                            note(state, r, '错误确认');
                }
            }
        }

        // 更新退处：动作后稳立于台面，则退处保持本次上台前的岸格（换台不换退处）；
        // 仅当本人在岸上时，岸格才更新为当前格。
        seat.point = point;
        seat.onShore = nowOnShore;
        if (nowOnShore)
            seat.retreat = point.slice();
        seat.events.push(event);
    }

    state.logs.push({ tick, torque, stable });
    state.tick = tick + 1;
    finalize(state);
    return state;
}

function satisfy(state, match, atTick) {
    for (const r of state.field.required) {
        if (state.satisfied.has(r.key))
            continue;
        if (!match(r))
            continue;
        if (!r.ticks.includes(state.tick)) {
            note(state, r, `取证刻 ${state.tick} 不在许可拍 ${r.ticks.join('/')}`);
            continue;
        }
        state.satisfied.set(r.key, atTick);
    }
}

export function runDrill(field, plan) {
    const state = createDrill(field, plan);
    const maxTicks = Math.max(field.horizon, state.plan.A.length, state.plan.B.length);
    const ticks = Math.min(maxTicks, field.horizon);
    while (state.tick < ticks)
        step(state);
    finalize(state, true);
    return state;
}

export function finalize(state, explicit = false) {
    const field = state.field;
    const allEvidence = state.satisfied.size === field.required.length;
    const bothAshore = seatIds.every(id => state.seats[id].onShore);
    const outOfTime = state.tick >= field.horizon;
    const plansDone = state.tick >= Math.max(state.plan.A.length, state.plan.B.length);

    if (allEvidence && bothAshore && (explicit || plansDone || outOfTime)) {
        state.finished = true;
        const lastTick = Math.max(...[...state.satisfied.values()]);
        state.verdict = allEvidence ? '取证完成，两席回岸。' : '';
        state.lastEvidenceTick = lastTick;
    }
    if (outOfTime) {
        state.finished = true;
        if (!allEvidence)
            state.verdict = '六拍用尽仍有必需取证未完成。';
        else if (!bothAshore)
            state.verdict = '取证完成但末拍两席未全部回岸。';
    }
}

export const drillActionLabel = actionLabel;
