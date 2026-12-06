import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runBroadcast, canonicalBroadcastConfig } from '../domain/broadcast.js';

function summarize(state) {
    return {
        tick: state.tick,
        status: state.status,
        completed: Object.fromEntries(
            state.jobs
                .filter(job => job.status === 'completed')
                .map(job => [job.station, job.completedAt])
        ),
        pending: state.jobs
            .filter(job => job.status !== 'completed')
            .map(job => ({ station: job.station, declaredAt: job.declaredAt, deadline: job.deadline })),
        readings: state.readings.map(reading => ({
            station: reading.station,
            tick: reading.tick,
            at: reading.at,
            bearing: reading.bearing
        })),
        lifecycle: state.events
            .filter(event => ['broadcast-start', 'broadcast-interrupted', 'broadcast-complete', 'bearing-recorded', 'listen-expired'].includes(event.type))
            .map(event => ({
                type: event.type,
                tick: event.tick,
                station: event.station ?? null,
                attempt: event.attempt ?? null,
                listenerId: event.listenerId ?? null
            }))
    };
}

const argument = process.argv[2];
if (!argument || argument === 'first' || argument === 'second') {
    const variant = argument === 'second' ? 'second' : 'first';
    const state = runBroadcast(canonicalBroadcastConfig(variant));
    console.log(JSON.stringify({ scenario: variant, ...summarize(state) }, null, 2));
} else {
    const input = JSON.parse(await readFile(resolve(argument), 'utf8'));
    const state = runBroadcast(input);
    console.log(JSON.stringify(summarize(state), null, 2));
}
