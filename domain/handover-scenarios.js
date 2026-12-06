export const firstHandoverArchive = (bTick = 31) => ({
    version: 1,
    field: {
        version: 1,
        seed: 12720,
        size: 5,
        limit: 38,
        rough: [[1, 0]],
        blocked: [],
        exchangeWindows: { A: [23, 23], B: [bTick, bTick], C: [37, 37] },
    },
    seats: [{
        id: 'UL',
        name: '左上席',
        station: [0, 0],
        point: [1, 0],
        tick: 21,
        certificates: ['A'],
        confirmed: ['A'],
        obtained: ['A'],
        known: { B: [2, 0], C: [0, 2] },
        receipts: [],
        events: [],
    }],
});

export const secondHandoverArchive = () => ({
    version: 1,
    field: {
        version: 1,
        seed: 1859,
        size: 5,
        limit: 38,
        rough: [],
        blocked: [],
        exchangeWindows: { A: [11, 16] },
    },
    seats: [
        {
            id: 'UL',
            name: '左上席',
            station: [0, 0],
            point: [3, 2],
            tick: 10,
            certificates: ['A'],
            confirmed: ['A'],
            obtained: ['A'],
            known: { A: [3, 4] },
            receipts: [],
        },
        {
            id: 'LR',
            name: '右下席',
            station: [4, 4],
            point: [4, 4],
            tick: 10,
            certificates: ['A'],
            confirmed: ['A'],
            obtained: ['A'],
            known: { A: [3, 4] },
            receipts: [],
        },
    ],
});

export const handoverScenarios = [
    {
        id: 'seed-12720',
        label: '验收一 · 种子12720（B=31）',
        archive: firstHandoverArchive(31),
        summary: '左上席第21刻在慢行格 (1,0)，持 A；A/B/C 受理刻为 23/31/37。',
    },
    {
        id: 'seed-12720-b30',
        label: '变体 · B 受理刻提前到30',
        archive: firstHandoverArchive(30),
        summary: '先交 A 后无法在第30刻完成 B；最优实收序列为 A@23、C@37。',
    },
    {
        id: 'seed-1859-two-seats',
        label: '验收二 · 种子1859 双席 A 窗 [11,16]',
        archive: secondHandoverArchive(),
        summary: '第10刻两席均已确认 A 且交验账空；右下席11刻首交，左上席16刻交验。',
    },
];
