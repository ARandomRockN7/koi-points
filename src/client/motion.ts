import { flushSync } from 'react-dom';

export function withMotion(update: () => void) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
  if (!reduce && doc.startViewTransition) doc.startViewTransition(() => flushSync(update));
  else update();
}
