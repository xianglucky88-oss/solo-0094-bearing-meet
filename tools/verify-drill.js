import assert from 'node:assert/strict';
import { drillField } from '../domain/drill-field.js';
import { runDrill } from '../domain/drill-engine.js';
import { solveDrill } from '../domain/drill-solver.js';
import { drillSample } from '../domain/drill-sample.js';
import { drillProduct } from '../domain/index.js';

export function verifyDrill(view) {
    const source = drillSample();
    const field = drillField(source);

    // 场地基线：全开 5×5、角落起点、负重均一、力矩限零。
    assert.equal(field.size, 5);
    assert.deepEqual(field.start, [0, 0]);
    assert.equal(field.blocked.size, 0);
    assert.equal(field.loads.A, 1);
    assert.equal(field.loads.B, 1);
    assert.equal(field.torqueLimit, 0);
    assert.equal(field.armAt([1, 0]), -1);
    assert.equal(field.armAt([3, 4]), 1);

    // A 于第 0、1 拍发射。
    const beaconA = field.beacon('A');
    assert.deepEqual([0, 1, 2].map(t => ({ t, on: ((t + 6 - beaconA.offset) % 6 < 2) })),
        [{ t: 0, on: true }, { t: 1, on: true }, { t: 2, on: false }]);

    // 情形一：力矩限零，两席同步上台/取证/回岸 —— 第二拍（刻1）甲得 A 读数、乙确认 B，末拍双双在岸。
    const ok = runDrill(field, { A: source.planA, B: source.planB });
    assert.equal(ok.satisfied.size, 2);
    assert.deepEqual(ok.seats.A.readings, [{ id: 'A', at: [1, 0], tick: 1 }]);
    assert.deepEqual(ok.seats.B.confirms, [{ id: 'B', at: [3, 4], tick: 2 }]);
    assert.ok(ok.seats.A.onShore && ok.seats.B.onShore);
    assert.deepEqual(ok.seats.A.point, [0, 0]);
    assert.deepEqual(ok.seats.B.point, [0, 0]);
    assert.ok(ok.logs.every(l => l.stable));

    // 情形二：乙第二拍提早回岸，甲虽在发射窗内也跌落丢证（限 0）。
    const earlyReturn = [
        { kind: 'move', point: [3, 4] },
        { kind: 'move', point: [0, 0] },
        { kind: 'wait' },
    ];
    const dropped = runDrill(field, { A: source.planA, B: earlyReturn });
    assert.equal(dropped.seats.A.events[1].collapsed, true);
    assert.equal(dropped.seats.A.readings.length, 0);
    assert.equal(dropped.satisfied.size, 0);
    assert.ok(dropped.requirementNotes['listen:A:A'].some(n => n.text === '倾倒丢证'));

    // 情形三：力矩限改一，同样动作甲能留台取证。
    const field1 = drillField({ ...source, torqueLimit: 1 });
    const held = runDrill(field1, { A: source.planA, B: earlyReturn });
    assert.equal(held.seats.A.events[1].collapsed, false);
    assert.equal(held.seats.A.readings.length, 1);
    assert.equal(held.satisfied.get('listen:A:A'), 1);

    // 电脑求解：甲固定时，乙可被安排出合法方案，最后必需取证不晚于第 2 刻。
    const solved = solveDrill(field, source.planA);
    assert.equal(solved.solved, true);
    assert.ok(solved.lastEvidenceTick <= 2);
    const replayed = runDrill(field, { A: source.planA, B: solved.planB });
    assert.equal(replayed.satisfied.size, 2);
    assert.ok(replayed.seats.A.onShore && replayed.seats.B.onShore);

    // 无解也可手填复盘：区分发射窗没开与倾倒丢证。
    const closedWindow = drillField({
        ...source,
        required: [
            { kind: 'listen', beacon: 'A', seat: 'A', ticks: [3, 4] },
            { kind: 'confirm', beacon: 'B', seat: 'B', ticks: [1, 2] },
        ],
    });
    const noWindow = solveDrill(closedWindow, source.planA);
    assert.equal(noWindow.solved, false);
    assert.ok(noWindow.reason.window.length > 0);

    const sameSign = drillField({ ...source, platform: [{ point: [1, 0], arm: 1 }, { point: [3, 4], arm: 1 }], torqueLimit: 0 });
    const noBalance = solveDrill(sameSign, source.planA);
    assert.equal(noBalance.solved, false);
    assert.equal(noBalance.reason.window.length, 0);

    // 视图仍可渲染并产出图、表或下载文件。
    const result = view.read(ok, {});
    assert.ok(result.art?.svg || result.art?.rgba?.length || result.columns || result.files);
    if (view.id === 'drill-save') {
        const file = result.files[0];
        const reopened = drillProduct.load(JSON.parse(file.body));
        assert.equal(reopened.satisfied.size, 2);
    }
    return result;
}
