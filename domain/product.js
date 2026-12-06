import { sample, cofreqSample } from './sample.js';
import { start } from './match.js';
import { views } from './views.js';
import { controls } from './controls.js';
export const product = { sample, cofreqSample, load: start, controls, views: views() };
