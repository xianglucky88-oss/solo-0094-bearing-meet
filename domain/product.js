import { sample, sampleMeet } from './sample.js';
import { start } from './match.js';
import { views } from './views.js';
import { controls } from './controls.js';
import { replayFile } from './snapshot.js';
import { meetView } from './meet-view.js';
import { meetControls } from './meet-controls.js';
import { createMeetSession } from './meet-session.js';
import { runMeet } from './meet.js';

const allViews = [...views(), meetView];
export const product = {
    sample,
    sampleMeet,
    load: start,
    controls,
    meetControls,
    createMeetSession,
    loadMeet: runMeet,
    views: allViews.map(view => ({
        ...view,
        read: (s, o, uiState) => {
            const result = view.read(s, o, uiState);
            if (view.id === 'save')
                return { ...result, files: [replayFile({ ...sample(), seed: s.field.seed, size: s.field.size, limit: s.field.limit, rough: [...s.field.rough].map(x => x.split(',').map(Number)), blocked: [...s.field.blocked].map(x => x.split(',').map(Number)) }, s)] };
            return { ...result, files: result.files ?? [] };
        },
    })),
};
