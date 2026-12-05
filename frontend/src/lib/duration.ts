import type { TFunction } from "i18next";

// Formats a duration in seconds using the production report duration units.
export function formatDuration(seconds: number, t: TFunction): string {
  let remaining = Math.max(0, Math.floor(seconds));
  const days = Math.floor(remaining / 86400);
  remaining %= 86400;
  const hours = Math.floor(remaining / 3600);
  remaining %= 3600;
  const minutes = Math.floor(remaining / 60);
  const secondsLeft = remaining % 60;
  const parts: string[] = [];
  if (days) parts.push(t("production.reports.duration.days", { count: days }));
  if (hours) parts.push(t("production.reports.duration.hours", { count: hours }));
  if (minutes) parts.push(t("production.reports.duration.minutes", { count: minutes }));
  if (secondsLeft || parts.length === 0) parts.push(t("production.reports.duration.seconds", { count: secondsLeft }));
  return parts.join(" ");
}
