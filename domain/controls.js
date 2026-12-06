import { moves, cost } from './terrain.js';
import { over, turn } from './match.js';
import { handoverScenarios } from './handover-scenarios.js';
import {
    loadHandoverWorkbench,
    resetHandoverWorkbench,
    runHandoverWorkbenchAll,
    stepHandoverWorkbench,
} from './handover-workbench.js';

function handoverControls(state) {
    const workbench = state.handover;
    const seatOptions = workbench.currentSeats.map((seat, index) => [
        String(index),
        `${seat.name} · ${workbench.progress[index]}/${workbench.plans[index].actions.length} 步`,
    ]);
    return [
        {
            label: '验收场景',
            options: handoverScenarios.map(scenario => [scenario.id, scenario.label]),
            value: workbench.scenarioId,
            run: value => {
                loadHandoverWorkbench(workbench, value);
                state.message = workbench.message;
                return workbench.message;
            },
        },
        {
            label: '逐步席位',
            options: seatOptions,
            value: String(workbench.seatIndex ?? 0),
            run: value => {
                workbench.seatIndex = Number(value);
                return `选择 ${workbench.currentSeats[workbench.seatIndex].name}。`;
            },
        },
        { label: '逐步执行所选席', run: () => stepHandoverWorkbench(workbench) },
        { label: '执行全部规划', run: () => runHandoverWorkbenchAll(workbench) },
        { label: '重置到存档态', run: () => resetHandoverWorkbench(workbench) },
    ];
}

export function controls(state) {
    if (state.view === 'handover' || state.result?.mode === 'handover')
        return handoverControls(state);

    const current = state.result, { field, player } = current;
    const ids = field.beacons.map(b => [b.id, `信标 ${b.id}`]);
    const id = state.options.id ?? ids[0][0];
    const apply = action => () => {
        state.result = turn(current, action);
        const event = state.result.player.events.at(-1);
        return `${event.tick} 刻 · ${event.outcome}`;
    };
    const ended = over(current), done = player.finds.some(f => f.id === id);
    return [{ label: '台号', options: ids, value: id, run: value => { state.options.id = value; } },
        ...moves(field, player.point).map((point) => ({ label: `移至 ${point.join(',')} · ${cost(field, point)} 刻`, disabled: ended || player.tick + cost(field, point) > field.limit, run: apply({ kind: 'move', point }) })),
        ...[['listen', '听测'], ['confirm', '现场确认'], ['wait', '等一刻']].map(([kind, label]) => ({ label, disabled: ended || (kind !== 'wait' && done), run: apply(kind === 'wait' ? { kind } : { kind, id }) }))];
}
