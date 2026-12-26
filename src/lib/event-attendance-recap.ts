export type RecapEvent = {
  event_id: number;
  event_name: string;
  event_date: string;
};

export type RecapParticipant = {
  id: number;
  employee_id: string | null;
  name: string;
};

export type RecapAttendance = {
  event_id: number;
  date: string | null;
  user_id: number | null;
  employee_id: string | null;
};

export function buildEventAttendanceRecap(
  events: RecapEvent[],
  participants: RecapParticipant[],
  attendance: RecapAttendance[]
) {
  return events.flatMap((event) => {
    const eventAttendance = attendance.filter(
      (record) => record.event_id === event.event_id
    );
    const dates = new Set(
      [event.event_date, ...eventAttendance.map((record) => record.date)]
        .filter((date): date is string => Boolean(date))
        .map((date) => date.slice(0, 10))
    );

    return Array.from(dates)
      .sort()
      .map((date) => {
        const loggedIn = new Set(
          eventAttendance
            .filter((record) => record.date?.slice(0, 10) === date)
            .map((record) =>
              record.user_id !== null
                ? `user:${record.user_id}`
                : record.employee_id
                  ? `employee:${record.employee_id}`
                  : null
            )
            .filter((key): key is string => key !== null)
        );
        const present = participants.filter(
          (participant) =>
            loggedIn.has(`user:${participant.id}`) ||
            Boolean(
              participant.employee_id &&
                loggedIn.has(`employee:${participant.employee_id}`)
            )
        );
        const presentIds = new Set(present.map((participant) => participant.id));
        const absent = participants.filter(
          (participant) => !presentIds.has(participant.id)
        );

        return {
          event_id: event.event_id,
          event_name: event.event_name,
          event_date: event.event_date,
          date,
          total_users: participants.length,
          logged_in_count: present.length,
          not_logged_in_count: absent.length,
          logged_in: present,
          not_logged_in: absent,
        };
      });
  });
}