// 双席演练首版示例，即工单验收场景：
// 全开 5×5 平地、原角落起点 (0,0)、负重均一、力矩限零；
// (1,0) 力臂 -1 放 A，(3,4) 力臂 +1 放 B；A 于第 0、1 拍发射。
export const drillSample = () => ({
    version: 1,
    mode: 'drill',
    size: 5,
    blocked: [],
    platform: [
        { point: [1, 0], arm: -1 },
        { point: [3, 4], arm: 1 },
    ],
    loads: { A: 1, B: 1 },
    torqueLimit: 0,
    beacons: [
        { id: 'A', point: [1, 0], offset: 0 },
        { id: 'B', point: [3, 4], offset: 2 },
    ],
    required: [
        { kind: 'listen', beacon: 'A', seat: 'A', ticks: [1] },
        { kind: 'confirm', beacon: 'B', seat: 'B', ticks: [1, 2] },
    ],
    // 甲固定：上台、听 A、回岸。
    planA: [
        { kind: 'move', point: [1, 0] },
        { kind: 'listen', id: 'A' },
        { kind: 'move', point: [0, 0] },
    ],
    // 乙同步：上台、确认 B、回岸。
    planB: [
        { kind: 'move', point: [3, 4] },
        { kind: 'confirm', id: 'B' },
        { kind: 'move', point: [0, 0] },
    ],
});
