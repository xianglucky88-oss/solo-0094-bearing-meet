import { drillMap } from './drill-map.js';
import { emitting, windowWait } from './signals.js';
import { seatIds, seatNames } from './drill-field.js';
import { drillActionLabel } from './drill-engine.js';
import { jsonFile } from './format.js';
const kindText = { listen: '监听', confirm: '确认', move: '移动', wait: '等候' };

export function drillViews() {
    const defs = [
        ['drill-field', '演练台面', (s) => ({
            art: drillMap(s),
            metrics: [
                ['当前拍', s.tick], ['力矩上限', s.field.torqueLimit],
                ['上拍力矩', s.tick ? s.logs.at(-1).torque : '—'],
                ['台面', s.tick ? (s.logs.at(-1).stable ? '稳' : '倾倒') : '—'],
            ],
            description: '甲席绿、乙席橙；金色为信标，蓝字为力臂，绿格为岸。开格台面一拍可迁至任意开放格，可同格。',
        })],
        ['drill-torque', '力矩台况', (s) => ({
            columns: ['拍', '台上负重×力臂加总', '绝对值', '上限', '判定'],
            rows: s.logs.map(l => [l.tick, l.torque, Math.abs(l.torque), s.field.torqueLimit, l.stable ? '稳住台面' : '超限倾倒']),
            metrics: [['力矩上限', s.field.torqueLimit], ['倾倒次数', s.logs.filter(l => !l.stable).length]],
            description: '按动作后仍在台的人加总负重×力臂；绝对值等于上限仍稳。',
        })],
        ['drill-windows', '六刻发射', (s) => ({
            columns: ['台号', '力臂格', '发射偏移', '当前刻', '现在', '距下一窗'],
            rows: s.field.beacons.map(b => [b.id, b.point.join(','), b.offset, s.tick, emitting(b, s.tick) ? '发射' : '静默', windowWait(b, s.tick)]),
            description: '沿用六刻发射：每 6 拍中前 2 拍发射，静默台监听仍占一拍且不出读数。',
        })],
        ['drill-evidence', '取证清单', (s) => ({
            columns: ['席别', '信标', '监听读数（刻@格）', '成功确认（结束刻@格）'],
            rows: seatIds.map(id => {
                const seat = s.seats[id];
                return [
                    seatNames[id],
                    s.field.beacons.map(b => b.id).join('/'),
                    seat.readings.map(r => `${r.tick}@${r.at.join(',')}`).join('；') || '—',
                    seat.confirms.map(c => `${c.tick}@${c.at.join(',')}`).join('；') || '—',
                ];
            }),
            metrics: [['必需项完成', `${s.satisfied.size}/${s.field.required.length}`]],
        })],
        ['drill-review', '两席逐拍', (s) => ({
            columns: ['拍', '席别', '动作', '台号', '起格', '止格', '力矩', '结果'],
            rows: seatIds.flatMap(id => s.seats[id].events.map(e => [
                e.tick, seatNames[id], kindText[e.kind], e.id || '—',
                e.from.join(','), e.point.join(','), e.torque, e.outcome,
            ])),
            description: '非法手填及甲指令在拍初转为等待并记录原因；倾倒当拍监听、确认作废，岸上人照常。',
        })],
        ['drill-required', '必需取证复盘', (s) => ({
            columns: ['动作', '信标', '席别', '许可拍', '状态', '完成刻', '失效记录'],
            rows: s.field.required.map(r => {
                const done = s.satisfied.get(r.key);
                const notes = (s.requirementNotes[r.key] || []).map(n => `t${n.tick}:${n.text}`).join('；');
                return [
                    kindText[r.kind], r.beacon, seatNames[r.seat], r.ticks.join('/'),
                    done !== undefined ? '已取证' : '未取证',
                    done ?? '—', notes || '—',
                ];
            }),
            metrics: [
                ['完成', s.satisfied.size],
                ['未完成', s.field.required.length - s.satisfied.size],
                ['末拍两席回岸', seatIds.every(id => s.seats[id].onShore) ? '是' : '否'],
            ],
            description: '区分发射窗没开（听空）与倾倒丢证；许可拍外的取证不计入必需项。',
        })],
        ['drill-solve', '电脑安排乙席', (s, o) => {
            const result = s.solution ?? { solved: false, reason: { hint: '尚未求解。' } };
            return {
                columns: result.solved ? ['拍', '乙动作'] : ['项目', '内容'],
                rows: result.solved
                    ? result.planB.map((a, t) => [t, `${drillActionLabel[a.kind]}${a.id ? ' ' + a.id : ''}${a.point ? ' → ' + a.point.join(',') : ''}`])
                    : [
                        ['可解', '否'],
                        ['发射窗问题', (result.reason?.window ?? []).join('；') || '—'],
                        ['倾倒问题', (result.reason?.collapse ?? []).join('；') || '—'],
                        ['说明', result.reason?.hint ?? '—'],
                    ],
                metrics: result.solved
                    ? [['可解', '是'], ['最后必需取证完成刻', result.lastEvidenceTick], ['结束拍', result.endTick]]
                    : [['可解', '否']],
                description: '电脑只选合法乙动作，优先最早完成最后一项必需取证，再按乙动作次序逐拍取字典序最小方案。',
            };
        }],
        ['drill-save', '演练保存', (s) => ({
            metrics: [['甲指令', s.plan.A.length], ['乙指令', s.plan.B.length], ['已拍', s.tick]],
            description: '保存场地、力臂、负重、力矩上限、必需取证与两席指令，导入后按同一六刻排班复算。',
            files: [drillFile(s)],
        })],
    ];
    return defs.map(([id, label, read]) => ({
        id, label,
        read: (s, o = {}) => ({ art: drillMap(s), metrics: [['当前拍', s.tick]], ...read(s, o) }),
    }));
}

function drillFile(state) {
    const f = state.field;
    const data = {
        version: 1,
        mode: 'drill',
        size: f.size,
        blocked: [...f.blocked].map(k => k.split(',').map(Number)),
        platform: [...f.arms.entries()].map(([id, arm]) => ({ point: id.split(',').map(Number), arm })),
        loads: { ...f.loads },
        torqueLimit: f.torqueLimit,
        beacons: f.beacons.map(b => ({ id: b.id, point: b.point, offset: b.offset })),
        required: f.required.map(r => ({ kind: r.kind, beacon: r.beacon, seat: r.seat, ticks: r.ticks })),
        planA: state.plan.A,
        planB: state.plan.B,
    };
    return jsonFile('coaxial-drill-replay', data, '保存演练');
}
