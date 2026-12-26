import type { Delivery } from './types';
/** Any part of the page can ask the ground to show a ball again. */
const subs = new Set<(d: Delivery) => void>();
export const showAgain = (d: Delivery) => subs.forEach(f => f(d));
export const onShowAgain = (f: (d: Delivery) => void) => { subs.add(f); return () => { subs.delete(f); }; };
