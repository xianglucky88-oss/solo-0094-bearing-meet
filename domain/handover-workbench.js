import { handoverScenarios } from './handover-scenarios.js';
import {
    restoreHandoverArchive,
    planHandoverSeat,
    applyHandoverAction,
    handoverScores,
} from './handover.js';

function cloneSeat(seat) {
    return structuredClone(seat);
}

function applyPlan(field, seat, plan) {
    return plan.actions.reduce((current, action) => applyHandoverAction(field, current, action), cloneSeat(seat));
}

export function buildHandoverWorkbench(archive, meta = {}) {
    const restored = restoreHandoverArchive(archive);
    const plans = restored.seats.map(seat => planHandoverSeat(restored.field, seat));
    const initialSeats = restored.seats.map(cloneSeat);
    const currentSeats = initialSeats.map((seat, index) => applyPlan(restored.field, seat, plans[index]));
    const finalSeats = currentSeats.map(cloneSeat);
    const scores = handoverScores(finalSeats);
    const scenario = {
        id: meta.id ?? 'imported-archive',
        label: meta.label ?? '导入的返站交证存档',
        summary: meta.summary ?? '已恢复在途位置、持有凭证和已收凭证，并生成剩余动作的最优规划。',
    };
    return {
        scenarioId: scenario.id,
        scenario,
        field: restored.field,
        initialSeats,
        plans,
        currentSeats,
        finalSeats,
        scores,
        progress: plans.map(plan => plan.actions.length),
        seatIndex: 0,
        message: `已载入“${scenario.label}”并生成最优交验序列。`,
    };
}

export function loadHandoverWorkbench(workbench, scenarioId = workbench.scenarioId) {
    const scenario = handoverScenarios.find(item => item.id === scenarioId) ?? handoverScenarios[0];
    const built = buildHandoverWorkbench(scenario.archive, {
        id: scenario.id,
        label: scenario.label,
        summary: scenario.summary,
    });
    Object.assign(workbench, built);
    workbench.seatIndex = Math.min(workbench.seatIndex ?? 0, built.currentSeats.length - 1);
    return workbench;
}

export function createHandoverWorkbench() {
    return loadHandoverWorkbench({ seatIndex: 0 });
}

export function loadHandoverArchiveWorkbench(workbench, archive, meta) {
    Object.assign(workbench, buildHandoverWorkbench(archive, meta));
    return workbench;
}

export function resetHandoverWorkbench(workbench) {
    workbench.currentSeats = workbench.initialSeats.map(cloneSeat);
    workbench.progress = workbench.plans.map(() => 0);
    workbench.message = '已恢复存档中的在途位置和已持凭证，可逐步执行规划。';
    return workbench.message;
}

export function runHandoverWorkbenchAll(workbench) {
    workbench.currentSeats = workbench.initialSeats.map((seat, index) =>
        applyPlan(workbench.field, seat, workbench.plans[index]));
    workbench.progress = workbench.plans.map(plan => plan.actions.length);
    workbench.message = '已按规划执行全部移动、确认、等待和交验动作。';
    return workbench.message;
}

export function stepHandoverWorkbench(workbench, seatIndex = workbench.seatIndex) {
    const index = Number(seatIndex);
    const plan = workbench.plans[index];
    const done = workbench.progress[index] ?? 0;
    if (!plan || done >= plan.actions.length)
        return `${workbench.currentSeats[index]?.name ?? '该席'}的规划动作已执行完。`;
    const action = plan.actions[done];
    const next = applyHandoverAction(workbench.field, workbench.currentSeats[index], action);
    workbench.currentSeats[index] = next;
    workbench.progress[index] = done + 1;
    workbench.seatIndex = index;
    const event = next.events.at(-1);
    return `${next.name} · ${event.tick} 刻 · ${event.outcome}`;
}

export const handoverActionLabels = {
    move: '移动',
    wait: '等待',
    listen: '听测',
    confirm: '现场确认',
    submit: '返站交验',
};
