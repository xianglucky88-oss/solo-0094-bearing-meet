import { integer, sequence, requireThat } from './guard.js';
import { key } from './terrain.js';

const blank = () => ({ staked: 0, refunded: 0, refunds: [] });

export const ledger = runner => runner.wager ?? {};

export function stationLedger(runner, id) {
    return ledger(runner)[id] ?? blank();
}

export function totalStaked(runner) {
    return Object.values(ledger(runner)).reduce((sum, row) => sum + row.staked, 0);
}

export function totalRefunded(runner) {
    return Object.values(ledger(runner)).reduce((sum, row) => sum + row.refunded, 0);
}

export function outstanding(runner, id) {
    const row = ledger(runner)[id];
    return row ? row.staked - row.refunded : 0;
}

export function totalOutstanding(runner) {
    return Object.values(ledger(runner)).reduce((sum, row) => sum + (row.staked - row.refunded), 0);
}

export function stake(wager, id, tick) {
    const row = wager[id] ?? blank();
    return { ...wager, [id]: { ...row, staked: row.staked + 1 } };
}

export function refund(wager, id, tick, amount = 1) {
    const row = wager[id] ?? blank();
    return {
        ...wager,
        [id]: { ...row, refunded: row.refunded + amount, refunds: [...row.refunds, ...Array(amount).fill(tick)] },
    };
}

export function rejectedAt(runner, id, point) {
    return runner.rejected.some(row => row.id === id && key(row.point) === key(point));
}

// 工单：每台可设退分上限 cap 与从当刻起的期限 ticks，均可选；全局期限不越赛限。
export function parseOrders(input, limit) {
    const result = {};
    if (input.orders === undefined)
        return result;
    sequence(input.orders, 0, 8, '工单');
    const seen = new Set();
    for (const order of input.orders) {
        requireThat(order && ['A', 'B', 'C'].includes(order.id), '工单号须为 A、B、C。');
        requireThat(!seen.has(order.id), '同一台号只能有一张工单。');
        seen.add(order.id);
        const entry = {};
        if (order.cap !== undefined)
            entry.cap = integer(order.cap, 0, 99, '退分上限');
        if (order.ticks !== undefined)
            entry.ticks = integer(order.ticks, 1, 8, '工单期限');
        result[order.id] = entry;
    }
    return result;
}

export function orderCap(field, id) {
    return field.orders?.[id]?.cap ?? null;
}

export function orderDeadline(field, id, now) {
    const ticks = field.orders?.[id]?.ticks ?? 8;
    return Math.min(now + ticks, field.limit);
}

// 本次有效听测实际可退的押分：受剩余押分与工单上限双重约束；未设上限只要求缩小。
export function refundable(field, runner, id) {
    const row = ledger(runner)[id];
    const due = row ? row.staked - row.refunded : 0;
    if (due <= 0)
        return 0;
    const cap = orderCap(field, id);
    if (cap === null)
        return due;
    return Math.max(0, Math.min(due, cap - row.refunded));
}
