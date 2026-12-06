import { key } from './terrain.js';
import { emitting } from './signals.js';
import { createDrill, step } from './drill-engine.js';
import { seatIds } from './drill-field.js';

const rank = { wait: 0, move: 1, listen: 2, confirm: 3 };

// 乙动作的稳定次序：等候 < 移动（按坐标） < 监听（按台号） < 确认（按台号）。
// 求解只关心取证与回岸，移动目标裁剪为岸格、台面格与信标格：
// 监听/确认只能在台面信标格发生，回岸只能到岸格，迁到其他开放格不产生任何收益。
export function orderBActions(field, point) {
    const actions = [{ kind: 'wait' }];
    const targets = relevantCells(field);
    for (const target of targets)
        if (key(target) !== key(point))
            actions.push({ kind: 'move', point: target.slice() });
    for (const beacon of field.beacons) {
        actions.push({ kind: 'listen', id: beacon.id });
        actions.push({ kind: 'confirm', id: beacon.id });
    }
    return actions.sort(compareActions);
}

function relevantCells(field) {
    const cells = new Map();
    const add = p => cells.set(key(p), p.slice());
    add(field.start);
    for (const p of field.open)
        if (field.isPlatform(p))
            add(p);
    for (const b of field.beacons)
        add(b.point);
    return [...cells.values()];
}

export function compareActions(a, b) {
    if (rank[a.kind] !== rank[b.kind])
        return rank[a.kind] - rank[b.kind];
    if (a.kind === 'move')
        return key(a.point).localeCompare(key(b.point));
    return String(a.id).localeCompare(String(b.id));
}

// 电脑只安排乙席：甲席沿用手填（或全等候），乙席在每一拍只选合法动作。
// 目标：① 最早完成最后一项必需取证；② 同等时机下乙动作序列字典序最小；
// 硬约束：六拍内全部必需取证完成，且末拍两席均回岸。
export function solveDrill(field, planA = []) {
    const fixedA = Array.from({ length: field.horizon }, (_, t) => planA[t] ?? { kind: 'wait' });
    let best = null;

    const memo = new Set();

    function signature(state) {
        const seat = id => `${key(state.seats[id].point)}:${state.seats[id].readings.length}:${state.seats[id].confirms.length}`;
        const done = [...state.satisfied.keys()].sort().join('|');
        return `${state.tick}|${seat('A')}|${seat('B')}|${done}`;
    }

    function search(state) {
        if (state.tick >= field.horizon) {
            consider(state);
            return;
        }
        const sig = signature(state);
        if (memo.has(sig))
            return;
        memo.add(sig);

        // 剪枝：当前最佳的最后取证刻已不可能被追平或超越。
        const remaining = field.required.length - state.satisfied.size;
        if (best && remaining > 0 && state.tick + remaining > best.lastEvidenceTick)
            return;

        const bPoint = state.seats.B.point;
        const choices = orderBActions(field, bPoint);
        for (const bAction of choices) {
            const next = cloneState(state);
            next.plan.A[next.tick] = fixedA[next.tick];
            next.plan.B[next.tick] = bAction;
            step(next);
            // 提前结束：全部取证已满足且两席已回岸，后续只可能拖晚完成刻。
            if (next.satisfied.size === field.required.length && seatIds.every(id => next.seats[id].onShore)) {
                consider(next);
                continue;
            }
            search(next);
        }
    }

    function consider(state) {
        if (state.satisfied.size !== field.required.length)
            return;
        if (!seatIds.every(id => state.seats[id].onShore))
            return;
        const lastTick = Math.max(...[...state.satisfied.values()]);
        const candidate = {
            planB: state.plan.B.slice(0, state.tick),
            lastEvidenceTick: lastTick,
            endTick: state.tick,
        };
        if (!best || candidate.lastEvidenceTick < best.lastEvidenceTick
            || (candidate.lastEvidenceTick === best.lastEvidenceTick && lexSmaller(candidate.planB, best.planB)))
            best = candidate;
    }

    search(createDrill(field, { A: fixedA, B: [] }));
    return best ? { solved: true, ...best } : { solved: false, planB: [], reason: noSolutionReason(field, fixedA) };
}

function lexSmaller(a, b) {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
        const cmp = compareActions(a[i] ?? { kind: 'wait' }, b[i] ?? { kind: 'wait' });
        if (cmp !== 0)
            return cmp < 0;
    }
    return false;
}

function cloneState(state) {
    return {
        ...state,
        seats: Object.fromEntries(seatIds.map(id => [id, {
            ...state.seats[id],
            point: state.seats[id].point.slice(),
            retreat: state.seats[id].retreat.slice(),
            readings: state.seats[id].readings.map(r => ({ ...r, at: r.at.slice() })),
            confirms: state.seats[id].confirms.map(r => ({ ...r, at: r.at.slice() })),
            events: [],
        }])),
        plan: { A: state.plan.A.slice(), B: state.plan.B.slice() },
        satisfied: new Map(state.satisfied),
        requirementNotes: Object.fromEntries(Object.entries(state.requirementNotes).map(([k, v]) => [k, v.map(x => ({ ...x }))])),
        logs: [],
    };
}

// 无解复盘：区分发射窗没开与倾倒丢证。
// 以乙全程在岸（不施加反向力矩）的最有利配合重放，仍出现的台上倾倒即为结构性丢证。
function noSolutionReason(field, planA) {
    const windowIssues = [];
    for (const r of field.required) {
        if (r.kind === 'listen' && !r.ticks.some(t => field.beacons.some(b => b.id === r.beacon && emitting(b, t))))
            windowIssues.push(`${r.seat === 'A' ? '甲' : '乙'}听 ${r.beacon}`);
    }

    const probe = createDrill(field, { A: planA, B: [] });
    const collapseIssues = [];
    const seenCollapse = new Set();
    while (probe.tick < field.horizon) {
        step(probe);
        const log = probe.logs.at(-1);
        if (!log.stable)
            for (const id of seatIds) {
                const event = probe.seats[id].events.find(e => e.tick === log.tick && e.collapsed);
                if (event) {
                    const label = `${id === 'A' ? '甲' : '乙'}席 t${log.tick} 倾倒`;
                    if (!seenCollapse.has(label)) {
                        seenCollapse.add(label);
                        collapseIssues.push(label);
                    }
                }
            }
    }

    const hint = windowIssues.length
        ? '存在许可拍内发射窗全程未开的必需监听。'
        : collapseIssues.length
            ? '力矩超限导致台上倾倒丢证，调整负重、力臂或上限后再试。'
            : '在合法动作空间内无法同时满足取证与回岸约束。';
    return { window: windowIssues, collapse: collapseIssues, hint };
}
