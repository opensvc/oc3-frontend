/** The actions offered as big buttons at the head of the sheet, in this order. */
export const QUICK_ACTIONS = [
  "start",
  "stop",
  "restart",
  "freeze",
  "thaw",
  "compliance_check",
  "compliance_fix",
] as const;
/** Whether a frozen state, as the columns hold it, says frozen. */
function isFrozen(value: unknown): boolean {
  return ["frozen", "1", "true", "t", "y", "yes"].includes(String(value ?? "").toLowerCase());
}

/**
 * The agent action the state of a service or an instance makes the most likely:
 * thaw when frozen, start when down, stop when up.
 */
export function suggestedAction(avail: unknown, frozen: unknown): string | undefined {
  if (isFrozen(frozen)) return "thaw";
  const state = String(avail ?? "").toLowerCase();
  if (state === "down") return "start";
  if (state === "up" || state === "warn") return "stop";
  return undefined;
}
