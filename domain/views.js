import { map } from './map.js';
import { over } from './match.js';
import { sectorName } from './bearing.js';
import { candidates } from './evidence.js';
import { cost, key } from './terrain.js';
import { reachable } from './route.js';
import { emitting, windowWait } from './signals.js';
import { tourEmitting, tourPointAt, survivingPhases } from './tour.js';
import { scores } from './scoring.js';
import { replayFile } from './snapshot.js';
const onAir = (beacon, tick) => beacon.kind === 'tour' ? tourEmitting(beacon, tick) : emitting(beacon, tick);
const waitFor = (beacon, tick) => {
    for (let i = 0; i < 6; i++)
        if (onAir(beacon, tick + i))
            return i;
    return 6;
};
export function views() {
    const defs = [
        ['field', '现场地图', (s) => ({ metrics: [['刻数', s.player.tick], ['剩余', s.field.limit - s.player.tick]], description: '绿色为玩家，橙色为对手。只在脚下检查对应台号。虚线为巡回台公开路线，起始站由种子决定。' })],
        ['windows', '发射排班', (s) => ({ columns: ['台号', '类型', '现在', '等待刻数'], rows: s.field.beacons.map(b => [b.id, b.kind === 'tour' ? '巡回' : '固定', onAir(b, s.player.tick) ? '发射' : '静默', waitFor(b, s.player.tick)]) })],
        ['bearings', '方位读数', (s) => ({ art: map(s, [], s.player.readings), columns: ['刻', '台号', '听测点', '方位', '误差扇区'], rows: s.player.readings.map(r => [r.tick, r.id, r.at.join(','), sectorName(r.sector), r.spread]) })],
        ['coverage', '候选地块', (s, o) => {
            const id = o.id ?? s.field.beacons[0].id;
            const beacon = s.field.beacons.find(b => b.id === id);
            const cells = candidates(s.field, s.player, id);
            const metrics = [['台号', id], ['候选格', cells.length]];
            if (beacon?.kind === 'tour') {
                const phases = survivingPhases(beacon, s.player);
                metrics.push(['相容起始站', phases.map(p => `第${p}站 ${beacon.route[p].join(',')}`).join('；') || '无']);
                const found = s.player.finds.find(f => f.id === id);
                metrics.push(['当前实位假设', found ? '已留证' : phases.map(p => tourPointAt(beacon, p, s.player.tick).join(',')).join(' / ')]);
            }
            return { art: map(s, cells), metrics };
        }],
        ['range', '行动范围', (s) => { const paths = [...reachable(s.field, s.player.point, Math.min(6, s.field.limit - s.player.tick)).values()]; return { art: map(s, paths.map(p => p.point)), metrics: [['可达格', paths.length]], columns: ['地块', '最快耗时'], rows: paths.map(p => [p.point.join(','), p.cost]) }; }],
        ['terrain', '地形计时', (s) => ({ art: map(s, s.field.cells.filter(p => cost(s.field, p) > 1)), metrics: [['慢行格', s.field.rough.size], ['封闭格', s.field.blocked.size]] })],
        ['duel', '双人赛况', (s) => ({ columns: ['选手', '已用时间', '确认站数', '状态'], rows: [[s.player, '玩家'], [s.bot, '对手']].map(([r, n]) => [n, r.tick, r.finds.length, over(s) ? '完赛' : '进行中']) })],
        ['ranking', '争先计分', (s) => ({ columns: ['选手', '确认', '抢先', '分数'], rows: scores([s.player, s.bot]).map((r, i) => [i === 0 ? '玩家' : '对手', r.finds, r.early, r.points]), description: '每站确认 3 分，最早完成加 2 分，同刻并列。巡回台凭证留在验中格，按完成刻判首证。' })],
        ['review', '逐轮回看', (s) => ({ columns: ['完成刻', '行动', '台号', '停留点', '结果'], rows: s.player.events.map(e => [e.tick, { listen: '听测', move: '移动', confirm: '确认', wait: '等待' }[e.kind], e.id, e.point.join(','), e.outcome]) })],
        ['save', '赛况保存', (s) => ({ metrics: [['已记录指令', s.log.length]], description: '比赛文件保存场地种子和玩家指令。导入后按同一排班、巡回相位和对手规则复算。' })],
    ];
    return defs.map(([id, label, read]) => ({ id, label, read: (s, o = {}) => ({ art: map(s), metrics: [['选手位置', s.player.point.join(',')]], ...read(s, o) }) }));
}
