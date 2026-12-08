import { course } from './course.js';
import { start } from './match.js';
import { startBroadcast } from './broadcast.js';
import { readBroadcastConfig } from './broadcast-config.js';

// 素材加载分发：含 broadcast 工单走逐刻广播赛，否则沿用原赛制。
export function loadMatch(input) {
    const field = course(input);
    const broadcast = readBroadcastConfig(input, field);
    return broadcast ? startBroadcast(input) : start(input);
}
