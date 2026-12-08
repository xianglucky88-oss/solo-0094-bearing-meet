import assert from 'node:assert/strict';
import { turn } from '../domain/match.js';
import { candidates } from '../domain/evidence.js';
import { sector } from '../domain/bearing.js';
import { verifyBroadcast } from './broadcast-check.js';
export function verify(product, view) {
    const sample = product.sample(), initial = product.load(sample);
    assert.equal(initial.player.tick, 0);
    assert.throws(() => turn(initial, { kind: 'move', point: [4, 4] }));
    const heard = turn(initial, { kind: 'listen', id: 'A' });
    assert.equal(heard.player.readings.length, 1);
    const target = initial.field.beacons[0].point;
    assert.ok(candidates(initial.field, heard.player, 'A').some(p => p.join() === target.join()));
    assert.equal(sector(target, target), 8);
    const played = turn(turn(heard, { kind: 'move', point: [1, 0] }), { kind: 'confirm', id: 'A' });
    assert.deepEqual(product.load({ ...sample, replay: played.log }).player, played.player);
    const result = view.read(played, { id: 'A' });
    if (view.id === 'save')
        assert.deepEqual(product.load(JSON.parse(result.files[0].body)).player, played.player);
    if (view.id === 'review')
        assert.equal(result.rows.length, 3);
    if (view.id === 'windows')
        assert.equal(result.rows.length, 3);
    if (view.id === 'broadcast')
        verifyBroadcast(product);
    return result;
}
