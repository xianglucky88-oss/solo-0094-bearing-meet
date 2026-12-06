import { map } from './map.js';
import { over } from './match.js';
import { sectorName } from './bearing.js';
import { candidates } from './evidence.js';
import { cost } from './terrain.js';
import { reachable } from './route.js';
import { emitting, windowWait } from './signals.js';
import { scores } from './scoring.js';
import { replayFile } from './snapshot.js';
import { advise } from './advisor.js';
import { totalStaked, totalRefunded, totalOutstanding, stationLedger, orderCap, orderDeadline } from './wager.js';
export function views() {
    const defs = [
        ['field', '现场地图', (s) => ({ metrics: [['刻数', s.player.tick], ['剩余', s.field.limit - s.player.tick]], description: '绿色为玩家，橙色为对手。只在脚下检查对应台号。' })],
        ['windows', '发射排班', (s) => ({ columns: ['台号', '现在', '等待刻数'], rows: s.field.beacons.map(b => [b.id, emitting(b, s.player.tick) ? '发射' : '静默', windowWait(b, s.player.tick)]) })],
        ['bearings', '方位读数', (s) => ({ art: map(s, [], s.player.readings), columns: ['刻', '台号', '听测点', '方位', '误差扇区'], rows: s.player.readings.map(r => [r.tick, r.id, r.at.join(','), sectorName(r.sector), r.spread]) })],
        ['coverage', '候选地块', (s, o) => { const id = o.id ?? 'A', cells = candidates(s.field, s.player, id); return { art: map(s, cells), metrics: [['台号', id], ['候选格', cells.length]] }; }],
        ['range', '行动范围', (s) => { const paths = [...reachable(s.field, s.player.point, Math.min(6, s.field.limit - s.player.tick)).values()]; return { art: map(s, paths.map(p => p.point)), metrics: [['可达格', paths.length]], columns: ['地块', '最快耗时'], rows: paths.map(p => [p.point.join(','), p.cost]) }; }],
        ['terrain', '地形计时', (s) => ({ art: map(s, s.field.cells.filter(p => cost(s.field, p) > 1)), metrics: [['慢行格', s.field.rough.size], ['封闭格', s.field.blocked.size]] })],
        ['duel', '双人赛况', (s) => ({ columns: ['选手', '已用时间', '确认站数', '状态'], rows: [[s.player, '玩家'], [s.bot, '对手']].map(([r, n]) => [n, r.tick, r.finds.length, over(s) ? '完赛' : '进行中']) })],
        ['ranking', '争先计分', (s) => ({ columns: ['选手', '确认', '抢先', '未退押分', '分数'], rows: scores([s.player, s.bot], over(s)).map((r, i) => [i === 0 ? '玩家' : '对手', r.finds, r.early, r.staked, r.points]), description: over(s) ? '终场扣未退押分，可负分；每站确认 3 分，最早完成加 2 分，同刻并列。' : '进行中押记先不结算；每站确认 3 分，最早完成加 2 分，同刻并列。' })],
        ['wager', '押分退分', (s) => {
            const advice = advise(s.field, s.player);
            const rows = s.field.beacons.map(b => {
                const row = stationLedger(s.player, b.id);
                const cap = orderCap(s.field, b.id);
                return [b.id, row.staked, row.refunded, row.staked - row.refunded, cap ?? '不限', orderDeadline(s.field, b.id, s.player.tick), candidates(s.field, s.player, b.id).length];
            });
            return {
                columns: ['台号', '押分', '已退', '未退', '退分上限', '当前退分期限', '候选格'],
                rows,
                metrics: [['总押分', totalStaked(s.player)], ['已退分', totalRefunded(s.player)], ['未退押分', totalOutstanding(s.player)]],
                description: advice.guaranteed
                    ? `保证计划：台 ${advice.plan.id}，第一听 ${advice.plan.point1.join(',')}（${advice.plan.tick1} 刻），最晚退分 ${advice.plan.worstTick} 刻，剩余台位至多 ${advice.plan.worstLeft}。`
                    : '无保证计划：电脑按原寻台选合法动作。听空、无新排除和别台读数不退分。',
            };
        }],
        ['review', '逐轮回看', (s) => ({ columns: ['完成刻', '行动', '台号', '停留点', '结果'], rows: s.player.events.map(e => [e.tick, { listen: '听测', move: '移动', confirm: '确认', wait: '等待' }[e.kind], e.id, e.point.join(','), e.outcome]) })],
        ['save', '赛况保存', (s) => ({ metrics: [['已记录指令', s.log.length]], description: '比赛文件保存场地种子和玩家指令。导入后按同一排班和对手规则复算。' })],
    ];
    return defs.map(([id, label, read]) => ({ id, label, read: (s, o = {}) => ({ art: map(s), metrics: [['选手位置', s.player.point.join(',')]], ...read(s, o) }) }));
}
