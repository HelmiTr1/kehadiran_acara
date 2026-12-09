export type EventStatus = "open" | "closed";

/**
 * A sub event is usable only while it and its parent event are open.
 * Keeping this rule pure makes the security boundary easy to test and reuse.
 */
export function isEventAccessible(
  eventStatus: EventStatus | string | null | undefined,
  parentStatus: EventStatus | string | null | undefined
) {
  return eventStatus !== "closed" && parentStatus !== "closed";
}

export function canCloseEvent(role: string, isMainEvent: boolean) {
  return role === "admin" && isMainEvent;
}
