import { flushSync } from 'react-dom';

export function withMotion(update: () => void) {
  // Update immediately. A document view transition delayed taps and redrew the top heading.
  flushSync(update);
}
