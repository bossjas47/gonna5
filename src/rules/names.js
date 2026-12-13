// Made-up medieval-ish names from syllables (no real or borrowed names).
const START = ['Ar', 'Bel', 'Cor', 'Dun', 'El', 'Fen', 'Gar', 'Hal', 'Ister', 'Kel', 'Lor', 'Mor', 'Nor', 'Oth', 'Ran', 'Sel', 'Tor', 'Val', 'Wyn'];
const MID = ['a', 'e', 'i', 'o', 'u', 'ae', 'ow', ''];
const TOWN_END = ['ford', 'dale', 'mere', 'wick', 'stead', 'holm', 'gate', 'brook', 'moor', 'burg'];
const PERSON_END = ['ric', 'wen', 'mund', 'ald', 'ith', 'an', 'el', 'ora', 'ys', 'gar'];

export const townName = (rng) => rng.pick(START) + rng.pick(MID) + rng.pick(TOWN_END);
export const personName = (rng) => rng.pick(START) + rng.pick(MID) + rng.pick(PERSON_END);
