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
