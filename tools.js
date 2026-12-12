import {
  fetchCourseYears,
  fetchCourseSemesters,
  fetchClassesForCourse,
  subjectKey,
  findValidSchedules,
  buildExcelExport,
  registrationPlan,
  buildTxtExport,
  buildScheduleBundle,
  findBackupsForCombo,
} from "./helper/courseSearch.js";
import { detectTermByDate } from "./helper/term.js";

const toolsState = {
  loaded: false,
  loading: false,
  exports: null,
};

const el = (id) => document.getElementById(id);

async function loadSemestersForYear(yearId, showBanner) {
  const semSelect = el("cs-semester");
  toolsState.loaded = false;
  el("cs-year").disabled = true;
  semSelect.innerHTML = `<option value="">Đang tải...</option>`;
  try {
    const semesters = await fetchCourseSemesters(yearId);
    if (!semesters.length) throw new Error("Không có học kỳ.");
    semSelect.innerHTML = "";
    for (const s of semesters) {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.label;
      semSelect.appendChild(opt);
    }
    const { termOrder } = detectTermByDate();
    const termPattern =
      termOrder === 2 ? /học\s*kỳ\s*(ii|2)\b/i : termOrder === 3 ? /hè/i : /học\s*kỳ\s*(i|1)\b/i;
    const matched = semesters.find((s) => termPattern.test(s.label));
    if (matched) semSelect.value = matched.id;
    toolsState.loaded = true;
  } catch (err) {
    semSelect.innerHTML = `<option value="">Lỗi tải học kỳ</option>`;
    showBanner("error", err.message);
  } finally {
    el("cs-year").disabled = false;
  }
}

export async function loadToolsOptions(showBanner) {
  if (toolsState.loaded || toolsState.loading || el("cs-year").disabled) return;
  toolsState.loading = true;

  const yearSelect = el("cs-year");
  const semSelect = el("cs-semester");

  try {
    const years = await fetchCourseYears();
    if (!years.length) throw new Error("Không có năm học.");
    yearSelect.innerHTML = "";
    for (const y of years) {
      const opt = document.createElement("option");
      opt.value = y.id;
      opt.textContent = y.label;
      yearSelect.appendChild(opt);
    }

    if (years.length > 0) {
      await loadSemestersForYear(years[0].id, showBanner);
    }
  } catch (err) {
    yearSelect.innerHTML = `<option value="">Lỗi tải năm học</option>`;
    semSelect.innerHTML = `<option value="">--</option>`;
    showBanner("error", err.message);
  } finally {
    toolsState.loading = false;
  }
}

const DAY_LABELS = {
  2: "Thứ 2",
  3: "Thứ 3",
  4: "Thứ 4",
  5: "Thứ 5",
  6: "Thứ 6",
  7: "Thứ 7",
  8: "CN",
};

function formatMinutes(totalMin) {
  const h = String(Math.floor(totalMin / 60)).padStart(2, "0");
  const m = String(totalMin % 60).padStart(2, "0");
  return `${h}:${m}`;
}

// Dựng bảng thời khóa biểu tọa độ XY: trục dọc (Y) là các khung giờ học, trục ngang (X) là Thứ (T2..CN).
// Các lớp chưa có giờ cố định (chỉ có lịch bổ sung) được tách xuống cuối bảng để không bị mất.
function buildScheduleGrid(combo) {
  const courseColors = new Map();
  const slotMap = new Map();
  const cellMap = new Map();
  const daySet = new Set();
  const unscheduled = [];

  for (const cls of combo) {
    if (!courseColors.has(cls.courseCode)) {
      courseColors.set(cls.courseCode, courseColors.size % 6);
    }
    const sessions = cls.sessions || [];
    if (sessions.length === 0) {
      unscheduled.push(cls);
      continue;
    }
    for (const s of sessions) {
      daySet.add(s.day);
      const slotKey = `${s.startMin}-${s.endMin}`;
      if (!slotMap.has(slotKey)) {
        slotMap.set(slotKey, {
          key: slotKey,
          startMin: s.startMin,
          endMin: s.endMin,
          label: `${formatMinutes(s.startMin)} - ${formatMinutes(s.endMin)}`,
        });
      }
      const cellKey = `${slotKey}|${s.day}`;
      if (!cellMap.has(cellKey)) cellMap.set(cellKey, []);
      cellMap.get(cellKey).push(cls);
    }
  }

  const days = [...daySet].sort((a, b) => a - b);
  const timeSlots = [...slotMap.values()].sort(
    (a, b) => a.startMin - b.startMin || a.endMin - b.endMin
  );

  const wrapper = document.createElement("div");

  if (timeSlots.length > 0 && days.length > 0) {
    const scrollBox = document.createElement("div");
    scrollBox.className = "xy-scroll";

    const table = document.createElement("table");
    table.className = "xy-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.className = "xy-time-col";
    corner.textContent = "Giờ \\ Thứ";
    headRow.appendChild(corner);

    for (const d of days) {
      const th = document.createElement("th");
      th.className = "xy-day-col";
      th.textContent = DAY_LABELS[d] || `Thứ ${d}`;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const slot of timeSlots) {
      const tr = document.createElement("tr");
      const timeCell = document.createElement("td");
      timeCell.className = "xy-time-col";
      timeCell.textContent = slot.label;
      tr.appendChild(timeCell);

      for (const d of days) {
        const td = document.createElement("td");
        td.className = "xy-cell";
        const items = cellMap.get(`${slot.key}|${d}`) || [];
        for (const cls of items) {
          const item = document.createElement("div");
          item.className = `xy-slot-card xy-color-${courseColors.get(cls.courseCode)}`;

          const top = document.createElement("div");
          top.className = "xy-slot-title";
          top.textContent = cls.className;

          const typeBadge = document.createElement("span");
          typeBadge.className = "xy-type-badge";
          typeBadge.textContent = cls.type || "";
          if (cls.type) top.appendChild(typeBadge);

          const regLine = document.createElement("div");
          regLine.className = "xy-slot-reg";
          regLine.textContent = cls.regCode || "không có mã ĐK";

          const metaLine = document.createElement("div");
          metaLine.className = "xy-slot-meta";
          const roomPart = cls.room ? ` · ${cls.room}` : "";
          metaLine.textContent = `Còn ${cls.slotsLeft ?? "?"}${roomPart}`;

          item.append(top, regLine, metaLine);
          td.appendChild(item);
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    scrollBox.appendChild(table);
    wrapper.appendChild(scrollBox);
  }

  if (unscheduled.length > 0) {
    const extra = document.createElement("div");
    extra.className = "xy-unscheduled";
    for (const cls of unscheduled) {
      const line = document.createElement("div");
      line.className = "combo-line";
      line.textContent = `• ${cls.className} (${cls.regCode || "không có mã ĐK"}) | Còn: ${
        cls.slotsLeft ?? "không rõ"
      } | Chưa có giờ`;
      extra.appendChild(line);
    }
    wrapper.appendChild(extra);
  }

  return wrapper;
}

function renderScheduleResults(courseResults, combinations, emptyCourses, onUseCombo) {
  const summaryEl = el("cs-summary");
  const resultsEl = el("cs-results");
  resultsEl.innerHTML = "";

  if (emptyCourses.length > 0) {
    const missingResults = courseResults
      .filter((course) => course.classes.length === 0)
      .map((course) => course.courseCode);
    const conflicts = emptyCourses.filter((code) => !missingResults.includes(code));
    const reasons = [];
    if (missingResults.length) reasons.push(`không tìm thấy lớp: ${missingResults.join(", ")}`);
    if (conflicts.length) {
      reasons.push(
        `không xếp được do hết chỗ, thiếu lịch hoặc xung đột giờ: ${conflicts.join(", ")}`
      );
    }
    summaryEl.textContent = `Đã xếp được ${courseResults.length - emptyCourses.length}/${courseResults.length} môn.${reasons.length ? ` ${reasons.join("; ")}.` : ""}`;
  } else if (combinations.length === 0) {
    summaryEl.textContent = "Các môn đều bị trùng giờ nhau, không tạo được tổ hợp hợp lệ.";
  } else {
    summaryEl.textContent = `Lịch chính: xếp đủ ${courseResults.length} môn, gồm ${combinations[0]?.length || 0} lớp (tính cả LEC/LAB).`;
  }

  combinations.forEach((combo, idx) => {
    const card = document.createElement("div");
    card.className = "combo-card";

    const header = document.createElement("div");
    header.className = "combo-header";

    const title = document.createElement("span");
    title.textContent = "Lịch đề xuất đã lọc";

    const useBtn = document.createElement("button");
    useBtn.type = "button";
    useBtn.className = "btn btn-success";
    useBtn.style.padding = "3px 8px";
    useBtn.style.fontSize = "11px";
    useBtn.textContent = "Nạp vào Đăng ký";
    const { plan, txt, backups } = toolsState.exports;
    useBtn.disabled = !txt;
    useBtn.addEventListener("click", () => onUseCombo(plan, idx));

    header.append(title, useBtn);
    card.appendChild(header);
    const priority = document.createElement("div");
    priority.className = "priority-plan";
    priority.textContent = txt
      ? ["Ưu tiên ít chỗ trước · @ = chỗ còn lúc tra cứu",
        ...plan.map((row, i) => {
          const base = `${i + 1}. ${row.subject} · ${row.code} @${row.slots}`;
          const backup = backups?.get(row.code);
          if (!backup) return base;
          const sameTag = backup.sameTime ? " (cùng giờ)" : "";
          return `${base}\n   ↳ Backup${sameTag}: ${backup.label} · ${backup.code} @${backup.slots}`;
        })].join("\n")
      : "Thiếu mã hoặc có nhiều mã cho một môn. Chỉ có thể xuất Excel.";
    card.appendChild(priority);
    card.appendChild(buildScheduleGrid(combo));

    resultsEl.appendChild(card);
  });
}

function parseCourseInputList(rawText) {
  return rawText
    .split(/\r\n?|\n/)
    .filter(line => !line.trimStart().startsWith("#"))
    .flatMap(line => line.split(/[,;]+/))
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"));
}

function setExports(combinations, term, courseResults = []) {
  const combo = combinations[0] || [];
  const plan = registrationPlan(combo);
  const subjects = new Set(combo.map(cls => cls.courseCode));
  const complete = subjects.size > 0 && subjects.size === plan.length &&
    new Set(plan.map(row => row.subject)).size === subjects.size;
  const backups = findBackupsForCombo(combo, courseResults);
  const txt = complete ? buildTxtExport(plan, term, backups) : "";
  toolsState.exports = { combinations, plan, txt, backups };
  el("export-excel").disabled = !combo.length;
  el("export-both").disabled = el("export-txt").disabled = !txt;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function initToolsTab({ showBanner, clearBanner, onUseCombo }) {
  el("cs-year").addEventListener("change", () => {
    if (el("cs-year").value) loadSemestersForYear(el("cs-year").value, showBanner);
  });
  el("btn-cs-import-txt").addEventListener("click", () => {
    el("file-cs-import-txt").click();
  });

  el("file-cs-import-txt").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (/^\s*#\s*DTU-REG/i.test(text)) {
        showBanner("warn", "Đây là TXT đăng ký. Hãy nạp ở tab Đăng ký.");
        return;
      }
      const courses = parseCourseInputList(text);
      if (courses.length === 0) {
        showBanner("warn", `Không tìm thấy mã môn nào trong "${file.name}".`);
        return;
      }
      el("cs-courses").value = courses.join(", ");
      showBanner("success", `Đã nhập ${courses.length} mã môn từ "${file.name}".`);
    } catch {
      showBanner("error", "Không đọc được file .txt.");
    } finally {
      e.target.value = "";
    }
  });

  el("btn-cs-search").addEventListener("click", async () => {
    clearBanner();
    const semesterId = el("cs-semester").value;
    const rawCourses = el("cs-courses").value.trim();

    if (!semesterId) {
      showBanner("error", "Vui lòng chọn Năm học và Học kỳ cần tra cứu.");
      return;
    }
    if (!rawCourses) {
      showBanner("error", "Vui lòng nhập ít nhất 1 mã môn (VD: POS 351, ENG 337).");
      return;
    }

    const uniqueCourses = new Map();
    for (const code of parseCourseInputList(rawCourses)) {
      const key = subjectKey(code) || code;
      if (!uniqueCourses.has(key)) uniqueCourses.set(key, code);
    }
    const courseList = [...uniqueCourses.values()];
    if (!courseList.length) return showBanner("warn", "Không có mã môn.");
    const term = { year: el("cs-year").value, semester: semesterId };
    setExports([], term);
    el("btn-cs-search").disabled = true;
    el("cs-summary").textContent = `Đang tra cứu ${courseList.length} môn trên courses.duytan.edu.vn...`;
    el("cs-results").innerHTML = "";

    try {
      const results = await Promise.allSettled(
        courseList.map((code) => fetchClassesForCourse(code, semesterId))
      );
      const courseResults = results.filter(r => r.status === "fulfilled").map(r => r.value);
      const failed = courseList.filter((_, i) => results[i].status === "rejected");
      const { combinations, emptyCourses } = findValidSchedules(courseResults);
      setExports(combinations, term, courseResults);
      renderScheduleResults(courseResults, combinations, emptyCourses,
        (plan, idx) => onUseCombo(plan, idx, term, courseResults));
      const summary = el("cs-summary");
      const summaryParts = [];
      if (courseResults.length) summaryParts.push(`${courseResults.length} môn đã tra cứu`);
      if (failed.length) summaryParts.push("Lỗi tra cứu: " + failed.join(", "));
      summary.textContent = `Kỳ ${semesterId}` + (summaryParts.length ? " · " + summaryParts.join(" · ") : "");
    } catch (err) {
      el("cs-summary").textContent = "";
      showBanner("error", err.message);
    } finally {
      el("btn-cs-search").disabled = false;
    }
  });

  el("cs-courses").addEventListener("keydown", (e) => {
    if (e.key === "Enter") el("btn-cs-search").click();
  });

  el("export-excel").addEventListener("click", () => {
    if (!toolsState.exports) return;
    download(buildExcelExport(toolsState.exports.combinations, toolsState.exports.backups), "lich_hoc_dtu.xlsx");
  });
  el("export-txt").addEventListener("click", () => {
    if (!toolsState.exports) return;
    download(new Blob([toolsState.exports.txt], { type: "text/plain;charset=utf-8" }), "dang_ky_dtu.txt");
  });
  el("export-both").addEventListener("click", async () => {
    if (!toolsState.exports) return;
    try {
      const { combinations, txt, backups } = toolsState.exports;
      download(await buildScheduleBundle(combinations, txt, backups), "lich_va_dang_ky_dtu.zip");
    } catch (error) {
      showBanner("error", error.message);
    }
  });

}
