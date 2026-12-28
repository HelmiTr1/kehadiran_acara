import assert from "node:assert/strict";
import test from "node:test";
import {
  buildEventAttendanceRecap,
  flattenEventHoursByUser,
} from "./event-attendance-recap.ts";

test("builds per-event and per-date attendance including users who did not log in", () => {
  const recap = buildEventAttendanceRecap(
    [
      { event_id: 12, event_name: "Seminar", event_date: "2026-12-26" },
      { event_id: 13, event_name: "Workshop", event_date: "2026-12-27" },
    ],
    [
      { id: 1, employee_id: "EMP-1", name: "Ayu" },
      { id: 2, employee_id: "EMP-2", name: "Bima" },
    ],
    [
      { event_id: 12, date: "2026-12-26", user_id: 1, employee_id: "EMP-1" },
      { event_id: 12, date: "2026-12-27", user_id: null, employee_id: "EMP-2" },
    ]
  );

  assert.deepEqual(
    recap.map(({ event_id, date, logged_in_count, not_logged_in_count, not_logged_in }) => ({
      event_id,
      date,
      logged_in_count,
      not_logged_in_count,
      not_logged_in: not_logged_in.map((user) => user.name),
    })),
    [
      {
        event_id: 12,
        date: "2026-12-26",
        logged_in_count: 1,
        not_logged_in_count: 1,
        not_logged_in: ["Bima"],
      },
      {
        event_id: 12,
        date: "2026-12-27",
        logged_in_count: 1,
        not_logged_in_count: 1,
        not_logged_in: ["Ayu"],
      },
      {
        event_id: 13,
        date: "2026-12-27",
        logged_in_count: 0,
        not_logged_in_count: 2,
        not_logged_in: ["Ayu", "Bima"],
      },
    ]
  );
});

test("flattens per-user event hours for display and export", () => {
  const rows = flattenEventHoursByUser([
    {
      employee_id: "EMP-1",
      employee_name: "Ayu",
      division: "Operasional",
      events: [
        {
          event_id: 12,
          event_name: "Seminar",
          event_date: "2026-12-26",
          clock_ins: 2,
          clock_outs: 1,
          seconds: 14_400,
          work_seconds: 10_800,
          overtime_seconds: 3_600,
        },
      ],
    },
  ]);

  assert.deepEqual(rows, [
    {
      employee_id: "EMP-1",
      employee_name: "Ayu",
      division: "Operasional",
      event_id: 12,
      event_name: "Seminar",
      event_date: "2026-12-26",
      clock_ins: 2,
      clock_outs: 1,
      seconds: 14_400,
      work_seconds: 10_800,
      overtime_seconds: 3_600,
    },
  ]);
});