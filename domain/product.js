import { sample } from './sample.js';
import { start } from './match.js';
import { views } from './views.js';
import { controls } from './controls.js';
import { replayFile } from './snapshot.js';
export const product = { sample, load: start, controls, views: views().map(view => ({ ...view, read: (s, o) => ({ ...view.read(s, o), files: view.id === 'save' ? [replayFile({ ...sample(), seed: s.field.seed, size: s.field.size, limit: s.field.limit, rough: [...s.field.rough].map(x => x.split(',').map(Number)), blocked: [...s.field.blocked].map(x => x.split(',').map(Number)) }, s)] : [] }) })) };
