import { jsonFile } from './format.js';

const pointList = set => [...set].map(id => id.split(',').map(Number));

// 广播赛导出：保留广播工单与玩家指令，回导后按同一时钟、排班与电脑规则复算并可续赛。
export function broadcastReplayFile(state) {
    const { field, workOrder, log } = state;
    const source = {
        version: 1,
        seed: field.seed,
        size: field.size,
        limit: field.limit,
        rough: pointList(field.rough),
        blocked: pointList(field.blocked),
        broadcast: workOrder,
        replay: log,
    };
    return jsonFile('bearing-meet-broadcast', source, '导出广播赛况 JSON');
}
