export function emitting(beacon, tick) { return (tick + 6 - beacon.offset) % 6 < 2; }
export function windowWait(beacon, tick) { for (let i = 0; i < 6; i++)
    if (emitting(beacon, tick + i))
        return i; }
