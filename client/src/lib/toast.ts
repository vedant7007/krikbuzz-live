const subs = new Set<(text: string) => void>();
export const toast = (text: string) => subs.forEach(f => f(text));
export const onToast = (f: (text: string) => void) => { subs.add(f); return () => { subs.delete(f); }; };
