import { map } from './map.js';
import { over } from './match.js';
import { sectorName } from './bearing.js';
import { candidates } from './evidence.js';
import { cost } from './terrain.js';
import { reachable } from './route.js';
import { emitting, windowWait } from './signals.js';
import { scores } from './scoring.js';
import { publicRecord, publicShareFile, tournamentArchiveFile } from './archive.js';
const ACTION_LABELS = {
    listen: '具名听测',
    listenGroup: '组频收听',
    groupListen: '组频收听',
    move: '移动',
    confirm: '现场确认',
    wait: '等待',
};
export function views() {
    const defs = [
        ['field', '现场地图', (s) => ({ metrics: [['刻数', s.player.tick], ['剩余', s.field.limit - s.player.tick]], description: '绿色为玩家，橙色为对手。只在脚下检查对应台号；候选格由本席证据联合求解。' })],
        ['windows', '发射排班', (s) => ({ columns: ['台号', '相位', '组别', '现在', '等待刻数'], rows: s.field.beacons.map(b => [b.id, b.phase ?? b.offset, b.group ?? '旧赛', emitting(b, s.player.tick) ? '发射' : '静默', windowWait(b, s.player.tick)]) })],
        ['bearings', '方位读数', (s) => ({ art: map(s, [], s.player.readings, { showOpponent: false }), columns: ['刻', '台号', '听测点', '方位', '误差扇区'], rows: s.player.readings.map(r => [r.tick, r.id, r.at.join(','), sectorName(r.sector), r.spread]) })],
        ['cofreq', '共频收听', (s) => {
            const records = s.player.groupRecords ?? [];
            const bearings = records.flatMap(record => record.bearings.map(bearing => ({ record, bearing })));
            const traces = bearings.map(({ record, bearing }) => ({ at: record.at, sector: bearing.sector }));
            return {
                art: map(s, [], traces, { showOpponent: false }),
                metrics: [['组听记录', records.length], ['无台号方位', bearings.length], ['监听组', s.field.groups?.map(g => g.id).join('、') || '无']],
                columns: ['起步刻', '监听格', '监听组', '正在发射且未确认', '无台号方位', '原始误差', '同扇区条数'],
                rows: bearings.map(({ record, bearing }) => [
                    record.tick,
                    record.at.join(','),
                    record.groupId,
                    record.active.join('、') || '—',
                    sectorName(bearing.sector),
                    bearing.error ?? 0,
                    record.bearings.filter(item => item.sector === bearing.sector).length,
                ]),
                description: '组听只保存本席记录：发射台号集合与无台号方位分离；同扇区重复读数不去重，候选按同刻不同台和组内互异台位联合解释。',
            };
        }],
        ['coverage', '候选地块', (s, o) => { const id = o.id ?? 'A', cells = candidates(s.field, s.player, id); return { art: map(s, cells, [], { showOpponent: false }), metrics: [['台号', id], ['候选格', cells.length]], description: '候选条件是存在一套组内互异、全场固定的台位，解释本席全部读数、失败排除和已确认位置。' }; }],
        ['range', '行动范围', (s) => { const paths = [...reachable(s.field, s.player.point, Math.min(6, s.field.limit - s.player.tick)).values()]; return { art: map(s, paths.map(p => p.point)), metrics: [['可达格', paths.length]], columns: ['地块', '最快耗时'], rows: paths.map(p => [p.point.join(','), p.cost]) }; }],
        ['terrain', '地形计时', (s) => ({ art: map(s, s.field.cells.filter(p => cost(s.field, p) > 1)), metrics: [['慢行格', s.field.rough.size], ['封闭格', s.field.blocked.size]] })],
        ['duel', '双人赛况', (s) => ({ columns: ['选手', '已用时间', '确认站数', '状态'], rows: [[s.player, '玩家'], [s.bot, '对手']].map(([r, n]) => [n, r.tick, r.finds.length, over(s) ? '完赛' : '进行中']) })],
        ['ranking', '争先计分', (s) => ({ columns: ['选手', '确认', '抢先', '分数'], rows: scores([s.player, s.bot]).map((r, i) => [i === 0 ? '玩家' : '对手', r.finds, r.early, r.points]), description: '每站确认 3 分，最早完成加 2 分，同刻并列。' })],
        ['review', '逐轮回看', (s) => ({ columns: ['完成刻', '行动', '台号/组', '停留点', '结果'], rows: s.player.events.map(e => [e.tick, ACTION_LABELS[e.kind] ?? e.kind, e.id || e.group || '—', e.point.join(','), e.outcome]) })],
        ['save', '赛况保存', (s) => ({
            metrics: [['已记录指令', s.log.length], ['组听记录', s.player.groupRecords?.length ?? 0]],
            description: '赛务存档另存种子、指令及双方证据，可续同一局；公开分享仅含本席证据，不含对手收听、隐藏台位或种子。',
            files: [tournamentArchiveFile(s), publicShareFile(s)],
        })],
        ['share', '公开分享', (s) => {
            const record = publicRecord(s);
            return {
                art: map(s, [], [], { showOpponent: false }),
                metrics: [['本席刻数', record.evidence.tick], ['组听记录', record.evidence.groupRecords.length], ['公开候选台', Object.keys(record.candidates).length]],
                columns: ['台号', '候选格数', '候选格'],
                rows: s.field.beacons.map(beacon => {
                    const cells = record.candidates[beacon.id] ?? [];
                    return [beacon.id, cells.length, cells.map(point => point.join(',')).join(' ') || '—'];
                }),
                files: [publicShareFile(s)],
                description: '公开回看和分享只序列化当前席的读数、组听记录、排除、确认和候选；种子、真实台位与对手证据只保留在私有赛务存档中。',
            };
        }],
    ];
    return defs.map(([id, label, read]) => ({ id, label, read: (s, o = {}) => ({ art: map(s), metrics: [['选手位置', s.player.point.join(',')]], ...read(s, o) }) }));
}
