import { svg, circle, text } from './svg.js';
import { key } from './terrain.js';

// 演练台面图：开放格、封闭格、力臂标注、信标、两席位置与倾倒痕迹。
export function drillMap(state, highlights = []) {
    const field = state.field;
    const cell = 44, pad = 10;
    const size = field.size * cell + pad * 2;
    const center = ([x, y]) => [pad + x * cell + cell / 2, pad + y * cell + cell / 2];
    let body = '';
    const lit = new Set(highlights.map(key));

    for (let y = 0; y < field.size; y++) {
        for (let x = 0; x < field.size; x++) {
            const id = key([x, y]);
            const blocked = field.blocked.has(id);
            const arm = field.arms.get(id);
            const isShore = id === key(field.start);
            let fill = '#1c3039';
            if (blocked)
                fill = '#49616a';
            else if (arm !== undefined)
                fill = lit.has(id) ? '#506741' : '#33455a';
            else if (isShore)
                fill = '#2c4434';
            body += rectSvg(pad + x * cell, pad + y * cell, cell - 4, fill);
            if (arm !== undefined) {
                const [cx, cy] = center([x, y]);
                body += text(cx - 14, cy - 4, `力臂 ${arm > 0 ? `+${arm}` : arm}`, '#9fc3e8');
            }
            if (isShore) {
                const [cx, cy] = center([x, y]);
                body += text(cx - 8, cy + 14, '岸', '#8fd49a');
            }
        }
    }

    for (const beacon of field.beacons) {
        const [cx, cy] = center(beacon.point);
        body += circle(cx, cy, 9, '#f2c14e');
        body += text(cx - 4, cy + 4, beacon.id, '#1c3039');
    }

    // 两席：甲绿、乙橙；倾倒当拍用红圈提示。
    const colors = { A: '#bee468', B: '#f2a983' };
    const offsets = { A: [-9, 9], B: [9, -9] };
    const lastLog = state.logs.at(-1);
    const collapsedTick = lastLog && !lastLog.stable ? lastLog.tick : null;
    for (const id of ['A', 'B']) {
        const seat = state.seats[id];
        const [cx, cy] = center(seat.point);
        const [ox, oy] = offsets[id];
        const eventAtDrop = collapsedTick !== null && seat.events.some(e => e.tick === collapsedTick && e.collapsed);
        if (eventAtDrop)
            body += ring(cx + ox, cy + oy, 11, '#e06c5c');
        body += circle(cx + ox, cy + oy, 8, colors[id]);
        body += text(cx + ox - 4, cy + oy + 4, id, '#10202a');
    }

    const lastTick = state.tick === 0 ? null : state.logs.at(-1);
    const caption = lastTick ? `第 ${lastTick.tick} 拍后 · 力矩 ${lastTick.torque} · ${lastTick.stable ? '台面稳' : '超限倾倒'}` : '演练未开始';
    return { svg: svg(size, size, body, `双席演练台面，${caption}`) };
}

function rectSvg(x, y, width, fill) {
    return `<rect x="${x}" y="${y}" width="${width}" height="${width}" rx="5" fill="${fill}"/>`;
}

function ring(x, y, r, color) {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="2"/>`;
}
