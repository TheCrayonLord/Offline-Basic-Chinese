import { SET_NAMES } from '../../core/words';

export interface StageDef { n: number; name: string; set: number; scene: string }

const SCENES = ['village', 'teahouse', 'market', 'courtyard', 'clocktower', 'crossroads',
  'workshop', 'garden', 'bazaar', 'riverside', 'school', 'city'];

/** Twelve stages; stage n teaches set n. */
export const STAGES: StageDef[] = SCENES.map((scene, i) => ({ n: i + 1, name: SET_NAMES[i], set: i + 1, scene }));
