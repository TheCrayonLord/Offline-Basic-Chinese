export type Tag = 'greeting'|'food'|'drink'|'number'|'measure'|'money'|'family'|'time'|'place'
  |'verb'|'adjective'|'shopping'|'weather'|'body'|'school'|'work'|'travel'|'other';

export type Measure = '个'|'碗'|'杯'|'瓶'|'盘';

export interface Word {
  id: string;            // stable, ascii, e.g. 'mian'
  hanzi: string; pinyin: string; english: string;
  set: number;           // 1..12
  tags: Tag[];
  stall?: { icon: string; measure: Measure; price: number }; // icon = key into src/art food art (Task 11), ascii e.g. 'noodles'; price in whole 块, 1..20
}

export type Level = 0 | 1 | 2 | 3 | 4 | 5;

export interface WordState { level: Level; seen: number; lastSeen: number; due: number; taught: boolean }

export interface Save {
  version: 1;
  words: Record<string, WordState>;      // absent = never met
  openSets: number[]; earlyWords: string[];
  streak: { count: number; lastDay: string };   // lastDay 'YYYY-MM-DD' local, '' if never
  coins: number;
  stall: { day: number; menu: string[]; upgrades: { patience: number; tray: number }; rushBest: number;
    toIntroduce?: string[] };  // bought word ids not yet introduced; the next normal day's first customers order one each
  journey: { stage: number; stars: number[] };  // stage = highest unlocked, 1-based
  fallingBest: number;
  numbers: { level: number; best: number[] };  // level = highest open, 1..6; best[i] = best first-try score (0..10) for level i+1
  settings: { sound: boolean; pinyin: 'always' | 'mistake' | 'never';
    soundHintSeen?: boolean };  // the menu has shown the "no usable sound" note once
}
