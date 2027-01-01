/** A time of day as it is shown everywhere: 3:07 PM. */
export function clock12(hour: number, minute: number): string {
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}
