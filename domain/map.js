import { svg, line, circle, text } from './svg.js';
import { key } from './terrain.js';
export function map(state, highlights = [], traces = [], marks = []) {
    const { field, player, bot } = state, size = field.size * 38;
    const center = ([x, y]) => [x * 38 + 27, y * 38 + 27];
    let body = '';
    const accepted = new Set(highlights.map(key));
    for (let y = 0; y < field.size; y++)
        for (let x = 0; x < field.size; x++) {
            const id = key([x, y]);
            const fill = field.blocked.has(id) ? '#49616a' : accepted.has(id) ? '#506741' : field.rough.has(id) ? '#654f35' : '#1c3039';
            body += `<rect x="${x * 38 + 9}" y="${y * 38 + 9}" width="36" height="36" rx="4" fill="${fill}"/>`;
        }
    for (const r of traces) {
        const [x, y] = center(r.at), angle = r.sector * Math.PI / 4;
        body += line(x, y, x + 26 * Math.cos(angle), y + 26 * Math.sin(angle), '#ffd28c', 2);
    }
    for (const mark of marks) {
        const [x, y] = center(mark.point);
        const color = mark.color ?? '#8fd6ff';
        body += `<circle cx="${x}" cy="${y}" r="15" fill="none" stroke="${color}" stroke-width="2.5"/>`;
        body += text(x - 5, y + 5, mark.label, color);
    }
    for (const f of player.finds) {
        const [x, y] = center(f.point);
        body += text(x - 4, y + 4, f.id, '#fff');
    }
    const [bx, by] = center(bot.point), [px, py] = center(player.point);
    body += circle(bx + 4, by - 4, 8, '#f2a983') + circle(px - 4, py + 4, 8, '#bee468');
    const label = marks.length ? '场地图，绿点为玩家，橙点为对手，蓝环为广播公告台格' : '场地图，绿点为玩家，橙点为对手';
    return { svg: svg(size + 16, size + 16, body, label) };
}
