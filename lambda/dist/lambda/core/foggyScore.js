import { visibilityToFogBand } from './fogBand.js';
const VIS_PENALTY = {
    clear: 0,
    mist: 12,
    fog: 28,
    moderate: 45,
    dense: 62,
    very_dense: 80,
};
function getAirPenalty(aqi) {
    if (aqi === null || Number.isNaN(aqi))
        return 0;
    if (aqi <= 50)
        return 0;
    if (aqi <= 100)
        return 5;
    if (aqi <= 200)
        return 10;
    if (aqi <= 300)
        return 18;
    if (aqi <= 400)
        return 26;
    return 34;
}
export function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
}
/** Computes the 0-100 Foggy score and its band label. */
export function computeFoggyScore(input) {
    const fogBand = input.visibilityMeters !== null ? visibilityToFogBand(input.visibilityMeters) : 'clear';
    const visPenalty = VIS_PENALTY[fogBand];
    const airPenalty = getAirPenalty(input.aqi);
    const calmPenalty = input.windKph !== null && input.windKph < 2 ? 8 : 0;
    const score = clamp(Math.round(100 - visPenalty - airPenalty - calmPenalty), 0, 100);
    let band = 'Shut in';
    if (score >= 85)
        band = 'Clear run';
    else if (score >= 65)
        band = 'Hazy';
    else if (score >= 40)
        band = 'Fogged';
    else if (score >= 15)
        band = 'Heavy';
    return {
        score,
        band,
        fogBand,
        visPenalty,
        airPenalty,
        calmPenalty,
    };
}
