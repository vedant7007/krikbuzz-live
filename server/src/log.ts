/** One line per event, with a time and an area. Errors log the message only: no stack traces with user data. */
const line = (level: string, area: string, message: string, err?: unknown) => {
  const why = err === undefined ? '' : `: ${err instanceof Error ? err.message || err.name : String(err)}`;
  // An address or an error can hold anything a stranger typed. Without line breaks it cannot pose as another entry.
  console.log(`${new Date().toISOString()} ${level} [${area}] ${message}${why}`
    .replace(/[\r\n]/g, ' ').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' '));
};
export const log = {
  info: (area: string, message: string) => line('info', area, message),
  warn: (area: string, message: string, err?: unknown) => line('warn', area, message, err),
  error: (area: string, message: string, err?: unknown) => line('error', area, message, err),
};
