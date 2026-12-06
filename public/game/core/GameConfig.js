/** Central runtime constants shared by the simulation and renderer. */
export const GAME_CONFIG = Object.freeze({
    /** Road width for Time Attack (and menus). Unchanged since 2.2.x. */
    roadWidth: 25.5,
    /** 2.2.4: AI Grand Prix only - a moderately wider road (+~12%) for the 26-car field. */
    grandPrixRoadWidth: 28.6,
    roadSamples: 1900,
    fixedDeltaSeconds: 1 / 120,
    maxCatchUpSteps: 12,
    rendererMaxPixelRatio: 1.45,
    rendererHighPixelRatio: 1.8,
    rendererLowPixelRatio: 1,
});
/**
 * 2.2.3a: user-facing game identity and Grand Prix field size.
 * Internal identifiers (storage keys, `ULTIMATE_RACING_DIAGNOSTICS`, CSS/JS ids) intentionally keep their old names
 * so existing saves and integrations stay compatible.
 */
export const GAME_INFO = Object.freeze({
    name: 'GRANDPRIX 26',
    version: '2.2.8',
    /** AI opponents in an AI Grand Prix. The player is added on top of this. */
    aiOpponents: 25,
});
/** Total cars on a Grand Prix grid (player + AI). */
export const GRID_SIZE = GAME_INFO.aiOpponents + 1;
//# sourceMappingURL=GameConfig.js.map