import { map } from './map.js';
import { over } from './match.js';
import { sectorName } from './bearing.js';
import { candidates } from './evidence.js';
import { cost } from './terrain.js';
import { reachable } from './route.js';
import { emitting, windowWait } from './signals.js';
import { scores } from './scoring.js';
import { replayFile } from './snapshot.js';
import { publicBoard, reviewStatus, SEAT_LABEL } from './broadcast.js';

const ACTION_NAMES = { listen: '听测', move: '移动', confirm: '确认', wait: '等待', review: '复核' };

export function views() {
    const defs = [
        ['field', '现场地图', (s) => ({ metrics: [['刻数', s.player.tick], ['剩余', s.field.limit - s.player.tick]], description: s.mode === 'broadcast' ? '广播赛同一时钟逐刻推进；蓝环为已公告台格，绿点为玩家，橙点为对手。' : '绿色为玩家，橙色为对手。只在脚下检查对应台号。' })],
        ['windows', '发射排班', (s) => ({ columns: ['台号', '现在', '等待刻数'], rows: s.field.beacons.map(b => [b.id, emitting(b, s.player.tick) ? '发射' : '静默', windowWait(b, s.player.tick)]) })],
        ['bearings', '方位读数', (s) => ({ art: map(s, [], s.player.readings), columns: ['刻', '台号', '听测点', '方位', '误差扇区'], rows: s.player.readings.map(r => [r.tick, r.id, r.at.join(','), sectorName(r.sector), r.spread]) })],
        ['coverage', '候选地块', (s, o) => { const id = o.id ?? 'A', cells = candidates(s.field, s.player, id); return { art: map(s, cells), metrics: [['台号', id], ['候选格', cells.length]] }; }],
        ['range', '行动范围', (s) => { const paths = [...reachable(s.field, s.player.point, Math.min(6, s.field.limit - s.player.tick)).values()]; return { art: map(s, paths.map(p => p.point)), metrics: [['可达格', paths.length]], columns: ['地块', '最快耗时'], rows: paths.map(p => [p.point.join(','), p.cost]) }; }],
        ['terrain', '地形计时', (s) => ({ art: map(s, s.field.cells.filter(p => cost(s.field, p) > 1)), metrics: [['慢行格', s.field.rough.size], ['封闭格', s.field.blocked.size]] })],
        ['duel', '双人赛况', (s) => {
            if (s.mode === 'broadcast') {
                const board = publicBoard(s);
                return {
                    columns: ['选手', '已用刻', '确认(公开)', '状态'],
                    rows: [
                        ['玩家', s.player.tick, s.player.finds.length, s.ended ? '终场' : '进行中'],
                        ['对手', s.bot.tick, board.bot.confirms, s.ended ? '终场已揭晓' : board.bot.hiddenConfirms ? `进行中（${board.bot.hiddenConfirms} 台确认未公开）` : '进行中'],
                    ],
                    description: '广播赛双方共用逐刻时钟；对手确认分随该台公告公开，公告后的确认完成时公开，末刻只揭晓未公开确认。',
                };
            }
            return { columns: ['选手', '已用时间', '确认站数', '状态'], rows: [[s.player, '玩家'], [s.bot, '对手']].map(([r, n]) => [n, r.tick, r.finds.length, over(s) ? '完赛' : '进行中']) };
        }],
        ['ranking', '争先计分', (s) => {
            if (s.mode === 'broadcast') {
                const board = publicBoard(s);
                return {
                    columns: ['选手', '现场确认', '首证加分', '复核加分', '总分'],
                    rows: [
                        ['玩家', `${board.player.confirms} 台 / ${board.player.confirms * 3} 分`, board.player.first * 2, board.player.reviews * 2, board.player.points],
                        ['对手（公开）', `${board.bot.confirms} 台 / ${board.bot.confirms * 3} 分`, board.bot.first * 2, board.bot.reviews * 2, board.bot.points],
                    ],
                    description: '现场确认每台 3 分，本席立即可见；已公告台的实际首证者各加 2 分（同刻首证并列）；复核每席每台一次加 2 分，完成即公开。未公告的对手确认在公告或终场揭晓前不计入公开榜。',
                };
            }
            return { columns: ['选手', '确认', '抢先', '分数'], rows: scores([s.player, s.bot]).map((r, i) => [i === 0 ? '玩家' : '对手', r.finds, r.early, r.points]), description: '每站确认 3 分，最早完成加 2 分，同刻并列。' };
        }],
        ['review', '逐轮回看', (s) => {
            if (s.mode === 'broadcast') {
                return {
                    columns: ['结束刻', '行动', '台号', '结果', '截至该行动结束的公告', '当时可复核台', '玩家公开分', '对手公开分'],
                    rows: s.frames.map(f => [
                        f.tick,
                        ACTION_NAMES[f.action.kind] ?? f.action.kind,
                        f.action.id || '—',
                        f.outcome,
                        f.announcements.length ? f.announcements.map(a => `${a.id}@${a.tick}(${a.first.map(x => SEAT_LABEL[x]).join('/')})`).join('；') : '—',
                        f.reviewEligible.join('、') || '—',
                        f.scores.player.points,
                        f.scores.bot.points,
                    ]),
                    description: '按各行动结束时的公告、复核资格与公开榜呈现；非法动作不追加帧。',
                };
            }
            return { columns: ['完成刻', '行动', '台号', '停留点', '结果'], rows: s.player.events.map(e => [e.tick, { listen: '听测', move: '移动', confirm: '确认', wait: '等待' }[e.kind], e.id, e.point.join(','), e.outcome]) };
        }],
        ['save', '赛况保存', (s) => ({ metrics: [['已记录指令', s.log.length]], description: s.mode === 'broadcast' ? '广播赛文件保存场地种子、广播工单与玩家指令；导入后按逐刻广播规则复算，可继续续赛。' : '比赛文件保存场地种子和玩家指令。导入后按同一排班和对手规则复算。' })],
        ['broadcast', '赛场广播', (s) => {
            if (s.mode !== 'broadcast')
                return {
                    metrics: [['模式', '原赛制'], ['选手位置', s.player.point.join(',')]],
                    columns: ['说明'],
                    rows: [['当前素材未附 broadcast 广播工单；点“载入广播示例”或在素材 JSON 中加入广播工单即可启用，不开广播时沿用原赛制。']],
                };
            const board = publicBoard(s);
            const eligible = s.announcements.filter(a => reviewStatus(s, 'player', a.id).ok).map(a => a.id);
            const marks = s.announcements.map(a => ({ point: a.point, label: a.id, color: '#8fd6ff' }));
            const announcementRows = s.announcements.map(a => [a.id, a.point.join(','), a.tick, a.firstTick, a.first.map(seat => SEAT_LABEL[seat]).join('、')]);
            if (!announcementRows.length)
                announcementRows.push(['—', '—', '—', '—', '暂无公告']);
            return {
                art: map(s, [], [], marks),
                metrics: [
                    ['当前刻', s.clock], ['赛限', s.field.limit], ['剩余刻', s.field.limit - s.clock],
                    ['已公告台', s.announcements.length], ['本席可复核', eligible.join('、') || '无'],
                    ['终场', s.finale ? '已揭晓未公开确认' : '广播进行中'],
                ],
                columns: ['台号', '台格', '公告刻', '首证刻', '实际首证者'],
                rows: announcementRows,
                tables: [
                    {
                        title: '公开计分榜',
                        columns: ['席位', '确认台数', '首证加分', '复核加分', '总分'],
                        rows: [
                            ['玩家（本席全见）', board.player.confirms, board.player.first * 2, board.player.reviews * 2, board.player.points],
                            ['对手（公开）', board.bot.confirms + (board.bot.hiddenConfirms ? `（${board.bot.hiddenConfirms} 台未公开）` : ''), board.bot.first * 2, board.bot.reviews * 2, board.bot.points],
                        ],
                    },
                    {
                        title: '复核入口资格（须在公告台格花一刻，于公告后第一或第二刻完成）',
                        columns: ['台号', '公告刻', '完成窗口', '本席资格', '当前位置'],
                        rows: s.announcements.map(a => {
                            const status = reviewStatus(s, 'player', a.id);
                            return [a.id, a.tick, `${a.tick + 1}、${a.tick + 2} 刻`, status.ok ? '可复核' : status.reason, s.player.point.join(',')];
                        }),
                    },
                ],
                description: '每刻先结算完成的行动，再播公告（满足确认刻+延时、广播席可用刻与各台许可刻；每刻最多一台，台数最多优先，再逐刻比较台号，空档最后），再受理新动作。末刻只揭晓未公开确认及其三分，不发首证、不开放复核。',
            };
        }],
    ];
    return defs.map(([id, label, read]) => ({ id, label, read: (s, o = {}) => ({ art: map(s), metrics: [['选手位置', s.player.point.join(',')]], ...read(s, o) }) }));
}

export { replayFile };
