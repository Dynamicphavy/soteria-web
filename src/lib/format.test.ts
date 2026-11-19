import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDate,
  formatDateTime,
  formatPhone,
  relativeDay,
  telHref,
} from "./format";

/* ------------------------------------------------------------------ */
/* Dates, in clinic time                                               */
/* ------------------------------------------------------------------ */

test("dates are formatted in Lagos time, not the server's", () => {
  // 23:30 UTC on the 18th is 00:30 on the 19th in Osogbo. A UTC host would
  // show the wrong day.
  assert.equal(formatDate(new Date("2026-11-18T23:30:00Z")), "19 Nov 2026");
});

test("formatDateTime uses a 24-hour clock in Lagos time", () => {
  const formatted = formatDateTime(new Date("2026-11-19T13:05:00Z"));
  assert.match(formatted, /19 Nov 2026/);
  // 13:05 UTC is 14:05 in Lagos (UTC+1, no daylight saving).
  assert.match(formatted, /14:05/);
});

/* ------------------------------------------------------------------ */
/* Relative days                                                       */
/* ------------------------------------------------------------------ */

const NOW = new Date("2026-11-19T09:00:00Z"); // 10:00 in Lagos

test("relativeDay names the recent past the way a person would", () => {
  assert.equal(relativeDay(new Date("2026-11-19T06:00:00Z"), NOW), "Today");
  assert.equal(relativeDay(new Date("2026-11-18T08:00:00Z"), NOW), "Yesterday");
  assert.equal(relativeDay(new Date("2026-11-17T08:00:00Z"), NOW), "2 days ago");
  assert.equal(relativeDay(new Date("2026-11-14T08:00:00Z"), NOW), "5 days ago");
});

test("relativeDay counts calendar days, not elapsed hours", () => {
  // 22:00 Lagos last night is eight hours before 10:00 this morning, but a
  // person calls it yesterday — and so should the screen.
  assert.equal(relativeDay(new Date("2026-11-18T21:00:00Z"), NOW), "Yesterday");
});

test("relativeDay falls back to a plain date beyond a week", () => {
  assert.equal(relativeDay(new Date("2026-11-11T08:00:00Z"), NOW), "11 Nov 2026");
  assert.equal(relativeDay(new Date("2026-01-02T08:00:00Z"), NOW), "2 Jan 2026");
});

test("relativeDay handles a date in the future without lying about it", () => {
  // Clock skew, or a preferred appointment date rendered by mistake.
  assert.equal(relativeDay(new Date("2026-11-20T08:00:00Z"), NOW), "Tomorrow");
  assert.equal(relativeDay(new Date("2026-12-25T08:00:00Z"), NOW), "25 Dec 2026");
});

test("relativeDay is correct across a month boundary", () => {
  const firstOfDecember = new Date("2026-12-01T09:00:00Z");
  assert.equal(
    relativeDay(new Date("2026-11-30T09:00:00Z"), firstOfDecember),
    "Yesterday",
  );
});

/* ------------------------------------------------------------------ */
/* Phone numbers                                                       */
/* ------------------------------------------------------------------ */

test("phone numbers display the way they are written locally", () => {
  assert.equal(formatPhone("+2348033941875"), "0803 394 1875");
  assert.equal(formatPhone("+2347087013129"), "0708 701 3129");
});

test("formatPhone passes through anything it does not recognise", () => {
  // Better to show an odd-looking number than to mangle or hide it.
  assert.equal(formatPhone("+447891234567"), "+447891234567");
  assert.equal(formatPhone(null), null);
});

test("telHref always dials the canonical number", () => {
  assert.equal(telHref("+2348033941875"), "tel:+2348033941875");
  assert.equal(telHref(null), null);
});
