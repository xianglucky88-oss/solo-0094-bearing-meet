import { jsonFile } from './format.js';
import { key } from './terrain.js';
export function replayFile(source, state) {
    const tour = state.field.beacons.find(b => b.kind === 'tour');
    const payload = { ...source, replay: state.log };
    if (tour)
        payload.tour = { route: tour.route.map(p => p.slice()), dwells: tour.dwells.slice(), offset: tour.offset };
    return jsonFile('bearing-meet-replay', payload, '保存赛况');
}
