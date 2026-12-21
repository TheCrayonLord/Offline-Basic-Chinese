import { touchStreak } from '../core/progress';
import type { App } from './router';
import { localDay } from './settings';

/** An app resumed from memory on a new day still counts that day for the streak. */
export function watchResume(doc: Document, app: App): () => void {
  const onVisible = () => {
    if (doc.visibilityState === 'visible') app.update(s => touchStreak(s, localDay(app.now())));
  };
  doc.addEventListener('visibilitychange', onVisible);
  return () => doc.removeEventListener('visibilitychange', onVisible);
}
