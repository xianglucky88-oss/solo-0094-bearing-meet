import { sample } from './sample.js';
import { start } from './match.js';
import { views } from './views.js';
import { controls } from './controls.js';
import { replayFile } from './snapshot.js';
import { buildHandoverWorkbench } from './handover-workbench.js';

function isHandoverArchive(source) {
    return Boolean(source
        && typeof source === 'object'
        && (source.type === 'bearing-meet-handover-archive'
            || source.mode === 'handover'
            || source.exchangeWindows
            || source.field?.exchangeWindows
            || (Array.isArray(source.seats) && source.seats.some(seat => seat?.certificates || seat?.known))));
}

function load(source) {
    if (isHandoverArchive(source)) {
        const handover = buildHandoverWorkbench(source, {
            id: 'imported-archive',
            label: '导入的返站交证存档',
            summary: '已恢复在途位置、持有凭证和已收凭证，并生成剩余动作的最优规划。',
        });
        return {
            mode: 'handover',
            handover,
            field: handover.field,
            player: handover.currentSeats[0],
            bot: handover.currentSeats[1] ?? handover.currentSeats[0],
            log: [],
        };
    }
    return start(source);
}

export const product = {
    sample,
    load,
    controls,
    views: views().map(view => ({
        ...view,
        read: (s, o = {}, session) => ({
            ...view.read(s, o, session),
            files: view.id === 'save'
                ? [replayFile({
                    ...sample(),
                    seed: s.field.seed,
                    size: s.field.size,
                    limit: s.field.limit,
                    rough: [...s.field.rough].map(x => x.split(',').map(Number)),
                    blocked: [...s.field.blocked].map(x => x.split(',').map(Number)),
                }, s)]
                : [],
        }),
    })),
};
