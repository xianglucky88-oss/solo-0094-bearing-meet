// Compatibility entry point for the two-round exchange meet feature.
export * from './meet.js';
export {
    planTwoRoundMeet as solveTwoRoundMeet,
    planTwoRoundMeet as createTwoRoundPlan,
    chooseStartCells as chooseTwoRoundStarts,
    runMeet as playTwoRoundMeet,
    scoreMeet as scoreTwoRoundMeet,
} from './meet.js';
