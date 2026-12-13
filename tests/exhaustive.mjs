import assert from "node:assert/strict";
import { findValidSchedules, creditSummary } from "../helper/courseSearch.js";
let seed = 513;
function rand(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) % n;
}
for (let trial = 0; trial < 500; trial++) {
  const isSummer = trial % 2 === 0;
  const cs = Array.from({ length: 8 }, (_, i) => {
    const pe = i === 2 || i === 7;
    const courseCode = (pe ? "ES " : "CS ") + (201 + i);
    return {
      courseCode,
      credits: pe ? 1 : 1 + rand(4),
      pe,
      classes: Array.from({ length: rand(3) + 1 }, (_, k) => {
        const day = rand(7) + 2;
        return {
          courseCode,
          className: courseCode + " " + k,
          type: "LEC",
          regCode: "test" + i + "x" + k,
          slotsLeft: 9,
          sessions: [{ day, startMin: 420, endMin: 540 }],
        };
      }),
    };
  });
  let score = -1;
  function enumerate(i, total, pe, days, mask) {
    if (i === cs.length) {
      score = Math.max(score, total * 256 + mask);
      return;
    }
    enumerate(i + 1, total, pe, days, mask);
    const c = cs[i],
      next = total + c.credits;
    if ((pe && c.pe) || next > (isSummer ? 11 : pe || c.pe ? 20 : 19)) return;
    for (const cls of c.classes) {
      const bit = 1 << cls.sessions[0].day;
      if (!(bit & days)) enumerate(i + 1, next, pe || c.pe, days | bit, mask | (128 >> i));
    }
  }
  enumerate(0, 0, false, 0, 0);
  const result = findValidSchedules(cs, { isSummer }),
    picked = result.combinations[0] || [];
  assert.equal(result.truncated, false);
  assert.equal(new Set(picked.map((x) => x.sessions[0].day)).size, picked.length);
  const mask = cs.reduce(
    (a, c, i) => (picked.some((x) => x.courseCode === c.courseCode) ? a | (128 >> i) : a),
    0
  );
  assert.equal(creditSummary(picked, { isSummer }).total * 256 + mask, score, "trial " + trial);
}
console.log("500/500 exhaustive comparisons passed");
