import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
    BroadcastMatch,
    canonicalBroadcastConfig,
    decideIndoorComputer,
    runBroadcast
} from '../domain/broadcast.js';

function completionMap(state) {
    return Object.fromEntries(
        state.jobs
            .filter(job => job.status === 'completed')
            .map(job => [job.station, job.completedAt])
    );
}

function broadcastLifecycle(state) {
    return state.events
        .filter(event => ['broadcast-start', 'broadcast-interrupted', 'broadcast-complete'].includes(event.type))
        .map(event => {
            if (event.type === 'broadcast-start')
                return { type: 'start', station: event.station, tick: event.tick, attempt: event.attempt };
            if (event.type === 'broadcast-interrupted')
                return { type: 'interrupt', station: event.station, tick: event.tick, attempt: event.attempt };
            return { type: 'complete', station: event.station, tick: event.tick };
        });
}

export function verifyBroadcastScenarios() {
    // 局一：两条静默提前公告。最优保留 B@3 与 A@6；C 被 [6,8) 挡在有效期外。
    const first = runBroadcast(canonicalBroadcastConfig('first'));
    assert.deepEqual(completionMap(first), { A: 6, B: 3 });
    assert.deepEqual(
        first.events.filter(e => e.type === 'broadcast-complete').map(e => [e.station, e.tick]),
        [['B', 3], ['A', 6]]
    );
    const c = first.jobs.find(job => job.station === 'C');
    assert.equal(c.status, 'pending');
    assert.equal(c.completedAt, null);
    assert.ok(c.deadline === 7, 'C 的有效期应止于第 7 刻，跨入 [6,8) 静默。');

    // 局二：B 相位改为 4；[1,2) 到第 1 刻才公告。
    // A 首次从 0 开播，第 1 刻被静默打断；第 2 刻原样重播，第 4 刻完成；B 第 6 刻完成。
    const secondConfig = canonicalBroadcastConfig('second');
    const second = runBroadcast(secondConfig);
    assert.deepEqual(completionMap(second), { A: 4, B: 6 });
    assert.deepEqual(broadcastLifecycle(second), [
        { type: 'start', station: 'A', tick: 0, attempt: 1 },
        { type: 'interrupt', station: 'A', tick: 1, attempt: 1 },
        { type: 'start', station: 'A', tick: 2, attempt: 2 },
        { type: 'complete', station: 'A', tick: 4 },
        { type: 'start', station: 'B', tick: 4, attempt: 1 },
        { type: 'complete', station: 'B', tick: 6 }
    ]);

    // 连续推进四刻：恰在守听上限第 4 刻收到重播的完整 A，并只记一条方位。
    const continuous = new BroadcastMatch(secondConfig);
    continuous.advanceTo(4);
    assert.equal(continuous.state.readings.length, 1);
    assert.deepEqual(
        continuous.state.readings.map(r => ({ station: r.station, tick: r.tick, mode: r.mode })),
        [{ station: 'A', tick: 4, mode: 'complete-continuous' }]
    );

    // 同一局分别在第 1、3 刻存档；两个存档点都还没有方位。
    const checkpointEngine = new BroadcastMatch(secondConfig);
    checkpointEngine.advanceTo(1);
    const snapshot1 = checkpointEngine.snapshot();
    assert.equal(checkpointEngine.state.readings.length, 0);
    assert.equal(checkpointEngine.state.transmitter?.jobKey, 'A@0');
    assert.equal(checkpointEngine.state.transmitter?.segments, 1);

    checkpointEngine.advanceTo(3);
    const snapshot3 = checkpointEngine.snapshot();
    assert.equal(checkpointEngine.state.readings.length, 0);
    assert.equal(checkpointEngine.state.transmitter?.jobKey, 'A@0');
    assert.equal(checkpointEngine.state.transmitter?.start, 2);
    assert.equal(checkpointEngine.state.transmitter?.segments, 1);

    // 从第 3 刻存档恢复后推进到第 4 刻，结果必须与一次连续走完一致。
    const restoredFrom3 = BroadcastMatch.fromSnapshot(secondConfig, snapshot3);
    restoredFrom3.advanceTo(4);
    assert.equal(restoredFrom3.state.readings.length, 1);
    assert.deepEqual(restoredFrom3.state, continuous.state);

    // 从第 1 刻存档恢复，经历同样的打断、重播与完成，也应与连续推进一致。
    const restoredFrom1 = BroadcastMatch.fromSnapshot(secondConfig, snapshot1);
    restoredFrom1.advanceTo(4);
    assert.equal(restoredFrom1.state.readings.length, 1);
    assert.deepEqual(restoredFrom1.state, continuous.state);

    // JSON 存档恢复路径同样成立。
    const jsonRestored = BroadcastMatch.fromJSON(secondConfig, checkpointEngine.toJSON());
    jsonRestored.advanceTo(4);
    assert.deepEqual(jsonRestored.state.readings, continuous.state.readings);

    // 守听上限缩为三刻：A 重播在第 4 刻才完成，超过上限，不能记方位，也不能拼半报。
    const shortConfig = {
        ...secondConfig,
        listeners: [{
            id: 'fixed-A-3',
            station: 'A',
            start: 0,
            duration: 3,
            point: [0, 0],
            bearing: { direction: 'too-late' }
        }]
    };
    const shortListen = new BroadcastMatch(shortConfig);
    shortListen.advanceTo(3);
    assert.equal(shortListen.state.readings.length, 0);
    assert.equal(shortListen.state.listeners[0].active, false);
    assert.equal(shortListen.state.listeners[0].expiredAt, 3);
    shortListen.runToEnd();
    assert.equal(shortListen.state.readings.length, 0);

    // 电脑策略：先确认；当前公开排班下 B 在第 1 刻起、两刻可完整播完且无方位时守听。
    const computerFirst = new BroadcastMatch(canonicalBroadcastConfig('first'));
    computerFirst.advanceTo(1);
    const decision = decideIndoorComputer(computerFirst, { station: 'B' });
    assert.deepEqual(decision, {
        kind: 'watch',
        station: 'B',
        duration: 2,
        start: 1,
        reason: 'two-clear-ticks-complete'
    });
    computerFirst.watch('B', 2, { id: 'computer-B', bearing: { source: 'computer' } });
    computerFirst.runToEnd();
    assert.equal(computerFirst.state.readings.length, 1);
    assert.deepEqual(
        computerFirst.state.readings.map(r => ({ station: r.station, tick: r.tick })),
        [{ station: 'B', tick: 3 }]
    );
    assert.equal(
        decideIndoorComputer(new BroadcastMatch(canonicalBroadcastConfig('first')), {
            station: 'A',
            canConfirm: true
        }).kind,
        'confirm'
    );
    let fallbackUsed = false;
    const fallbackDecision = decideIndoorComputer(new BroadcastMatch(canonicalBroadcastConfig('first')), {
        station: 'C',
        fallback: () => {
            fallbackUsed = true;
            return { kind: 'move', point: [1, 0] };
        }
    });
    assert.equal(fallbackUsed, true);
    assert.deepEqual(fallbackDecision, { kind: 'move', point: [1, 0] });

    // 非法工单边界应被拒绝。
    assert.throws(() => new BroadcastMatch({
        limit: 8,
        stations: [{ id: 'A', phase: 0, validity: 1 }],
        silences: []
    }), /有效期/);
    assert.throws(() => new BroadcastMatch({
        limit: 8,
        stations: [{ id: 'A', phase: 0, validity: 6 }],
        silences: [{ start: 7, end: 9, announceAt: 0 }]
    }), /静默/);

    return {
        first: completionMap(first),
        second: completionMap(second),
        readingTick: continuous.state.readings[0].tick
    };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
    const summary = verifyBroadcastScenarios();
    console.log(`broadcast-first | A=${summary.first.A} B=${summary.first.B} C=未完成`);
    console.log(`broadcast-second | A=${summary.second.A} B=${summary.second.B} | A 方位记录刻=${summary.readingTick}`);
    console.log('broadcast-check | 两局排班、动态静默、存档恢复和三刻上限断言全部通过');
}
