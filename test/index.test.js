#!/usr/bin/env node
// Unit tests for the demurrage and detention math in ../index.js.
// Copyright (C) 2026 Freight Benchmarks
// SPDX-License-Identifier: GPL-3.0-only
//
// Plain Node, no dependencies. Run: node test/index.test.js (or npm test).
// Dates are November 2026 unless noted: Mon 2, Thu 5, Fri 6, Sat 7, Sun 8, Mon 9,
// Wed 11, Thu 12. Every rate and fee is a made-up test value.
"use strict";
const assert = require("node:assert/strict");
const M = require("../index.js");

let n = 0;
function test(name, fn) { fn(); n++; console.log("ok - " + name); }
const d = M.dayNum;
const iso = (x) => M.dateOf(x).toISOString().slice(0, 10);

test("dates parse to whole UTC days; impossible dates are rejected", () => {
  assert.equal(d("2026-11-09") - d("2026-11-02"), 7);
  assert.equal(d("2027-01-01") - d("2026-12-31"), 1);
  assert.equal(d("2028-03-01") - d("2028-02-28"), 2);      // leap year
  assert.equal(d("2026-03-09") - d("2026-03-07"), 2);      // across the US DST change
  assert.ok(Number.isNaN(d("2026-02-30")));
  assert.ok(Number.isNaN(d("2026-13-01")));
  assert.ok(Number.isNaN(d("")));
  assert.ok(Number.isNaN(d("11/02/2026")));
  assert.equal(M.weekday(d("2026-11-02")), 1);             // Monday
  assert.equal(M.isWorkday(d("2026-11-07")), false);       // Saturday
});

test("last free day, calendar days, day 1 = the availability date", () => {
  assert.equal(iso(M.lastFreeDay(d("2026-11-02"), 4, false, true)), "2026-11-05");
  assert.equal(iso(M.lastFreeDay(d("2026-12-30"), 4, false, true)), "2027-01-02");
});

test("last free day, calendar days, day 1 = the day after", () => {
  assert.equal(iso(M.lastFreeDay(d("2026-11-02"), 4, false, false)), "2026-11-06");
});

test("last free day, working days: weekends don't use up free time", () => {
  // Fri 6 (1), Mon 9 (2), Tue 10 (3), Wed 11 (4)
  assert.equal(iso(M.lastFreeDay(d("2026-11-06"), 4, true, true)), "2026-11-11");
  // Day after Fri 6 is Sat 7: Mon 9 (1) ... Thu 12 (4)
  assert.equal(iso(M.lastFreeDay(d("2026-11-06"), 4, true, false)), "2026-11-12");
  // Available on a Saturday, one working day: Monday
  assert.equal(iso(M.lastFreeDay(d("2026-11-07"), 1, true, true)), "2026-11-09");
});

test("no free days: charges start on day 1", () => {
  assert.equal(iso(M.lastFreeDay(d("2026-11-02"), 0, false, true)), "2026-11-01");
  assert.equal(iso(M.lastFreeDay(d("2026-11-02"), 0, true, false)), "2026-11-02");
  assert.equal(M.daysPast(M.lastFreeDay(d("2026-11-02"), 0, false, true), d("2026-11-02")), 1);
});

test("days charged are calendar days after the last free day, across a weekend", () => {
  // Last free day Thu 5, out Mon 9: Fri, Sat, Sun, Mon
  assert.equal(M.daysPast(d("2026-11-05"), d("2026-11-09")), 4);
  assert.equal(M.hasWeekend(d("2026-11-05"), d("2026-11-09")), true);
  assert.equal(M.hasWeekend(d("2026-11-08"), d("2026-11-12")), false);   // Mon to Thu
  // Working-day free time, calendar-day charges: available Fri Oct 30, 3 free working
  // days from the day after (Mon 2, Tue 3, Wed 4), out Mon 9: Thu, Fri, Sat, Sun, Mon
  const lfd = M.lastFreeDay(d("2026-10-30"), 3, true, false);
  assert.equal(iso(lfd), "2026-11-04");
  assert.equal(M.daysPast(lfd, d("2026-11-09")), 5);
});

test("zero days: picked up on or before the last free day", () => {
  assert.equal(M.daysPast(d("2026-11-05"), d("2026-11-05")), 0);
  assert.equal(M.daysPast(d("2026-11-05"), d("2026-11-03")), 0);
  const c = M.tierCost(0, [{ from: 1, rate: 105 }, { from: 5, rate: 210 }]);
  assert.equal(c.total, 0);
  assert.deepEqual(c.parts, []);
  assert.deepEqual(M.span(0, 105, 235), { lo: 0, hi: 0 });
});

test("one rate for every day", () => {
  assert.equal(M.tierCost(7, [{ from: 1, rate: 240 }]).total, 1680);
});

test("three tiers: days 1-4, 5-8 and 9 on", () => {
  const tiers = [{ from: 1, rate: 105 }, { from: 5, rate: 210 }, { from: 9, rate: 315 }];
  const c = M.tierCost(10, tiers);
  assert.equal(c.total, 4 * 105 + 4 * 210 + 2 * 315);
  assert.deepEqual(c.parts.map((p) => [p.tier, p.from, p.to, p.days, p.amount]),
    [[1, 1, 4, 4, 420], [2, 5, 8, 4, 840], [3, 9, 10, 2, 630]]);
  assert.equal(M.tierCost(3, tiers).total, 315);            // still in tier 1
  assert.equal(M.tierCost(5, tiers).total, 630);            // first day of tier 2
  assert.equal(M.tierCost(8, tiers).parts.length, 2);
});

test("rates with cents round to the cent", () => {
  assert.equal(M.tierCost(3, [{ from: 1, rate: 172.35 }]).total, 517.05);
});

test("multiple containers multiply every amount", () => {
  assert.deepEqual(M.times(M.exact(840), 3), { lo: 2520, hi: 2520 });
  assert.deepEqual(M.times(M.span(6, 105, 235), 2), { lo: 1260, hi: 2820 });
});

test("an estimate is a range: days times the low and high daily rates", () => {
  assert.deepEqual(M.span(6, 105, 235), { lo: 630, hi: 1410 });
  assert.deepEqual(M.add(M.exact(205), M.span(6, 20, 35), null), { lo: 325, hi: 415 });
});

test("a pre-pull's extra per diem days", () => {
  assert.deepEqual(M.earlyPerDiemDays(3, 6), { lo: 9, hi: 9 });   // free days already used up
  assert.deepEqual(M.earlyPerDiemDays(0, 6), { lo: 0, hi: 6 });   // spare free days unknown
});

test("pre-pull comparison: which side is lower in the example", () => {
  // Wait: 6 days of demurrage at 210 = 1,260. Pre-pull: 205 + 6 storage days at 40 +
  // 6 chassis days at 20-35 = 565-655.
  const wait = M.exact(M.tierCost(6, [{ from: 1, rate: 210 }]).total);
  const pre = M.add(M.exact(205), M.exact(6 * 40), M.span(6, 20, 35));
  assert.deepEqual(pre, { lo: 565, hi: 655 });
  assert.equal(M.compare(wait, pre, false), "pre");
  assert.equal(M.compare(M.exact(320), pre, false), "wait");
  assert.equal(M.compare(M.exact(610), pre, false), "overlap");
  assert.equal(M.compare(M.exact(565), M.exact(565), false), "same");
  // Yard storage not entered: a lower pre-pull total can't be called lower yet,
  // but a pre-pull that is already higher without it stays higher.
  assert.equal(M.compare(wait, M.exact(395), true), "unknown");
  assert.equal(M.compare(M.exact(305), M.exact(395), true), "wait");
  // Multiple containers keep the answer.
  assert.equal(M.compare(M.times(wait, 2), M.times(pre, 2), false), "pre");
});

console.log(`demurrage-calculator: ${n} tests passed`);
