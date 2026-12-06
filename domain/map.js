import { svg, line, circle, text } from './svg.js';
import { key } from './terrain.js';
export function map(state, highlights = [], traces = []) {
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
    const tour = field.beacons.find(b => b.kind === 'tour');
    if (tour) {
        const loop = [...tour.route, tour.route[0]].map(center);
        body += `<polyline points="${loop.map(point => point.join(',')).join(' ')}" fill="none" stroke="#8fb8c9" stroke-width="1.5" stroke-dasharray="5 4" stroke-linejoin="round"/>`;
        tour.route.forEach((point, index) => {
            const [x, y] = center(point);
            body += text(x - 12, y - 8, `${tour.id}${index}`, '#8fb8c9');
        });
    }
    for (const r of traces) {
        const [x, y] = center(r.at), angle = r.sector * Math.PI / 4;
        body += line(x, y, x + 26 * Math.cos(angle), y + 26 * Math.sin(angle), '#ffd28c', 2);
    }
    for (const f of player.finds) {
        const [x, y] = center(f.point);
        body += text(x - 4, y + 4, f.id, '#fff');
    }
    const [bx, by] = center(bot.point), [px, py] = center(player.point);
    body += circle(bx + 4, by - 4, 8, '#f2a983') + circle(px - 4, py + 4, 8, '#bee468');
    return { svg: svg(size + 16, size + 16, body, '场地图，绿点为玩家，橙点为对手；虚线为巡回台公开路线') };
}
