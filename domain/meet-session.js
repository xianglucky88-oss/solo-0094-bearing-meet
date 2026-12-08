import { createMeetRoundState, planTwoRoundMeet } from './meet.js';
import { turn, over } from './match.js';
import { decide } from './opponent.js';

export function createMeetSession(source) {
    const plan = planTwoRoundMeet(source);
    return {
        source,
        plan,
        rounds: plan.rounds.map(createMeetRoundState),
        current: 0,
    };
}

export function activeMeetRound(session, options = {}) {
    const index = Number.isInteger(options.meetRound) ? options.meetRound : session.current;
    return { index, config: session.plan.rounds[index], state: session.rounds[index] };
}

export function applyMeetAction(session, index, action) {
    const next = turn(session.rounds[index], action);
    session.rounds[index] = next;
    const event = next.player.events.at(-1);
    return `${session.plan.rounds[index].label} ${event.tick} 刻 · ${event.outcome}`;
}

export function autoPlayMeetRound(session, index) {
    let guard = 0;
    while (!over(session.rounds[index])) {
        const action = decide(session.plan.rounds[index].field, session.rounds[index].player);
        session.rounds[index] = turn(session.rounds[index], action);
        guard += 1;
        if (guard > 10000)
            throw new Error('自动推进超过安全步数。');
    }
    const state = session.rounds[index];
    return `${session.plan.rounds[index].label}结束：实际刻 ${state.player.tick}，玩家确认 ${state.player.finds.length} 台，对手确认 ${state.bot.finds.length} 台。`;
}
