/*
 * Demurrage and detention calculator math
 * https://freightbenchmarks.com/demurrage-calculator/
 *
 * Copyright (C) 2026 Freight Benchmarks
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

// Pure functions on whole days and dollars: no DOM, no network, no dependencies, and
// no rates or free days of its own. Every date, free-day count and daily rate is an
// input. Loaded with a <script> tag it sets window.FBCalc; under Node (or any
// CommonJS loader) it is module.exports. Inputs are not validated: see README.md.
(function (api) {
  if (typeof module === "object" && module.exports) module.exports = api;
  else window.FBCalc = api;
})((function () {
  "use strict";
  var DAY = 86400000;

  // "2026-11-02" -> whole days since 1970-01-01 (UTC, so no time zone or daylight
  // saving shifts); NaN for anything that isn't a real calendar date.
  function dayNum(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return NaN;
    var y = +m[1], mo = +m[2] - 1, d = +m[3], t = Date.UTC(y, mo, d), back = new Date(t);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo || back.getUTCDate() !== d) return NaN;
    return t / DAY;
  }
  function dateOf(n) { return new Date(n * DAY); }
  function weekday(n) { return dateOf(n).getUTCDay(); }            // 0 Sunday ... 6 Saturday
  function isWorkday(n) { var w = weekday(n); return w !== 0 && w !== 6; }

  // The last free day. Day 1 of free time is the start date itself (sameDay) or the
  // day after it. Calendar days: day 1 + free - 1. Working days: the free-th Monday-to-
  // Friday day on or after day 1 (public holidays aren't known). No free days: the day
  // before day 1, so the first charged day is day 1.
  function lastFreeDay(start, free, working, sameDay) {
    var first = sameDay ? start : start + 1;
    if (!(free > 0)) return first - 1;
    if (!working) return first + free - 1;
    var n = first - 1, left = free;
    while (left > 0) { n++; if (isWorkday(n)) left--; }
    return n;
  }

  // Days charged: every calendar day after the last free day, through the end date
  // (the day the container leaves the terminal, or the day the empty is returned).
  function daysPast(lastFree, end) { return Math.max(0, end - lastFree); }

  // True when a Saturday or Sunday falls in the charged days (lastFree, end].
  function hasWeekend(lastFree, end) {
    for (var n = lastFree + 1; n <= end; n++) if (!isWorkday(n)) return true;
    return false;
  }

  function round2(x) { return Math.round(x * 100) / 100; }

  // Tiered daily rates. tiers: [{from: 1, rate}, {from: 5, rate}, ...] in order, where
  // "from" counts days past the last free day; each tier runs until the next one
  // starts, and the last one has no end. Returns the total for one container and the
  // days, rate and amount of each tier used.
  function tierCost(days, tiers) {
    var parts = [], total = 0;
    for (var i = 0; i < tiers.length; i++) {
      var from = tiers[i].from, to = i + 1 < tiers.length ? tiers[i + 1].from - 1 : Infinity;
      var last = Math.min(days, to), n = Math.max(0, last - from + 1);
      if (n > 0) {
        var amount = round2(n * tiers[i].rate);
        parts.push({ tier: i + 1, from: from, to: last, days: n, rate: tiers[i].rate, amount: amount });
        total += amount;
      }
    }
    return { total: round2(total), parts: parts };
  }

  // Ranges: {lo, hi}. An exact amount has lo === hi.
  function exact(x) { return { lo: x, hi: x }; }
  function span(days, lo, hi) { return { lo: round2(days * lo), hi: round2(days * hi) }; }
  function add() {
    var out = { lo: 0, hi: 0 };
    for (var i = 0; i < arguments.length; i++) {
      if (arguments[i]) { out.lo = round2(out.lo + arguments[i].lo); out.hi = round2(out.hi + arguments[i].hi); }
    }
    return out;
  }
  function times(r, k) { return { lo: round2(r.lo * k), hi: round2(r.hi * k) }; }

  // Per diem days when a pre-pull takes the container out of the terminal `early`
  // days sooner. Known per diem days past free time (`past`) above zero mean the free
  // days were used up, so every early day adds one; at zero, the spare free days are
  // unknown, so the pre-pull adds between none and all of the early days.
  function earlyPerDiemDays(past, early) {
    return past > 0 ? { lo: past + early, hi: past + early } : { lo: 0, hi: early };
  }

  // Which side is lower: "wait", "pre", "same", "overlap" (the ranges overlap, so the
  // actual rates decide) or "unknown" (the pre-pull total leaves out yard storage and
  // is lower so far, so storage could still change the answer).
  function compare(wait, pre, preIncomplete) {
    if (wait.hi < pre.lo) return "wait";
    if (preIncomplete) return "unknown";
    if (pre.hi < wait.lo) return "pre";
    if (wait.lo === wait.hi && pre.lo === pre.hi && wait.lo === pre.lo) return "same";
    return "overlap";
  }

  return {
    dayNum: dayNum, dateOf: dateOf, weekday: weekday, isWorkday: isWorkday,
    lastFreeDay: lastFreeDay, daysPast: daysPast, hasWeekend: hasWeekend,
    tierCost: tierCost, exact: exact, span: span, add: add, times: times,
    earlyPerDiemDays: earlyPerDiemDays, compare: compare, round2: round2
  };
})());
