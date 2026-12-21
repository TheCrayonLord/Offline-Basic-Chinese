import type { Word } from '../types';
import { SET01 } from './set01';
import { SET02 } from './set02';
import { SET03 } from './set03';
import { SET04 } from './set04';
import { SET05 } from './set05';
import { SET06 } from './set06';
import { SET07 } from './set07';
import { SET08 } from './set08';
import { SET09 } from './set09';
import { SET10 } from './set10';
import { SET11 } from './set11';
import { SET12 } from './set12';

export const WORDS: Word[] = [
  ...SET01, ...SET02, ...SET03, ...SET04, ...SET05, ...SET06,
  ...SET07, ...SET08, ...SET09, ...SET10, ...SET11, ...SET12,
];

export const WORD_BY_ID: Record<string, Word> = Object.fromEntries(WORDS.map(w => [w.id, w]));

// index 0 = set 1
export const SET_NAMES: string[] = [
  'Greetings and home',
  'Food and drink',
  'Numbers and money',
  'Family and people',
  'Time and dates',
  'Places and directions',
  'Everyday verbs',
  'Describing things',
  'Shopping',
  'Weather and body',
  'School and work',
  'City and travel',
];
