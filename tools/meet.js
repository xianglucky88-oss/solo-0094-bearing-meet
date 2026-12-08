#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { sampleMeet } from '../domain/sample.js';
import { meetViewData, runMeet } from '../domain/meet.js';

const inputPath = process.argv[2];
const source = inputPath ? JSON.parse(await readFile(inputPath, 'utf8')) : sampleMeet();
const result = runMeet(source, { auto: true });
const data = meetViewData(result);
console.log(JSON.stringify({
    selection: {
        selected: result.plan.selection.selected,
        tiedCount: result.plan.selection.tiedCount,
    },
    rounds: result.plan.rounds.map(round => ({
        index: round.index,
        frame: round.frame,
        seats: round.seats.map(seat => ({ name: seat.name, originalStart: seat.originalStart, actualStart: seat.start })),
        beacons: round.field.beacons.map(beacon => ({ id: beacon.id, offset: beacon.offset, point: beacon.point })),
    })),
    confirmationRows: data.confirmationRows,
    totals: data.totalRows,
}, null, 2));
