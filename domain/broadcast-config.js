import { integer, requireThat } from './guard.js';

// 赛场广播工单：非负整刻延时、广播席可用刻、各台许可刻。
// 规范形态为素材顶层的 broadcast 对象；同时容忍少量扁平别名，便于不同来源的工单。
const SEAT_KEYS = ['seatTicks', 'seats', 'broadcastTicks', 'seatAvailable', 'boothTicks', 'availableTicks', 'broadcastSeats'];
const PERMIT_KEYS = ['permits', 'permit', 'permitTicks', 'allowedTicks', 'stationPermits'];
const DELAY_KEYS = ['delay', 'delayTicks', 'lag', 'broadcastDelay'];

function firstDefined(raw, keys) {
    for (const key of keys)
        if (raw[key] !== undefined)
            return raw[key];
    return undefined;
}

function tickList(value, limit, label) {
    requireThat(Array.isArray(value), `${label}须为刻数数组。`);
    const ticks = value.map((tick, index) => {
        requireThat(Number.isInteger(tick), `${label}第 ${index + 1} 项须为整数刻。`);
        requireThat(tick >= 0 && tick <= limit, `${label}刻数须在 0–${limit} 之间。`);
        return tick;
    });
    return [...new Set(ticks)].sort((a, b) => a - b);
}

export function hasBroadcast(input) {
    return Boolean(input && (input.broadcast !== undefined || input.delay !== undefined || input.seatTicks !== undefined || input.permits !== undefined));
}

export function readBroadcastConfig(input, field) {
    const raw = input.broadcast ?? (hasBroadcast(input) ? input : null);
    if (!raw)
        return null;
    requireThat(typeof raw === 'object' && !Array.isArray(raw), '广播工单须为对象。');
    const delayValue = firstDefined(raw, DELAY_KEYS);
    requireThat(delayValue !== undefined, '广播工单缺少非负整刻延时 delay。');
    const delay = integer(delayValue, 0, Number.MAX_SAFE_INTEGER, '广播延时');
    const seatValue = firstDefined(raw, SEAT_KEYS);
    requireThat(seatValue !== undefined, '广播工单缺少广播席可用刻 seatTicks。');
    const seatTicks = tickList(seatValue, field.limit, '广播席可用刻');
    const seatSet = new Set(seatTicks);
    const permitValue = firstDefined(raw, PERMIT_KEYS) ?? {};
    requireThat(typeof permitValue === 'object' && !Array.isArray(permitValue), '各台许可刻须为台号到刻数数组的对象。');
    const permits = {};
    const permitTicks = {};
    for (const beacon of field.beacons) {
        const list = permitValue[beacon.id] ?? permitValue[String(beacon.id).toLowerCase()] ?? [];
        const ticks = tickList(list, field.limit, `台 ${beacon.id} 许可刻`);
        permitTicks[beacon.id] = ticks;
        permits[beacon.id] = new Set(ticks);
    }
    const workOrder = { delay, seatTicks, permits: Object.fromEntries(field.beacons.map(b => [b.id, permitTicks[b.id]])) };
    return { delay, seatTicks, seatSet, permits, permitTicks, workOrder };
}
