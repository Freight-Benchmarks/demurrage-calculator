# Demurrage and detention calculator

[![test](https://github.com/Freight-Benchmarks/demurrage-calculator/actions/workflows/test.yml/badge.svg)](https://github.com/Freight-Benchmarks/demurrage-calculator/actions/workflows/test.yml)

This is the math behind the Freight Benchmarks demurrage and detention calculator. From a start date, a number of free days and your daily rates, it works out the last free day, the days charged after it and what those days cost at flat or tiered rates, and it can compare waiting at the terminal with a pre-pull.

**Use the calculator in your browser: <https://freightbenchmarks.com/demurrage-calculator/>**

It is published by [Freight Benchmarks](https://freightbenchmarks.com/). This repository holds the math only: one file of pure functions with no dependencies, no network calls and no rates of its own.

## Install

The package is not on npm. Install it from GitHub:

```sh
npm install github:Freight-Benchmarks/demurrage-calculator
```

```js
const calc = require("@freightbenchmarks/demurrage-calculator");
```

Or copy `index.js` into your project and require it by path. It needs no build step.

In a browser, load the same file with a script tag. It sets one global, `FBCalc`:

```html
<script src="index.js"></script>
<script>
  var lastFree = FBCalc.lastFreeDay(FBCalc.dayNum("2026-11-02"), 4, false, true);
  console.log(FBCalc.dateOf(lastFree).toISOString().slice(0, 10)); // 2026-11-05
</script>
```

The file is plain ES5, so it runs in any browser and any version of Node. The tests need Node 16 or later.

## Examples

Every rate, fee and date below is made up for the example. Take your own from the carrier's tariff, the terminal's schedule or your service contract.

### Demurrage at tiered rates

A container is available on Monday, November 2, 2026, with 4 free calendar days counted from that day. It leaves the terminal on November 12. The example tariff charges 105 a day for days 1 to 4 past free time and 210 a day from day 5.

```js
const calc = require("@freightbenchmarks/demurrage-calculator");
const iso = (n) => calc.dateOf(n).toISOString().slice(0, 10);

const available = calc.dayNum("2026-11-02");
const out = calc.dayNum("2026-11-12");

const lastFree = calc.lastFreeDay(available, 4, false, true);
console.log(iso(lastFree));

const days = calc.daysPast(lastFree, out);
console.log(days);

const cost = calc.tierCost(days, [{ from: 1, rate: 105 }, { from: 5, rate: 210 }]);
console.log(cost);

console.log(calc.times(calc.exact(cost.total), 3)); // three containers
```

Output:

```
2026-11-05
7
{
  total: 1050,
  parts: [
    { tier: 1, from: 1, to: 4, days: 4, rate: 105, amount: 420 },
    { tier: 2, from: 5, to: 7, days: 3, rate: 210, amount: 630 }
  ]
}
{ lo: 3150, hi: 3150 }
```

Detention (per diem) uses the same calls on the second clock: the start date is the day the container left the terminal, and the end date is the day the empty was returned.

### Calendar days, working days and the start day

The same 4 free days, for a container available on Friday, November 6, 2026, under the four ways of counting:

```js
const calc = require("@freightbenchmarks/demurrage-calculator");
const iso = (n) => calc.dateOf(n).toISOString().slice(0, 10);

const start = calc.dayNum("2026-11-06");
console.log(iso(calc.lastFreeDay(start, 4, false, true)));  // calendar days, day 1 = Friday
console.log(iso(calc.lastFreeDay(start, 4, false, false))); // calendar days, day 1 = Saturday
console.log(iso(calc.lastFreeDay(start, 4, true, true)));   // working days, day 1 = Friday
console.log(iso(calc.lastFreeDay(start, 4, true, false)));  // working days, counted from Saturday

const lastFree = calc.lastFreeDay(start, 4, true, false);
const end = calc.dayNum("2026-11-16");
console.log(calc.daysPast(lastFree, end), calc.hasWeekend(lastFree, end));
```

Output:

```
2026-11-09
2026-11-10
2026-11-11
2026-11-12
4 true
```

In the last line the free time was counted in working days and ended on Thursday, November 12. The 4 days charged through Monday, November 16 are Friday, Saturday, Sunday and Monday: charged days are always calendar days.

### Pre-pull or wait

Waiting costs 6 days of demurrage at 210 a day. The pre-pull costs a 205 fee, 6 days of yard storage at 40 a day, and 6 chassis days at somewhere between 20 and 35 a day.

```js
const calc = require("@freightbenchmarks/demurrage-calculator");

const wait = calc.exact(calc.tierCost(6, [{ from: 1, rate: 210 }]).total);
const pre = calc.add(calc.exact(205), calc.exact(6 * 40), calc.span(6, 20, 35));
console.log(wait, pre, calc.compare(wait, pre, false));

// Yard storage not known yet: the pre-pull total is incomplete.
console.log(calc.compare(wait, calc.exact(205), true));

// Per diem days the pre-pull adds by taking the container out 6 days sooner.
console.log(calc.earlyPerDiemDays(0, 6), calc.earlyPerDiemDays(3, 6));
```

Output:

```
{ lo: 1260, hi: 1260 } { lo: 565, hi: 655 } pre
unknown
{ lo: 0, hi: 6 } { lo: 9, hi: 9 }
```

## How the days are counted

**Dates are whole days.** `dayNum` turns a `YYYY-MM-DD` string into a count of days since January 1, 1970, in UTC. There is no time of day and no time zone, so daylight saving changes cannot shift a count. All the other functions take and return these day numbers.

**Day 1 of free time** is the start date itself (`sameDay` true) or the day after it (`sameDay` false). Tariffs differ on this, so it is your choice.

**Free time in calendar days** (`working` false): the last free day is day 1 plus the free days, minus one. Saturdays and Sundays use up free time.

**Free time in working days** (`working` true): the last free day is the Nth Monday-to-Friday day on or after day 1, where N is the number of free days. Saturdays and Sundays are skipped. If day 1 lands on a weekend, the count starts on Monday. Public holidays are not known and count as working days.

**No free days** (zero, or anything that is not above zero): the last free day is the day before day 1, so day 1 is the first day charged.

**Days charged** are every calendar day after the last free day, through the end date, with the end date included. The end date is the day the container leaves the terminal (demurrage) or the day the empty is returned (detention). Weekends are charged even when the free time was counted in working days. An end date on or before the last free day gives zero. `hasWeekend` tells you whether a Saturday or Sunday falls among the charged days, in case your tariff treats those differently.

**Tiered rates.** A tier is `{ from, rate }`, where `from` is the first charged day the rate applies to, counting the first day after the last free day as day 1. Each tier runs until the day before the next tier starts, and the last tier never ends. One rate for every day is a single tier, `[{ from: 1, rate }]`. Each tier's amount is its days times its rate, rounded to the cent, and the total is the sum of the tiers. `tierCost` prices one container; use `times` for several.

**Ranges.** Where a rate is not known exactly, amounts are carried as `{ lo, hi }`. An exact amount has `lo` equal to `hi`. `span`, `add` and `times` build and combine ranges, and `compare` says which of two ranges is lower.

## API

Day numbers are the integers `dayNum` returns. Amounts are plain numbers in whatever currency your rates are in. A range is an object `{ lo, hi }`.

### Dates

| Function | Parameters | Returns |
|---|---|---|
| `dayNum(s)` | `s`: a date string, `"YYYY-MM-DD"`, zero-padded | The day number, or `NaN` if the string is not in that form or is not a real date (`"2026-02-30"`, `"11/02/2026"`, `""`). Years before 0100 also give `NaN`. |
| `dateOf(n)` | `n`: a day number | A `Date` at 00:00 UTC on that day. Read it with the UTC methods or `toISOString()`. |
| `weekday(n)` | `n`: a day number | `0` for Sunday through `6` for Saturday. |
| `isWorkday(n)` | `n`: a day number | `true` for Monday to Friday, `false` for Saturday and Sunday. |

### Free time and days charged

| Function | Parameters | Returns |
|---|---|---|
| `lastFreeDay(start, free, working, sameDay)` | `start`: day number the clock starts from (container available, or container out of the terminal for detention). `free`: number of free days. `working`: `true` to count free time in working days, `false` for calendar days. `sameDay`: `true` if day 1 is `start`, `false` if it is the day after. | The day number of the last free day. |
| `daysPast(lastFree, end)` | `lastFree`: day number of the last free day. `end`: day number the container left the terminal or the empty was returned. | The number of days charged: `end - lastFree`, never below `0`. |
| `hasWeekend(lastFree, end)` | As `daysPast`. | `true` if a Saturday or Sunday is among the charged days. |

### Cost

| Function | Parameters | Returns |
|---|---|---|
| `tierCost(days, tiers)` | `days`: days charged. `tiers`: array of `{ from, rate }`, in ascending order of `from`, the first with `from: 1`. | `{ total, parts }` for one container. `total` is the sum, rounded to the cent. `parts` has one entry per tier that was used: `{ tier, from, to, days, rate, amount }`, where `tier` is the tier's position in the array starting at 1, `from` and `to` are the first and last charged day priced at that tier, `days` is how many, and `amount` is `days * rate` rounded to the cent. Tiers that no day reached are left out, so zero days gives `{ total: 0, parts: [] }`. |
| `round2(x)` | `x`: a number | `x` rounded to two decimals with `Math.round(x * 100) / 100`. |

### Ranges

| Function | Parameters | Returns |
|---|---|---|
| `exact(x)` | `x`: an amount | `{ lo: x, hi: x }`. |
| `span(days, lo, hi)` | `days`: a number of days. `lo`, `hi`: the low and high daily rate. | `{ lo: days * lo, hi: days * hi }`, each rounded to the cent. |
| `add(...ranges)` | Any number of ranges. `null` and `undefined` arguments are skipped. | The sum, `{ lo, hi }`, rounded to the cent. With no arguments, `{ lo: 0, hi: 0 }`. |
| `times(r, k)` | `r`: a range. `k`: a multiplier, such as the number of containers. | `{ lo: r.lo * k, hi: r.hi * k }`, each rounded to the cent. |

### Pre-pull comparison

| Function | Parameters | Returns |
|---|---|---|
| `earlyPerDiemDays(past, early)` | `past`: per diem days already expected past free time. `early`: how many days sooner the pre-pull takes the container out of the terminal. | A range of per diem days, `{ lo, hi }`. If `past` is above zero the free days were already used up, so every early day adds one: `{ lo: past + early, hi: past + early }`. If `past` is zero, the spare free days are unknown, so the pre-pull adds between none and all of the early days: `{ lo: 0, hi: early }`. |
| `compare(wait, pre, preIncomplete)` | `wait`: the range for waiting at the terminal. `pre`: the range for the pre-pull. `preIncomplete`: `true` if the pre-pull total leaves out a cost you do not know yet, such as yard storage. | One of five strings. `"wait"`: waiting is lower (`wait.hi < pre.lo`), whether or not the pre-pull total is complete. `"unknown"`: the pre-pull total is incomplete and not already higher, so the missing cost could change the answer. `"pre"`: the pre-pull is lower (`pre.hi < wait.lo`). `"same"`: both are exact and equal. `"overlap"`: the ranges overlap or touch, so the actual rates decide. |

## What it does not do

- **No public holidays.** Working days are Monday to Friday. If a holiday lands inside working-day free time, add a free day yourself.
- **No carrier tariffs, terminal schedules or contract terms.** Free days, rates, tier boundaries, the calendar-or-working-day rule and the day-1 rule are all inputs. Nothing here tells you what a carrier charges.
- **No stopped clocks.** Terminal closures, holds and other days a tariff or the rules leave out are not modeled. Adjust the dates or the free days.
- **No combined free time.** Demurrage and detention are separate clocks, each its own set of calls.
- **No times of day or time zones.** A date is a whole day.
- **No input checks.** The functions expect valid day numbers, whole numbers of days and well-formed tiers, and they do not throw on anything else. A `NaN` day count gives a total of `0` from `tierCost`; tiers out of order, or a first tier that starts after day 1, give a total that leaves days out; a fractional number of free days rounds up in working days and gives a fractional day number in calendar days. Check your inputs first, starting with `Number.isNaN(dayNum(s))`.
- **No decimal arithmetic.** Amounts are JavaScript numbers rounded to two decimals, which can land a cent off on values that binary floating point cannot hold exactly (`round2(1.005)` is `1`).
- **No form or page.** The form on the live calculator is not part of this repository.

## Tests

```sh
npm test
```

or `node test/index.test.js`. The tests use only Node's built-in `assert` and run on every push and pull request.

## Related

- [Demurrage fee benchmarks](https://freightbenchmarks.com/fees/demurrage/)
- [Per diem and detention fee benchmarks](https://freightbenchmarks.com/fees/per-diem-detention/)
- [Demurrage vs detention: what each one is](https://freightbenchmarks.com/answers/demurrage-vs-detention/)
- [Freight Benchmarks data](https://freightbenchmarks.com/data/): the measured fee benchmarks published at freightbenchmarks.com, under CC BY 4.0. They live only on the site; none of them are in this repository.

## License

Copyright (C) 2026 Freight Benchmarks

GPL-3.0-only. This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, version 3. It comes with no warranty. The full text is in [LICENSE](LICENSE).

## Disclaimer

Results are estimates from the inputs you supply, not legal or customs advice; the invoice, the tariff and your contract decide what is owed.
