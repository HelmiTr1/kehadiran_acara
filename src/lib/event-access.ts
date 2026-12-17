export type EventStatus = "open" | "closed";

type EventListSession = { role: string; userId: number };

export function canCreateEvent(role: string) {
  return role === "admin" || role === "pic";
}

export function canGenerateEventToken(role: string) {
  return role === "admin" || role === "pic" || role === "asisten";
}

export function canGenerateTokenForEvent(
  role: string,
  isOwnerOrAssigned: boolean
) {
  return (
    role === "admin" ||
    (canGenerateEventToken(role) && isOwnerOrAssigned)
  );
}

export function canModifyEvent(role: string, isOwner: boolean) {
  return role === "admin" || (role !== "asisten" && isOwner);
}

export function canViewEventAttendance(
  role: string,
  isMainEvent: boolean,
  isAccessible: boolean
) {
  return role !== "asisten" && !isMainEvent && (isAccessible || role === "admin");
}

export function getVisibleEventsQuery(session: EventListSession) {
  if (session.role === "admin") return { sql: "", args: [] as number[] };
  if (session.role === "asisten") {
    return {
      sql: `WHERE (e.user_id = $1 OR e.user_id IN (
        SELECT pic_user_id FROM pic_assistants WHERE assistant_user_id = $1
      )) AND e.status = 'open' AND (p.status IS NULL OR p.status = 'open')`,
      args: [session.userId],
    };
  }
  return {
    sql: "WHERE (e.user_id = $1 OR e.parent_event_id IS NULL) AND e.status = 'open' AND (p.status IS NULL OR p.status = 'open')",
    args: [session.userId],
  };
}

export function canCreateMainEvent(role: string) {
  return role === "admin";
}

export function canCreateSubEventUnderMain(role: string) {
  return role === "admin" || role === "pic";
}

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
