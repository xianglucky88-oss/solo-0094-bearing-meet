import { map } from './map.js';
import { over } from './match.js';
import { sectorName } from './bearing.js';
import { candidates } from './evidence.js';
import { cost, key } from './terrain.js';
import { reachable } from './route.js';
import { emitting, windowWait } from './signals.js';
import { scores } from './scoring.js';
import { replayFile } from './snapshot.js';
import { createHandoverWorkbench, handoverActionLabels } from './handover-workbench.js';

let fallbackHandoverWorkbench;
function handoverWorkbench(session) {
    if (session?.handover)
        return session.handover;
    fallbackHandoverWorkbench ??= createHandoverWorkbench();
    return fallbackHandoverWorkbench;
}

function readHandoverView(session) {
    const wb = handoverWorkbench(session);
    const rows = [];
    wb.currentSeats.forEach((seat) => {
        for (const event of seat.events) {
            rows.push([
                seat.name,
                event.tick,
                handoverActionLabels[event.kind] ?? event.kind,
                event.id || (event.ids?.length ? event.ids.join('+') : '—'),
                event.outcome,
            ]);
        }
    });
    if (rows.length === 0)
        rows.push(['—', '—', '—', '—', '存档已恢复；点击“执行全部规划”查看入账序列。']);

    const highlights = [];
    const highlighted = new Set();
    const addHighlight = point => {
        const id = key(point);
        if (!highlighted.has(id)) {
            highlighted.add(id);
            highlights.push(point);
        }
    };
    wb.field.stations.forEach(addHighlight);
    for (const seat of wb.currentSeats)
        Object.values(seat.known).forEach(addHighlight);

    const mapSeat = seat => ({
        point: seat.point,
        finds: seat.confirmed.map(id => ({
            id,
            point: seat.known[id] ?? wb.field.beacons.find(beacon => beacon.id === id)?.point ?? seat.point,
        })),
    });
    const art = map(
        { field: wb.field, player: mapSeat(wb.currentSeats[0]), bot: mapSeat(wb.currentSeats[1] ?? wb.currentSeats[0]) },
        highlights,
        wb.currentSeats.flatMap(seat => seat.readings ?? []),
    );
    const scoreText = wb.scores.map(score =>
        `${score.name}：实收${score.accepted}张，${score.points}分${score.early ? `（首交加分${2 * score.early}）` : ''}`).join('；');

    return {
        description: `${wb.scenario.summary} 排序规则：先最大化实收张数，再依次比较从早到晚的完成刻，最后按台号。${scoreText}`,
        metrics: [
            ['验收场景', wb.scenario.label],
            ['规划动作', wb.plans.reduce((total, plan) => total + plan.actions.length, 0)],
            ['已执行动作', wb.progress.reduce((total, count) => total + count, 0)],
            ['最终实收', wb.finalSeats.reduce((total, seat) => total + seat.receipts.length, 0)],
            ['搜索节点', wb.plans.reduce((total, plan) => total + plan.explored, 0)],
        ],
        columns: ['席位', '完成刻', '动作', '台号/凭证', '实际结果'],
        rows,
        art,
    };
}
export function views() {
    const defs = [
        ['field', '现场地图', (s) => ({ metrics: [['刻数', s.player.tick], ['剩余', s.field.limit - s.player.tick]], description: '绿色为玩家，橙色为对手。只在脚下检查对应台号。' })],
        ['windows', '发射排班', (s) => ({ columns: ['台号', '现在', '等待刻数'], rows: s.field.beacons.map(b => [b.id, emitting(b, s.player.tick) ? '发射' : '静默', windowWait(b, s.player.tick)]) })],
        ['bearings', '方位读数', (s) => ({ art: map(s, [], s.player.readings), columns: ['刻', '台号', '听测点', '方位', '误差扇区'], rows: s.player.readings.map(r => [r.tick, r.id, r.at.join(','), sectorName(r.sector), r.spread]) })],
        ['coverage', '候选地块', (s, o) => { const id = o.id ?? 'A', cells = candidates(s.field, s.player, id); return { art: map(s, cells), metrics: [['台号', id], ['候选格', cells.length]] }; }],
        ['range', '行动范围', (s) => { const paths = [...reachable(s.field, s.player.point, Math.min(6, s.field.limit - s.player.tick)).values()]; return { art: map(s, paths.map(p => p.point)), metrics: [['可达格', paths.length]], columns: ['地块', '最快耗时'], rows: paths.map(p => [p.point.join(','), p.cost]) }; }],
        ['terrain', '地形计时', (s) => ({ art: map(s, s.field.cells.filter(p => cost(s.field, p) > 1)), metrics: [['慢行格', s.field.rough.size], ['封闭格', s.field.blocked.size]] })],
        ['duel', '双人赛况', (s) => ({ columns: ['选手', '已用时间', '确认站数', '状态'], rows: [[s.player, '玩家'], [s.bot, '对手']].map(([r, n]) => [n, r.tick, r.finds.length, over(s) ? '完赛' : '进行中']) })],
        ['ranking', '争先计分', (s) => ({ columns: ['选手', '确认', '抢先', '分数'], rows: scores([s.player, s.bot]).map((r, i) => [i === 0 ? '玩家' : '对手', r.finds, r.early, r.points]), description: '每站确认 3 分，最早完成加 2 分，同刻并列。' })],
        ['review', '逐轮回看', (s) => ({ columns: ['完成刻', '行动', '台号', '停留点', '结果'], rows: s.player.events.map(e => [e.tick, { listen: '听测', move: '移动', confirm: '确认', wait: '等待' }[e.kind], e.id, e.point.join(','), e.outcome]) })],
        ['save', '赛况保存', (s) => ({ metrics: [['已记录指令', s.log.length]], description: '比赛文件保存场地种子和玩家指令。导入后按同一排班和对手规则复算。' })],
        ['handover', '返站交证', (s, o, session) => readHandoverView(session)],
    ];
    return defs.map(([id, label, read]) => ({
        id,
        label,
        read: (s, o = {}, session) => ({ art: map(s), metrics: [['选手位置', s.player.point.join(',')]], ...read(s, o, session) }),
    }));
}
