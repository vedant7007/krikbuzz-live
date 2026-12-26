/** One line per event, with a time and an area. Errors log the message only: no stack traces with user data. */
const line = (level: string, area: string, message: string, err?: unknown) => {
  const why = err === undefined ? '' : `: ${err instanceof Error ? err.message || err.name : String(err)}`;
  console.log(`${new Date().toISOString()} ${level} [${area}] ${message}${why}`);
};
export const log = {
  info: (area: string, message: string) => line('info', area, message),
  warn: (area: string, message: string, err?: unknown) => line('warn', area, message, err),
  error: (area: string, message: string, err?: unknown) => line('error', area, message, err),
};
