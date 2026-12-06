import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { product } from '../domain/product.js';
import { turn } from '../domain/match.js';
import { act, createRunner } from '../domain/runner.js';
import { candidates } from '../domain/evidence.js';
import { sectorName } from '../domain/bearing.js';
import { key } from '../domain/terrain.js';
import { publicRecord, publicShareFile, tournamentArchive, tournamentArchiveFile } from '../domain/archive.js';

export const cofreqInput = Object.freeze({
    version: 1,
    seed: 6,
    size: 5,
    limit: 18,
    blocked: [],
    rough: [],
    groups: [{
        id: 'G1',
        members: ['A', 'B', 'C'],
        phases: { A: 0, B: 1, C: 4 },
    }],
});

function listenFirst(input) {
    let state = product.load(input);
    state = turn(state, { kind: 'wait' });
    state = turn(state, { kind: 'listenGroup', group: 'G1' });
    return state;
}

function assertFirstRecord(state, names) {
    const record = state.player.groupRecords[0];
    assert.equal(record.tick, 1, '首次组听应从第 1 刻起步');
    assert.deepEqual(record.at, [0, 0]);
    assert.deepEqual(record.active, ['A', 'B']);
    assert.equal(record.bearings.length, 2, '首条匿名记录必须保留两条方位');
    assert.deepEqual(record.bearings.map(bearing => sectorName(bearing.sector)), names);
    assert.ok(record.bearings.every(bearing => bearing.id === undefined && bearing.stationId === undefined), '方位必须无台号');
    assert.equal(state.player.readings.length, 0, '组听不得写入具名读数');
    return record;
}

export function runCofreqCheck() {
    const first = listenFirst(cofreqInput);
    assertFirstRecord(first, ['东南', '西南']);
    assert.deepEqual(first.field.beacons.map(b => [b.id, b.phase, b.point]), [
        ['A', 0, [1, 1]],
        ['B', 1, [0, 4]],
        ['C', 4, [2, 4]],
    ]);
    assert.ok(candidates(first.field, first.player, 'B').some(point => key(point) === '1,2'), '首次证据下 B 必须仍可在 (1,2)');

    // The other seat follows the same one-tick group action and keeps its own evidence.
    assert.deepEqual(first.bot.groupRecords.map(record => record.active), [['A'], ['A', 'B']]);
    const secondSeat = act(first.field, createRunner([4, 4]), { kind: 'listenGroup', group: 'G1' });
    assert.equal(secondSeat.tick, 1);
    assert.deepEqual(secondSeat.groupRecords[0].active, ['A']);

    // The private tournament archive stores the complete line and both seats.
    const firstArchiveFile = tournamentArchiveFile(first);
    const firstArchive = JSON.parse(firstArchiveFile.body);
    const resumedFirst = product.load(firstArchive);
    assert.deepEqual(resumedFirst.player.groupRecords, first.player.groupRecords);
    assert.deepEqual(resumedFirst.player.finds, first.player.finds);
    assert.deepEqual(resumedFirst.bot, first.bot, '存档重开须恢复对手证据和状态');

    // Branch A: walk from the archived first record to (1,2) and try B.
    let branch = product.load(tournamentArchive(first));
    for (const point of [[1, 0], [1, 1], [1, 2]])
        branch = turn(branch, { kind: 'move', point });
    assert.deepEqual(branch.player.point, [1, 2]);
    assert.equal(branch.player.tick, 5);
    assert.ok(candidates(branch.field, branch.player, 'B').some(point => key(point) === '1,2'), '受理前 (1,2) 必须是 B 的候选格');

    const acceptedConfirm = turn(branch, { kind: 'confirm', id: 'B' });
    assert.equal(acceptedConfirm.player.tick, 6, '合格确认受理后消耗一刻');
    assert.deepEqual(acceptedConfirm.player.rejected, [{ id: 'B', point: [1, 2] }]);
    assert.deepEqual(acceptedConfirm.player.finds, []);
    assert.equal(acceptedConfirm.player.events.at(-1).outcome, '台号不在此格');
    assert.ok(!candidates(acceptedConfirm.field, acceptedConfirm.player, 'B').some(point => key(point) === '1,2'), '失败后必须排除 (1,2)');

    // Save that branch and reopen it; the repeated same confirmation is now unqualified.
    const failureArchiveFile = tournamentArchiveFile(acceptedConfirm);
    const reopened = product.load(JSON.parse(failureArchiveFile.body));
    assert.deepEqual(reopened.player, acceptedConfirm.player, '赛务存档须完整恢复玩家证据与资格');
    assert.deepEqual(reopened.bot, acceptedConfirm.bot, '赛务存档须完整恢复对手证据');
    assertFirstRecord(reopened, ['东南', '西南']);

    const beforeRepeat = {
        tick: reopened.player.tick,
        botTick: reopened.bot.tick,
        rejects: reopened.player.rejected.length,
        finds: reopened.player.finds.length,
        log: reopened.log.length,
    };
    assert.throws(() => turn(reopened, { kind: 'confirm', id: 'B' }), /候选格/);
    assert.equal(reopened.player.tick, beforeRepeat.tick, '资格不符不得计时');
    assert.equal(reopened.bot.tick, beforeRepeat.botTick, '资格不符不得推进对手');
    assert.equal(reopened.player.rejected.length, beforeRepeat.rejects, '资格不符不得记失败');
    assert.equal(reopened.player.finds.length, beforeRepeat.finds, '资格不符不得记确认');
    assert.equal(reopened.log.length, beforeRepeat.log, '资格不符不得追加受理指令');

    // Branch B: original evidence path reaches (1,1), waits to tick 6, and group-listens.
    let main = product.load(tournamentArchive(first));
    main = turn(main, { kind: 'move', point: [1, 0] });
    main = turn(main, { kind: 'move', point: [1, 1] });
    main = turn(main, { kind: 'wait' });
    main = turn(main, { kind: 'wait' });
    assert.equal(main.player.tick, 6);
    assert.deepEqual(main.player.point, [1, 1]);
    main = turn(main, { kind: 'listenGroup', group: 'G1' });
    const secondRecord = main.player.groupRecords.at(-1);
    assert.equal(secondRecord.tick, 6);
    assert.deepEqual(secondRecord.at, [1, 1]);
    assert.deepEqual(secondRecord.active, ['A']);
    assert.equal(secondRecord.bearings.length, 1);
    assert.equal(secondRecord.bearings[0].sector, 8, '第 6 刻只获 A 的同格信号');
    assert.equal(secondRecord.bearings[0].spread, 0);
    assert.deepEqual(candidates(main.field, main.player, 'A'), [[1, 1]]);
    assert.ok(!candidates(main.field, main.player, 'B').some(point => key(point) === '1,2'), '联合证据必须排除 B 在 (1,2)');

    // Reopen the evidence branch, walk the one adjacent cell to (1,2), and try B again.
    const mainReopened = product.load(JSON.parse(tournamentArchiveFile(main).body));
    assert.deepEqual(mainReopened.player, main.player);
    const atExcludedCell = turn(mainReopened, { kind: 'move', point: [1, 2] });
    assert.deepEqual(atExcludedCell.player.point, [1, 2]);
    const evidenceRepeatBefore = {
        tick: atExcludedCell.player.tick,
        rejects: atExcludedCell.player.rejected.length,
        finds: atExcludedCell.player.finds.length,
        log: atExcludedCell.log.length,
    };
    assert.throws(() => turn(atExcludedCell, { kind: 'confirm', id: 'B' }), /候选格/);
    assert.equal(atExcludedCell.player.tick, evidenceRepeatBefore.tick, '证据排除后的确认不得计时');
    assert.equal(atExcludedCell.player.rejected.length, evidenceRepeatBefore.rejects, '证据排除不得追加失败');
    assert.equal(atExcludedCell.player.finds.length, evidenceRepeatBefore.finds, '证据排除不得追加确认');
    assert.equal(atExcludedCell.log.length, evidenceRepeatBefore.log);

    // Seed 0 changes only placement/error stream; the first two anonymous bearings are both SE.
    const seedZero = listenFirst({ ...cofreqInput, seed: 0 });
    assertFirstRecord(seedZero, ['东南', '东南']);
    assert.equal(seedZero.player.groupRecords[0].bearings.length, 2);
    assert.equal(new Set(seedZero.player.groupRecords[0].bearings.map(b => b.sector)).size, 1, '同扇区两条读数必须都保留');

    // Public/share artifacts contain only this seat's evidence and no seed, truth, or opponent.
    const share = publicRecord(first);
    assert.equal(share.kind, 'bearing-meet-public-record');
    assert.equal('seed' in share, false);
    assert.equal('beacons' in share.field, false);
    assert.equal('bot' in share, false);
    assert.equal('seats' in share, false);
    assert.deepEqual(share.evidence.groupRecords, first.player.groupRecords);
    const shareFile = publicShareFile(first);
    const shareBody = JSON.parse(shareFile.body);
    assert.equal(shareBody.evidence.groupRecords.length, 1);
    assert.ok(!JSON.stringify(shareBody).includes('"seed"'));
    assert.ok(!JSON.stringify(shareBody).includes('"bot"'));
    const cofreqSvg = product.views.find(view => view.id === 'cofreq').read(first, {}).art.svg;
    const shareSvg = product.views.find(view => view.id === 'share').read(first, {}).art.svg;
    assert.ok(!cofreqSvg.includes('#f2a983'), '共频回看地图不得绘制对手');
    assert.ok(!shareSvg.includes('#f2a983'), '公开分享地图不得绘制对手');

    const archive = tournamentArchive(first);
    assert.equal(archive.kind, 'bearing-meet-tournament-archive');
    assert.equal(archive.seed, 6, '私有赛务存档保留可续局种子');
    assert.deepEqual(Object.keys(archive.seats).sort(), ['bot', 'player']);
    assert.ok(JSON.parse(tournamentArchiveFile(main).body).replay.length === main.log.length);

    // Old named listening and the old sample remain available without a group.
    const oldState = turn(product.load(product.sample()), { kind: 'listen', id: 'A' });
    assert.equal(oldState.player.readings.length, 1);
    assert.equal(oldState.player.groupRecords.length, 0);

    console.log('cofreq | seed6 首听=东南,西南 | B(1,2) 首证候选=true | 失败受理刻=6 | 重开重复确认=不受理 | 第6刻A同格=1,1 | B(1,2)排除=true | seed0 首听=东南,东南 | 公开记录无种子/对手=true');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
    runCofreqCheck();
