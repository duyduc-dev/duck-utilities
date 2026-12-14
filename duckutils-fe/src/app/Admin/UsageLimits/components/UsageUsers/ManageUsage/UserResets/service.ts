const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** A date as a `datetime-local` field takes it: local, to the minute. */
export const localInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export const inAWeek = () => localInput(new Date(Date.now() + WEEK_MS));
