import assert from 'node:assert/strict';
import { start } from '../domain/match.js';
import { turn } from '../domain/match.js';
import { act, createRunner } from '../domain/runner.js';
import { decide } from '../domain/opponent.js';
import { candidates } from '../domain/evidence.js';
import { tourPointAt, tourConfirmHits, tourEmitting, buildTour } from '../domain/tour.js';
import { key } from '../domain/terrain.js';

// 验收场：4×4，巡回台绕方格 A(1,1) B(2,1) C(2,2) D(1,2)。
const A = [1, 1], B = [2, 1], C = [2, 2], D = [1, 2];
const fieldInput = ({ phase, dwells, rough = [], limit = 12 }) => ({
    version: 1, seed: 73, size: 5, limit, rough, blocked: [],
    tour: { route: [A, B, C, D], dwells, offset: 0, ...(phase === undefined ? {} : { phase }) },
});
const tourOf = state => state.field.beacons.find(b => b.kind === 'tour');

function section(name) { console.log(`— ${name}`); }

// 1. 路线构造校验
section('路线构造：四互异开格、邻站与首尾共边、每站至少两刻');
assert.throws(() => buildTour({ size: 5, blocked: new Set(), random: () => 0 }, { version: 1, tour: { route: [A, B, C], dwells: [2, 2, 2] } }), /巡回路线/);
assert.throws(() => buildTour({ size: 5, blocked: new Set(), random: () => 0 }, { version: 1, tour: { route: [A, B, C, A], dwells: [2, 2, 2, 2] } }), /互异/);
assert.throws(() => buildTour({ size: 5, blocked: new Set(), random: () => 0 }, { version: 1, tour: { route: [A, B, [3, 3], D], dwells: [2, 2, 2, 2] } }), /共边/);
assert.throws(() => buildTour({ size: 5, blocked: new Set(), random: () => 0 }, { version: 1, tour: { route: [A, B, C, D], dwells: [2, 1, 2, 2] } }), /停靠刻数/);
console.log('  非法路线全部拒绝');

// 2. 各停两刻的停靠区间与“站满先换站”
section('各停两刻：每站占用两刻，站满先换站再受理当刻动作');
{
    const state = start(fieldInput({ phase: 1, dwells: [2, 2, 2, 2] }));
    const tour = tourOf(state);
    assert.deepEqual(tourPointAt(tour, 0, 0), A);
    assert.deepEqual(tourPointAt(tour, 1, 0), B); // 实际从 B 发车
    assert.deepEqual(tourPointAt(tour, 1, 1), B);
    assert.deepEqual(tourPointAt(tour, 1, 2), C); // 第 2 刻已换站
    assert.deepEqual(tourPointAt(tour, 1, 6), A);
    assert.deepEqual(tourPointAt(tour, 1, 8), B); // 完成刻恰好发车：第 8 刻起步已在 B
    console.log('  相位 1 时刻 0/1 在 B，2/3 在 C，6/7 在 A，8 发车至 B');
}

// 3. 选手全流程：第 1 刻确认失败、A 仍是起始站 D 的当前候选；第 6 刻同格方位；第 7-8 刻确认成功留证
section('选手流程：失败确认只排除可验中起始站，同格方位后唯一命中，完成刻恰发车仍留证');
{
    const initial = start(fieldInput({ phase: 1, dwells: [2, 2, 2, 2], limit: 12 }));
    const tour = tourOf(initial);
    // 选手已抵达 A（[1,1]），先等一刻，第 1 刻在 A 开始确认，第 2 刻失败。
    initial.player.point = A.slice();
    let s = turn(initial, { kind: 'wait' });
    s = turn(s, { kind: 'confirm', id: 'T' });
    assert.equal(s.player.tick, 2);
    assert.equal(s.player.finds.length, 0);
    const rejected = s.player.rejected[0];
    assert.deepEqual(rejected.point, A);
    assert.equal(rejected.tick, 1);
    // 第 1 刻只有相位 0（起始 A）仍停在 A；相位 1/2/3 已换到各自下一站，故失败仅排除相位 0。
    assert.equal(tourConfirmHits(tour, 0, key(A), 1), true);
    assert.equal(tourConfirmHits(tour, 1, key(A), 1), false);
    assert.equal(tourConfirmHits(tour, 2, key(A), 1), false);
    assert.equal(tourConfirmHits(tour, 3, key(A), 1), false);
    // A 仍为起始站 D（相位 3）的当前候选：相位 3 在第 2 刻的实位正是 A。
    assert.deepEqual(tourPointAt(tour, 3, 2), A);
    const cells = candidates(s.field, s.player, 'T');
    assert.ok(cells.some(p => key(p) === key(A)), 'A 仍在候选格中');
    // 存活相位 1/2/3 的第 2 刻实位恰为 C/D/A。
    const surviving = [1, 2, 3];
    for (const p of surviving)
        assert.ok(cells.some(q => key(q) === key(tourPointAt(tour, p, s.player.tick))));
    assert.ok(!cells.some(q => key(q) === key(tourPointAt(tour, 0, s.player.tick))), '起始 A 假设已被排除');
    console.log(`  失败后候选格：${cells.map(p => p.join(',')).join(' / ')}（A 仍为起始站 D 的当前候选）`);

    // 选手在 A 等待至第 6 刻并听到同格方位（相位 1 在 6/7 刻位于 A）。
    while (s.player.tick < 6)
        s = turn(s, { kind: 'wait' });
    assert.equal(tourEmitting(tour, 6), true);
    s = turn(s, { kind: 'listen', id: 'T' });
    assert.equal(s.player.tick, 7);
    const reading = s.player.readings.at(-1);
    assert.equal(reading.sector, 8, '同格方位');
    assert.deepEqual(reading.actualPoint, A);
    // 同格方位后，只有真实相位 1 与读数相容。
    const afterListen = candidates(s.field, s.player, 'T');
    assert.equal(afterListen.length, 1);
    assert.deepEqual(afterListen[0], tourPointAt(tour, 1, 7));
    console.log(`  第 6 刻同格方位后候选：${afterListen[0].join(',')}`);

    // 第 7 刻确认，第 8 刻完成；恰好发车仍算成功，凭证留在 A 不跟车。
    s = turn(s, { kind: 'confirm', id: 'T' });
    assert.equal(s.player.tick, 8);
    const find = s.player.finds.at(-1);
    assert.deepEqual(find.point, A);
    assert.equal(find.tick, 8);
    assert.deepEqual(tourPointAt(tour, 1, 8), B, '第 8 刻车已在 B，凭证仍留在 A');
    // 成功后候选固定为验中格。
    assert.deepEqual(candidates(s.field, s.player, 'T'), [A]);
    console.log('  第 8 刻确认成功，凭证留在 A，车已发往 B');
}

// 4. 电脑场景一：C 于第 1 刻刚验空，B 为慢行格，候选 A/B/D；应等到第 2 刻在 C 验，即使一步能到 D
section('电脑场景一：在 C 等待至第 2 刻确认，不移步 D');
{
    const state = start(fieldInput({ phase: 1, dwells: [2, 2, 2, 2], rough: [B], limit: 12 }));
    const tour = tourOf(state);
    // 构造一个第 1 刻位于 C、且刚在 C 验空（失败于第 0 刻）的电脑。
    let bot = createRunner(C);
    bot = act(state.field, bot, { kind: 'confirm', id: 'T' }); // 0→1，C 在第 0 刻对相位 1 而言是 D，验空
    assert.equal(bot.tick, 1);
    assert.equal(bot.finds.length, 0);
    // 第 0 刻 C 上可验中的相位：相位 2（起始 C）。排除后剩 A/B/D = 0/1/3。
    const remaining = [0, 1, 3];
    for (const p of remaining)
        assert.equal(tourConfirmHits(tour, p, key(C), 0), false);
    assert.equal(tourConfirmHits(tour, 2, key(C), 0), true);
    const choice1 = decide(state.field, bot);
    assert.deepEqual(choice1, { kind: 'wait' }, '第 1 刻应等待');
    bot = act(state.field, bot, choice1);
    assert.equal(bot.tick, 2);
    const choice2 = decide(state.field, bot);
    assert.deepEqual(choice2, { kind: 'confirm', id: 'T' }, '第 2 刻在 C 确认');
    // 第 2 刻 C 上可验中的是相位 1（起始 B）。
    assert.equal(tourConfirmHits(tour, 1, key(C), 2), true);
    console.log('  电脑第 1 刻等待、第 2 刻在 C 验中起始站 B');
}

// 5. 电脑场景二：仅把 C 停靠改五刻，第 2 刻抵 C 无证据，赛限 5；立即验覆盖两个起始站，第 4 刻验覆盖三个
section('电脑场景二：立即验覆盖 2 个起始站，等待至第 4 刻验覆盖 3 个，应等待');
{
    const state = start(fieldInput({ phase: 1, dwells: [2, 2, 5, 2], limit: 8 }));
    const tour = tourOf(state);
    let bot = createRunner(C);
    bot.tick = 2; // 第 2 刻抵 C，无任何证据
    const all = [0, 1, 2, 3];
    const coverAt = t => all.filter(p => tourConfirmHits(tour, p, key(C), t));
    assert.deepEqual(coverAt(2).sort(), [1, 2], '第 2 刻立即验覆盖两个起始站');
    assert.deepEqual(coverAt(4).sort(), [0, 1, 2], '第 4 刻验覆盖三个起始站');
    const choice = decide(state.field, bot);
    assert.deepEqual(choice, { kind: 'wait' }, '覆盖更优，应等待而非立即确认');
    console.log('  覆盖数 2→3，电脑选择等待');
}

// 6. 重放核对：逐步读数、候选及首证可由同一素材复算
section('重放：同一素材复算逐步读数、候选与首证');
{
    const source = fieldInput({ phase: 1, dwells: [2, 2, 2, 2], limit: 16 });
    // 从起点 [0,0] 走到 A[1,1]，随后失败一次、在发射窗听同格方位、再确认成功。
    const replay = [
        { kind: 'move', point: [1, 0] },
        { kind: 'move', point: A },
        { kind: 'confirm', id: 'T' },      // 2→3，车在 B，验空
        { kind: 'wait' }, { kind: 'wait' }, { kind: 'wait' },
        { kind: 'listen', id: 'T' },       // 6→7，相位 1 在 6 刻位于 A，同格方位
        { kind: 'confirm', id: 'T' },      // 7→8，A 上确认成功，凭证留 A
    ];
    const played = replay.reduce(turn, start(source));
    const replayed = start({ ...source, replay });
    assert.deepEqual(replayed.player, played.player);
    assert.deepEqual(replayed.player.readings, played.player.readings);
    assert.deepEqual(replayed.player.finds, played.player.finds);
    assert.equal(replayed.player.readings.at(-1).sector, 8);
    assert.deepEqual(replayed.player.finds.at(-1).point, A);
    assert.equal(replayed.player.finds.at(-1).tick, 8);
    // 逐步候选在重放后仍可复算。
    for (const t of [0, 2, 4, 6]) {
        const partial = start({ ...source, replay: replay.slice(0, t) });
        assert.ok(Array.isArray(candidates(partial.field, partial.player, 'T')));
    }
    console.log(`  复算 ${played.player.events.length} 个事件、${played.player.readings.length} 条读数、首证刻 ${played.player.finds.at(-1).tick} 完全一致`);
}

// 7. 无巡回台时普通固定台照旧
section('兼容：无 tour 的素材仍只有三台固定台');
{
    const state = start({ version: 1, seed: 73, size: 5, limit: 30, rough: [], blocked: [] });
    assert.equal(state.field.beacons.length, 3);
    assert.ok(state.field.beacons.every(b => b.kind === 'fixed'));
    console.log('  固定台 A/B/C 照旧布设');
}

console.log('\n巡回信标全部验收通过。');
