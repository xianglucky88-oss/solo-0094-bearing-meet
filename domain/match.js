import { course } from './course.js';
import { createRunner, act } from './runner.js';
import { decide } from './opponent.js';
import { describe } from './actions.js';
import { sequence, requireThat } from './guard.js';
export function start(input) {
    const field = course(input);
    const initial = { source: input, field, player: createRunner(field.start[0]), bot: createRunner(field.start[1]), log: [] };
    return sequence(input.replay ?? [], 0, field.limit, '行动记录').reduce(turn, initial);
}
export const over = state => state.player.tick >= state.field.limit || state.player.finds.length === state.field.beacons.length;
export function turn(state, action) {
    requireThat(!over(state), '比赛已结束。');
    const { field } = state;
    const player = act(field, state.player, action);
    let bot = state.bot;
    const horizon = player.tick;
    while (bot.tick < horizon && bot.finds.length < field.beacons.length) {
        const next = decide(field, bot);
        if (bot.tick + describe(field, bot, next).cost > horizon)
            break;
        bot = act(field, bot, next);
    }
    return { ...state, player, bot, log: [...state.log, structuredClone(action)] };
}
