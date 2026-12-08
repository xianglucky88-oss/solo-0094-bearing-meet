import { svg, text, circle } from './svg.js';
import { key } from './terrain.js';

const CELL = 38;
const PAD = 16;
const CENTER = point => [point[0] * CELL + 27, point[1] * CELL + 27];
const ZONE_FILL = ['#4f86b5', '#c9824f'];
const ZONE_STROKE = ['#8cc7ff', '#ffc08a'];

function cellBody(field, options = {}) {
    let body = '';
    for (let y = 0; y < field.size; y++)
        for (let x = 0; x < field.size; x++) {
            const id = key([x, y]);
            const fill = field.blocked.has(id) ? '#49616a' : field.rough.has(id) ? '#654f35' : '#1c3039';
            body += `<rect x="${x * CELL + 9}" y="${y * CELL + 9}" width="36" height="36" rx="4" fill="${fill}"/>`;
        }
    const zones = options.zones ?? field.zones ?? [];
    zones.forEach((zone, zoneIndex) => {
        const colorIndex = zoneIndex % ZONE_FILL.length;
        for (const point of zone) {
            const [x, y] = point;
            body += `<rect x="${x * CELL + 10}" y="${y * CELL + 10}" width="34" height="34" rx="4" fill="${ZONE_FILL[colorIndex]}" fill-opacity="0.34" stroke="${ZONE_STROKE[colorIndex]}" stroke-width="1.5"/>`;
        }
    });
    return body;
}

function marker(point, label, fill, labelColor = '#102027', radius = 9) {
    const [cx, cy] = CENTER(point);
    return circle(cx, cy, radius, fill)
        + `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#0b151b" stroke-width="1.5"/>`
        + text(cx - (label.length > 1 ? 7 : 4), cy + 4, label, labelColor);
}

function legend(width, y, items) {
    const step = Math.floor((width - 20) / items.length);
    return items.map((item, index) => {
        const x = 10 + index * step;
        return `<rect x="${x}" y="${y - 10}" width="12" height="12" rx="2" fill="${item.color}"/>`
            + text(x + 17, y, item.label, '#cfe3da');
    }).join('');
}

export function meetSetupSvg(plan) {
    const width = plan.size * CELL + PAD;
    const height = plan.size * CELL + 42;
    let body = cellBody(plan.rounds[0].field, { zones: plan.zones });
    plan.beacons.forEach((beacon, index) => {
        const [cx, cy] = CENTER(beacon.point);
        body += `<circle cx="${cx}" cy="${cy}" r="11" fill="#101b22" stroke="#ffd28c" stroke-width="2"/>`;
        body += text(cx - 4, cy + 4, beacon.id, '#ffd28c');
    });
    const selected = plan.selection.selected;
    body += marker(selected.firstPoint, '玩', '#bee468');
    body += marker(selected.secondPoint, '敌', '#f2a983');
    body += legend(width, plan.size * CELL + 27, [
        { color: ZONE_FILL[0], label: '一区' },
        { color: ZONE_FILL[1], label: '二区' },
        { color: '#ffd28c', label: '台位' },
    ]);
    return svg(width, height, body, '两轮换场布场原坐标：两区、选定起点与三台位置');
}

export function meetRoundSvg(plan, roundIndex, roundState) {
    const round = plan.rounds[roundIndex];
    const field = round.field;
    const width = plan.size * CELL + PAD;
    const height = plan.size * CELL + 42;
    let body = cellBody(field);
    for (const reading of roundState.player.readings ?? []) {
        const [x, y] = CENTER(reading.at);
        const angle = reading.sector * Math.PI / 4;
        body += `<line x1="${x}" y1="${y}" x2="${x + 26 * Math.cos(angle)}" y2="${y + 26 * Math.sin(angle)}" stroke="#ffd28c" stroke-width="2" opacity="0.75"/>`;
    }
    for (const find of roundState.player.finds ?? [])
        body += marker(find.point, find.id, '#bee468', '#102027', 8);
    for (const find of roundState.bot.finds ?? [])
        body += marker(find.point, find.id, '#f2a983', '#102027', 8);
    const [bx, by] = CENTER(roundState.bot.point);
    const [px, py] = CENTER(roundState.player.point);
    body += circle(bx + 5, by - 5, 8, '#f2a983') + circle(px - 5, py + 5, 8, '#bee468');
    body += legend(width, plan.size * CELL + 27, [
        { color: '#bee468', label: '玩家' },
        { color: '#f2a983', label: '对手' },
        { color: '#ffd28c', label: '射线' },
    ]);
    return svg(width, height, body, `${round.label}实际坐标地图，${round.frame === 'half-turn' ? '全场已半转' : '使用布场原坐标'}`);
}
