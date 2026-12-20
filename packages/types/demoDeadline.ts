/** Return the first 09:00 IST strictly after the supplied Unix time in milliseconds. */
export function nextDemoDeadline(now: number): string {
  const local = new Date(now + 330 * 60000);
  const today = local.setUTCHours(9, 0, 0, 0);
  if (today <= now + 330 * 60000) local.setUTCDate(local.getUTCDate() + 1);
  return `${local.toISOString().slice(0, 19)}+05:30`;
}
