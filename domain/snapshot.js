import { jsonFile } from './format.js';
export function replayFile(source, state) {
    return jsonFile('bearing-meet-replay', { ...source, replay: state.log }, '保存赛况');
}
