import { sample } from './sample.js';
import { broadcastSample } from './broadcast-sample.js';
import { loadMatch } from './load.js';
import { views } from './views.js';
import { controls } from './controls.js';
import { replayFile } from './snapshot.js';
import { broadcastReplayFile } from './broadcast-snapshot.js';

export const load = loadMatch;

const baseSource = s => ({ ...sample(), seed: s.field.seed, size: s.field.size, limit: s.field.limit, rough: [...s.field.rough].map(x => x.split(',').map(Number)), blocked: [...s.field.blocked].map(x => x.split(',').map(Number)) });

const viewDefs = views().map(view => ({
    ...view,
    read: (s, o) => {
        const result = view.read(s, o);
        if (view.id === 'save')
            result.files = [s.mode === 'broadcast' ? broadcastReplayFile(s) : replayFile(baseSource(s), s)];
        if (view.id === 'broadcast' && s.mode === 'broadcast')
            result.files = [broadcastReplayFile(s)];
        return result;
    },
}));

export const product = { sample, broadcastSample, load, controls, views: viewDefs };
