import {
  fetchCourseYears,
  fetchCourseSemesters,
  fetchClassesForCourse,
  findValidSchedules,
  buildTxtExport,
  buildExcelExport,
} from "./helper/courseSearch.js";
import { detectTermByDate } from "./helper/term.js";

const toolsState = {
  loaded: false,
  lastCourseResults: [],
  lastCombinations: [],
};

const el = (id) => document.getElementById(id);

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function loadSemestersForYear(yearId, showBanner) {
  const semSelect = el("cs-semester");
  semSelect.innerHTML = `<option value="">Đang tải...</option>`;
  try {
    const semesters = await fetchCourseSemesters(yearId);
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
  } catch (err) {
    semSelect.innerHTML = `<option value="">Lỗi tải học kỳ</option>`;
    showBanner("error", err.message);
  }
}

export async function loadToolsOptions(showBanner) {
  if (toolsState.loaded) return;
  toolsState.loaded = true;

  const yearSelect = el("cs-year");
  const semSelect = el("cs-semester");

  try {
    const years = await fetchCourseYears();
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
  }

  yearSelect.addEventListener("change", () => {
    if (yearSelect.value) loadSemestersForYear(yearSelect.value, showBanner);
  });
}

function renderScheduleResults(courseResults, combinations, emptyCourses, onUseCombo) {
  const summaryEl = el("cs-summary");
  const resultsEl = el("cs-results");
  resultsEl.innerHTML = "";

  el("btn-export-txt").disabled = courseResults.length === 0;
  el("btn-export-csv").disabled = courseResults.length === 0;

  if (emptyCourses.length > 0) {
    const missingResults = courseResults
      .filter((course) => course.classes.length === 0)
      .map((course) => course.courseCode);
    const excluded = emptyCourses.filter((code) => !missingResults.includes(code));
    const reasons = [];
    if (missingResults.length) reasons.push(`không tìm thấy lớp: ${missingResults.join(", ")}`);
    const conflicts = excluded.filter((code) => !missingResults.includes(code));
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
    const missingRegCodes = combo.filter((cls) => !cls.regCode);
    useBtn.disabled = missingRegCodes.length > 0;
    useBtn.title = missingRegCodes.length
      ? `Thiếu mã đăng ký cho: ${missingRegCodes.map((cls) => cls.className).join(", ")}`
      : "Nạp tất cả mã đăng ký trong tổ hợp";
    useBtn.addEventListener("click", () => onUseCombo(combo, idx));

    header.append(title, useBtn);
    card.appendChild(header);

    for (const cls of combo) {
      const line = document.createElement("div");
      line.className = "combo-line";
      line.textContent = `• ${cls.className} (${cls.regCode || "không có mã ĐK"}) | Còn: ${cls.slotsLeft ?? "không rõ"} | ${
        cls.scheduleText || "Chưa có giờ"
      }`;
      card.appendChild(line);
    }

    resultsEl.appendChild(card);
  });
}

function parseCourseInputList(rawText) {
  return rawText
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"));
}

export function initToolsTab({ showBanner, clearBanner, sendToTab, onUseCombo }) {
  el("btn-cs-import-txt").addEventListener("click", () => {
    el("file-cs-import-txt").click();
  });

  el("file-cs-import-txt").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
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

    const courseList = parseCourseInputList(rawCourses);
    el("btn-cs-search").disabled = true;
    el("cs-summary").textContent = `Đang tra cứu ${courseList.length} môn trên courses.duytan.edu.vn...`;
    el("cs-results").innerHTML = "";

    try {
      const courseResults = await Promise.all(
        courseList.map((code) => fetchClassesForCourse(code, semesterId))
      );
      const { combinations, emptyCourses, filteredCourseResults } = findValidSchedules(courseResults);

      // Exports should show only the selected primary schedule, not every candidate section.
      toolsState.lastCourseResults = filteredCourseResults;
      toolsState.lastCombinations = combinations;
      renderScheduleResults(courseResults, combinations, emptyCourses, onUseCombo);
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

  el("btn-export-txt").addEventListener("click", () => {
    const txt = buildTxtExport(
      toolsState.lastCourseResults,
      toolsState.lastCombinations
    );
    downloadTextFile("lich_hoc_dtu.txt", txt, "text/plain;charset=utf-8");
  });

  el("btn-export-csv").addEventListener("click", () => {
    const workbook = buildExcelExport(toolsState.lastCombinations);
    const url = URL.createObjectURL(workbook);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lich_hoc_dtu.xlsx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

}
