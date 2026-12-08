import { element } from './dom.js';

function table(columns, rows) {
    const host = element('table');
    const header = host.createTHead().insertRow();
    for (const label of columns) {
        const heading = element('th', label);
        heading.scope = 'col';
        header.append(heading);
    }
    const body = host.createTBody();
    for (const row of rows) {
        const entry = body.insertRow();
        for (const cell of row)
            entry.append(element('td', cell ?? '—'));
    }
    return host;
}

export function records(columns, rows, tables = []) {
    const host = document.querySelector('#records');
    host.hidden = columns.length === 0 && tables.length === 0;
    host.replaceChildren();
    if (columns.length)
        host.append(table(columns, rows));
    for (const extra of tables) {
        if (!extra?.columns?.length)
            continue;
        const title = element('h3', extra.title ?? '');
        title.style.margin = '18px 0 8px';
        host.append(title, table(extra.columns, extra.rows ?? []));
    }
}
