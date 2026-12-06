import { drillField } from './drill-field.js';
import { runDrill, step } from './drill-engine.js';
import { solveDrill } from './drill-solver.js';

// 演练会话状态：保留来源素材与两席计划，result 为当前已推进的演练状态。
export function loadDrill(source) {
    const field = drillField(source);
    const plan = { A: Array.isArray(source.planA) ? source.planA : [], B: Array.isArray(source.planB) ? source.planB : [] };
    const state = runDrill(field, plan);
    state.source = source;
    return state;
}

export function drillControls(state) {
    const current = state.result;
    const atHorizon = current.tick >= current.field.horizon;

    const reset = () => {
        state.result = runDrill(current.field, current.plan);
        return '演练已回零。';
    };
    const advance = () => {
        if (atHorizon)
            return '演练已达六拍上限。';
        step(current);
        const last = current.logs.at(-1);
        return `第 ${last.tick} 拍 · 力矩 ${last.torque} · ${last.stable ? '稳' : '倾倒'}`;
    };
    const solve = () => {
        const result = solveDrill(current.field, current.plan.A);
        current.solution = result;
        if (result.solved) {
            current.plan.B = result.planB.slice();
            state.result = runDrill(current.field, current.plan);
            state.result.solution = result;
            return `电脑安排乙席：最后必需取证于第 ${result.lastEvidenceTick} 刻完成，第 ${result.endTick} 拍结束。`;
        }
        return '无解：' + (result.reason?.hint ?? '无法安排合法乙动作。');
    };

    return [
        { label: `推进一拍（${current.tick}/${current.field.horizon}）`, disabled: atHorizon, run: advance },
        { label: '回零重放', run: reset },
        { label: '电脑安排乙席', run: solve },
    ];
}
