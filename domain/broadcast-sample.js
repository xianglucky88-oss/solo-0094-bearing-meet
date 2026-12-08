// 广播赛示例工单：种子 52 的训练场中 B 台位于 [7,8]，对手在第 5 刻已实际首证 B；
// 工单把 B 台许可刻限定为第 15 刻（广播席每刻可用、延时 0），于是 B 在玩家沿
// 北侧通道步行 15 刻抵达台格的同一刻公告，首证者为对手。
// 回放只含 15 步移动：载入后停在第 15 刻，公告榜已列出 B（台格 7,8 / 首证刻 5 / 首证者 对手），
// 玩家正站在台格，“现场复核 B”按钮可用；点击后第 16 刻完成复核并加 2 分。
export const broadcastSample = () => ({
    version: 1,
    seed: 52,
    size: 9,
    limit: 30,
    rough: [[2, 3], [2, 4], [3, 4], [5, 3], [5, 4], [6, 4]],
    blocked: [[4, 3], [4, 4], [4, 5]],
    broadcast: {
        delay: 0,
        seatTicks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
        permits: {
            A: [],
            B: [15],
            C: [],
        },
    },
    replay: [
        { kind: 'move', point: [1, 0] },
        { kind: 'move', point: [2, 0] },
        { kind: 'move', point: [3, 0] },
        { kind: 'move', point: [4, 0] },
        { kind: 'move', point: [5, 0] },
        { kind: 'move', point: [6, 0] },
        { kind: 'move', point: [7, 0] },
        { kind: 'move', point: [7, 1] },
        { kind: 'move', point: [7, 2] },
        { kind: 'move', point: [7, 3] },
        { kind: 'move', point: [7, 4] },
        { kind: 'move', point: [7, 5] },
        { kind: 'move', point: [7, 6] },
        { kind: 'move', point: [7, 7] },
        { kind: 'move', point: [7, 8] },
    ],
});
