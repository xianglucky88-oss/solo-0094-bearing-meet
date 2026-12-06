import { sample } from './sample.js';
import { start } from './match.js';
import { views } from './views.js';
import { controls } from './controls.js';
import { replayFile } from './snapshot.js';

function replaySource(s) {
    return {
        ...sample(),
        seed: s.field.seed,
        size: s.field.size,
        limit: s.field.limit,
        rough: [...s.field.rough].map(x => x.split(',').map(Number)),
        blocked: [...s.field.blocked].map(x => x.split(',').map(Number)),
        ...(Object.keys(s.field.orders).length
            ? { orders: Object.entries(s.field.orders).map(([id, entry]) => ({ id, ...entry })) }
            : {}),
    };
}

export const product = {
    sample,
    load: start,
    controls,
    views: views().map(view => ({
        ...view,
        read: (s, o) => ({
            ...view.read(s, o),
            files: view.id === 'save' ? [replayFile(replaySource(s), s)] : [],
        }),
    })),
};
