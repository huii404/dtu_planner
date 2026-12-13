import { performance } from "node:perf_hooks";
import {
  parseScheduleSessions,
  findValidSchedules,
  creditSummary,
  campusProximityPenalty,
} from "../helper/courseSearch.js";

const SLOTS = ["07:00 - 09:00", "09:15 - 11:00", "13:30 - 15:00", "15:15 - 17:00", "17:45 - 21:00"];
const CAMPUSES = [
  "Hòa Khánh Nam - Tòa Nhà C",
  "03 Quang Trung",
  "209 Phan Thanh",
  "254 Nguyễn Văn Linh",
  "78A Phan Văn Trị",
];
const SUFFIXES = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "AA",
  "AB",
  "AC",
  "AD",
  "AE",
  "AF",
  "BA",
  "BB",
  "BC",
  "BD",
  "BE",
];

// Deterministic PRNG (Mulberry32) so benchmark numbers are reproducible.
function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function generateDataset({ courseCount, classesPerCourse, seed, includePE = true }) {
  const rand = mulberry32(seed);
  const courses = [];
  for (let i = 0; i < courseCount; i++) {
    const isPE = includePE && i === courseCount - 1;
    const courseCode = isPE ? "ES 101" : `CS ${201 + i * 10}`;
    const credits = isPE ? 1 : i % 3 === 0 ? 2 : 3;
    const hasLab = !isPE && i % 3 === 1;
    const classes = [];

    for (let j = 0; j < classesPerCourse; j++) {
      const suffix = SUFFIXES[j % SUFFIXES.length];
      const day = 2 + Math.floor(rand() * 5); // T2-T6
      const slot = SLOTS[Math.floor(rand() * SLOTS.length)];
      const campus = CAMPUSES[Math.floor(rand() * CAMPUSES.length)];
      const slotsLeft = 5 + Math.floor(rand() * 60);
      const regCode = `${courseCode.replace(/\s+/g, "")}202602${String(j + 1).padStart(3, "0")}`;

      if (hasLab) {
        const labDay = 2 + ((day - 2 + 2) % 5);
        const labSlot = SLOTS[(SLOTS.indexOf(slot) + 1) % SLOTS.length];
        classes.push({
          courseCode,
          courseName: courseCode,
          className: `${courseCode} ${suffix}`,
          regCode: "",
          type: "LEC",
          slotsLeft,
          weeks: "21--30",
          scheduleText: `T${day}: ${slot}`,
          campus,
          regStatus: "Còn Hạn Đăng Ký",
          deployStatus: "Lớp Học Chưa Bắt Đầu",
          sessions: parseScheduleSessions(`T${day}: ${slot}`, "21--30", { defaultCampus: campus }),
        });
        classes.push({
          courseCode,
          courseName: courseCode,
          className: `${courseCode} ${suffix}1`,
          regCode,
          type: "LAB",
          slotsLeft,
          weeks: "21--30",
          scheduleText: `T${labDay}: ${labSlot}`,
          campus,
          regStatus: "Còn Hạn Đăng Ký",
          deployStatus: "Lớp Học Chưa Bắt Đầu",
          sessions: parseScheduleSessions(`T${labDay}: ${labSlot}`, "21--30", { defaultCampus: campus }),
        });
      } else {
        classes.push({
          courseCode,
          courseName: courseCode,
          className: `${courseCode} ${suffix}`,
          regCode,
          type: "LEC",
          slotsLeft,
          weeks: "21--30",
          scheduleText: `T${day}: ${slot}`,
          campus,
          regStatus: "Còn Hạn Đăng Ký",
          deployStatus: "Lớp Học Chưa Bắt Đầu",
          sessions: parseScheduleSessions(`T${day}: ${slot}`, "21--30", { defaultCampus: campus }),
        });
      }
    }
    courses.push({ courseCode, credits, classes });
  }
  return courses;
}

function runScenario(name, dataset, { isSummer = false, iterations = 30 } = {}) {
  const times = [];
  let lastResult;
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    lastResult = findValidSchedules(dataset, { isSummer });
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const avg = times.reduce((s, v) => s + v, 0) / times.length;
  const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
  const combo = lastResult.combinations[0] || [];
  const summary = creditSummary(combo, { isSummer });
  const uniqueSubjects = new Set(combo.map((c) => c.courseCode)).size;
  const penalty = campusProximityPenalty(combo);

  return {
    name,
    totalInput: dataset.reduce((n, c) => n + c.credits, 0),
    truncated: lastResult.truncated,
    coursesInput: dataset.length,
    scheduledSubjects: uniqueSubjects,
    credits: `${summary.total}/${summary.limit}`,
    campusPenalty: penalty,
    avgMs: Number(avg.toFixed(3)),
    p95Ms: Number(p95.toFixed(3)),
  };
}

const forty = generateDataset({ courseCount: 15, classesPerCourse: 15, seed: 2026 });
forty[0].credits = 4;
const scenarios = [
  runScenario("TXT 40 TC", forty),
  runScenario(
    "Kỳ chính (8 môn × 15 lớp)",
    generateDataset({ courseCount: 8, classesPerCourse: 15, seed: 42 })
  ),
  runScenario(
    "Kỳ chính nặng (12 môn × 25 lớp)",
    generateDataset({ courseCount: 12, classesPerCourse: 25, seed: 99 })
  ),
  runScenario(
    "TXT dư 38 TC (15 môn × 15 lớp)",
    generateDataset({ courseCount: 15, classesPerCourse: 15, seed: 2026 })
  ),
  runScenario(
    "Kỳ hè (6 môn × 12 lớp, max 11 TC)",
    generateDataset({ courseCount: 6, classesPerCourse: 12, seed: 7, includePE: false }),
    { isSummer: true }
  ),
];

console.table(scenarios);
