// 广播排期：已确认且未公告的台在本刻及剩余时隙竞争。
// 第一目标是播出台数最多（二分匹配求最大基数）；
// 第二目标逐刻比较台号，台号按字典序，空档排在所有台号之后。
// 每个刻只兑现当前刻的选择（chooseCurrent），下一刻用最新状态重算。

export function compareStation(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}

// Kuhn 增广：求 stationIds 与 slots 之间的最大匹配数。
function matchingSize(stationIds, slots, feasible) {
    const owner = new Map(); // slot -> station id
    const augment = (id, seen) => {
        for (const tick of slots) {
            if (seen.has(tick) || !feasible(id, tick))
                continue;
            seen.add(tick);
            const current = owner.get(tick);
            if (current === undefined || augment(current, seen)) {
                owner.set(tick, id);
                return true;
            }
        }
        return false;
    };
    let count = 0;
    for (const id of stationIds)
        if (augment(id, new Set()))
            count++;
    return count;
}

// 返回 Map<tick, stationId | null>：在最大播出台数前提下的逐刻字典序最优排期。
export function lexSchedule(stationIds, slots, feasible) {
    const ids = [...stationIds].sort(compareStation);
    const maximum = matchingSize(ids, slots, feasible);
    const assignment = new Map();
    const remaining = new Set(ids);
    let placed = 0;
    for (const tick of slots) {
        const labels = ids.filter(id => remaining.has(id) && feasible(id, tick)).sort(compareStation);
        let picked = null;
        for (const id of labels) {
            const rest = ids.filter(x => remaining.has(x) && x !== id);
            const later = slots.filter(t => t > tick);
            if (placed + 1 + matchingSize(rest, later, feasible) === maximum) {
                picked = id;
                break;
            }
        }
        if (picked !== null) {
            assignment.set(tick, picked);
            remaining.delete(picked);
            placed++;
        } else {
            assignment.set(tick, null); // 空档：排在同刻所有台号之后
        }
    }
    return assignment;
}

// candidates: [{ id, firstTick }]；config 来自 broadcast-config。
// 只返回当前刻 k 实际兑现的台号，空档返回 null；赛限刻（末刻）不参与广播。
export function chooseCurrent(config, field, candidates, k) {
    if (k >= field.limit)
        return null;
    const byId = new Map(candidates.map(c => [c.id, c]));
    const slots = [];
    for (let t = k; t < field.limit; t++)
        slots.push(t);
    const feasible = (id, tick) => {
        const candidate = byId.get(id);
        if (!candidate)
            return false;
        if (tick < candidate.firstTick + config.delay)
            return false;
        if (!config.seatSet.has(tick))
            return false;
        return config.permits[id]?.has(tick) === true;
    };
    const plan = lexSchedule(candidates.map(c => c.id), slots, feasible);
    return plan.get(k) ?? null;
}
