const COURSES_BASE = "https://courses.duytan.edu.vn/Modules/academicprogram";

function parseHtml(html) {
  return new DOMParser().parseFromString(html, "text/html");
}

function cleanText(str) {
  return (str || "").replace(/\s+/g, " ").trim();
}

function normalizeCourseCode(value) {
  return cleanText(value).toUpperCase().replace(/[‐‑‒–—]/g, "-");
}

/**
 * Splits "ENG 135" or "ENG135" or "CS-201" into { discipline, keyword1 }.
 */
export function splitCourseCode(raw) {
  const normalized = normalizeCourseCode(raw);
  const match = normalized.match(/^([A-Z]+-?)\s*(\d+[A-Z0-9]*)$/);
  if (match) {
    return { discipline: match[1], keyword1: match[2], display: `${match[1]} ${match[2]}` };
  }
  const parts = normalized.split(/\s+/);
  return {
    discipline: parts[0] || "",
    keyword1: parts.slice(1).join("$"),
    display: normalized,
  };
}

// Match a requested code to result links by both code and, when present, title.
// Search pages may return several hits (for example 434, 4341, or unrelated titles).
function findCourseId(searchDoc, discipline, keyword) {
  const candidates = Array.from(searchDoc.querySelectorAll("a[href*='courseid=']"));
  const normalizedKeyword = normalizeCourseCode(keyword).replace(/\s+/g, "");
  const targetCode = `${discipline}${normalizedKeyword}`;
  const matchingLink = candidates.find((link) => {
    const row = link.closest("tr");
    const codeCell = row?.querySelector("td");
    const codeText = normalizeCourseCode(codeCell?.textContent || "").replace(/[^A-Z0-9]/g, "");
    const linkText = normalizeCourseCode(link.textContent).replace(/[^A-Z0-9]/g, "");
    // The result table's first cell holds the course code; its next cell may contain Vietnamese text.
    return codeText === targetCode || linkText === targetCode;
  });

  const href = matchingLink?.getAttribute("href") || "";
  return new URL(href, COURSES_BASE).searchParams.get("courseid");
}

function parseSlotCount(value) {
  // Accept values such as "12", "12 chỗ", and "1.234" while rejecting unknown text.
  const match = cleanText(value).replace(/\.(?=\d{3}(?:\D|$))/g, "").match(/-?\d+/);
  return match ? Number.parseInt(match[0], 10) : null;
}

function findClassRows(doc) {
  // Keep the known selector first, then fall back to row class names if the table wrapper changes.
  return Array.from(doc.querySelectorAll("table.tb-calendar tbody tr.lop, tr.lop"));
}

function extractRegistrationCode(row, cells, courseCode) {
  // DTU renders the registration code as link text in some rows; a link's classid
  // is only an internal detail-page ID and must never be used as the registration code.
  const compactCourseCode = normalizeCourseCode(courseCode).replace(/[^A-Z0-9]/g, "");
  const codePattern = new RegExp(`(?:^|[^A-Z0-9])(${compactCourseCode}[A-Z0-9]{6,})(?=$|[^A-Z0-9])`, "i");
  const candidates = [
    ...Array.from(cells, (cell) => cell.textContent || ""),
    ...Array.from(row.querySelectorAll("a"), (link) => link.textContent || ""),
    ...Array.from(row.querySelectorAll("a"), (link) => link.getAttribute("onclick") || ""),
    row.textContent || "",
  ];

  for (const candidate of candidates) {
    const match = cleanText(candidate).match(codePattern);
    if (match) return match[1];
  }
  return "";
}

/**
 * Parses schedule text such as "T2: 07:00 - 09:00\nT6: 09:00 - 11:00"
 * into [{ day, startMin, endMin, raw }].
 * Note: 07:00-09:00 and 09:00-11:00 do NOT overlap (strict < comparison).
 */
export function parseScheduleSessions(scheduleText) {
  // Only the recurring weekly schedule belongs in a conflict check.
  // Extra-class dates and cancelled weeks are annotations, not weekly meetings.
  const normalized = (scheduleText || "")
    .split(/Xem\s+Lịch\s+Học\s+Bổ\s+Sung|Tuần\s+hủy/i)[0]
    .replace(/\s+/g, " ")
    .trim();
  const sessions = [];
  // Matches either a day marker (T2:, CN:) or a time range (17:45 -21:00)
  const tokenRegex = /(T[2-7]|CN)\s*:|(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/gi;

  let currentDayStr = "";
  let currentDay = 0;
  let m;
  while ((m = tokenRegex.exec(normalized)) !== null) {
    if (m[1]) {
      currentDayStr = m[1].toUpperCase();
      currentDay = currentDayStr === "CN" ? 8 : Number(currentDayStr.slice(1));
    } else if (currentDay > 0) {
      const startMin = Number(m[2]) * 60 + Number(m[3]);
      const endMin = Number(m[4]) * 60 + Number(m[5]);
      if (endMin > startMin) {
        sessions.push({
          day: currentDay,
          startMin,
          endMin,
          raw: `${currentDayStr}: ${m[2].padStart(2, "0")}:${m[3]}-${m[4].padStart(2, "0")}:${m[5]}`,
        });
      }
    }
  }
  // Some DTU rows repeat the same weekly slot; de-duplicate it before conflict checks.
  return sessions.filter((session, index, all) =>
    all.findIndex((item) =>
      item.day === session.day &&
      item.startMin === session.startMin &&
      item.endMin === session.endMin
    ) === index
  );
}

export function hasScheduleConflict(sessionsA, sessionsB) {
  for (const a of sessionsA) {
    for (const b of sessionsB) {
      if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
        return true;
      }
    }
  }
  return false;
}

function isOpenClass(cls) {
  // Unknown, zero, and negative counts are not confirmed available seats.
  return Number.isFinite(cls.slotsLeft) && cls.slotsLeft > 0;
}

function sectionKey(className) {
  return (cleanText(className).split(/\s+/).at(-1) || "").replace(/\d+$/, "").toUpperCase();
}

function uniqueClasses(classes) {
  const seen = new Set();
  return classes.filter((cls) => {
    const key = cls.regCode || `${cls.className}|${cls.type}|${cls.scheduleText}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// A course is one section, or a compatible lecture/lab pair when both are offered.
function buildCourseOptions(courseResult) {
  const classes = uniqueClasses(courseResult.classes).filter(isOpenClass);
  const lectures = classes.filter((cls) => /^LEC$/i.test(cls.type));
  const labs = classes.filter((cls) => /^(LAB|PRACTICE|THỰC HÀNH)$/i.test(cls.type));
  if (lectures.length && labs.length) {
    return lectures.flatMap((lecture) =>
      labs.filter((lab) => sectionKey(lab.className) === sectionKey(lecture.className))
        .map((lab) => [lecture, lab])
    );
  }
  return classes.map((cls) => [cls]);
}

function compareOptions(a, b) {
  const earliest = (option) => option.flatMap((cls) => cls.sessions || []).reduce(
    (best, s) => s.day < best[0] || (s.day === best[0] && s.startMin < best[1]) ? [s.day, s.startMin] : best,
    [8, 24 * 60]
  );
  const ra = earliest(a), rb = earliest(b);
  return ra[0] - rb[0] || ra[1] - rb[1];
}

export async function fetchCourseYears() {
  const res = await fetch(
    `${COURSES_BASE}/ajax/LoadNamHoc.aspx?namhocname=cboNamHoc1`
  );
  if (!res.ok) throw new Error(`Không tải được danh sách năm học (HTTP ${res.status})`);
  const doc = parseHtml(await res.text());
  return Array.from(doc.querySelectorAll("select option"))
    .map((opt) => ({ id: opt.value, label: cleanText(opt.textContent) }))
    .filter((o) => o.id && o.id !== "0");
}

export async function fetchCourseSemesters(yearId) {
  const res = await fetch(
    `${COURSES_BASE}/ajax/LoadHocKy.aspx?namhoc=${encodeURIComponent(yearId)}`
  );
  if (!res.ok) throw new Error(`Không tải được danh sách học kỳ (HTTP ${res.status})`);
  const doc = parseHtml(await res.text());
  return Array.from(doc.querySelectorAll("select option"))
    .map((opt) => ({ id: opt.value, label: cleanText(opt.textContent) }))
    .filter((o) => o.id && o.id !== "0");
}

export async function fetchClassesForCourse(rawCourseCode, semesterId) {
  const { discipline, keyword1, display } = splitCourseCode(rawCourseCode);
  if (!discipline) {
    throw new Error(`Mã môn không hợp lệ: "${rawCourseCode}"`);
  }

  const searchUrl = `${COURSES_BASE}/CourseResultSearch.aspx?discipline=${encodeURIComponent(
    discipline
  )}&keyword1=${encodeURIComponent(keyword1)}&hocky=${encodeURIComponent(
    semesterId
  )}&t=${Date.now()}`;

  const searchRes = await fetch(searchUrl);
  if (!searchRes.ok) {
    throw new Error(`Tìm kiếm môn ${display} lỗi (HTTP ${searchRes.status})`);
  }
  const searchDoc = parseHtml(await searchRes.text());
  const courseId = findCourseId(searchDoc, discipline, keyword1);
  if (!courseId) {
    return { courseCode: display, classes: [] };
  }
  const classUrl = `${COURSES_BASE}/CourseClassResult.aspx?courseid=${courseId}&semesterid=${encodeURIComponent(
    semesterId
  )}&timespan=${encodeURIComponent(semesterId)}`;

  const classRes = await fetch(classUrl);
  if (!classRes.ok) {
    throw new Error(`Lấy danh sách lớp ${display} lỗi (HTTP ${classRes.status})`);
  }

  const classDoc = parseHtml(await classRes.text());
  const rows = findClassRows(classDoc);

  const classes = [];
  for (const row of rows) {
    const cells = row.querySelectorAll("td");
    // Require the schedule and registration columns; extra trailing columns are optional.
    if (cells.length < 7) continue;

    const className = cleanText(cells[0].textContent);
    // Read the registration code from visible/link text, not from classid in its URL.
    const regCode = extractRegistrationCode(row, cells, display);
    const type = cleanText(cells[2].textContent);
    const slotsRaw = cleanText(cells[3].textContent);
    const slotsLeft = parseSlotCount(slotsRaw);
    const regDeadline = cleanText(cells[4].textContent);
    const weeks = cleanText(cells[5].textContent);
    const scheduleText = cleanText(cells[6].textContent);
    const room = cleanText(cells[7]?.textContent);
    const campus = cleanText(cells[8]?.textContent);
    const lecturer = cleanText(cells[9]?.textContent);
    const regStatus = cleanText(cells[10]?.textContent);

    classes.push({
      courseCode: display,
      className,
      regCode,
      type,
      // null means the site returned an unrecognized value; do not misreport it as full.
      slotsLeft,
      regDeadline,
      weeks,
      scheduleText,
      sessions: parseScheduleSessions(scheduleText),
      room,
      campus,
      lecturer,
      regStatus,
    });
  }

  return { courseCode: display, classes };
}

/** Build one primary schedule, prioritizing course order and the earliest available slot. */
export function findValidSchedules(courseResults) {
  const pools = courseResults.map((course) => ({
    courseCode: course.courseCode,
    options: buildCourseOptions(course).sort(compareOptions),
  }));
  let best = [];
  let bestRanks = [];
  const chosen = [];
  const occupied = [];
  let foundCompleteSchedule = false;

  function isBetter(ranks) {
    if (chosen.length !== best.length) return chosen.length > best.length;
    for (let i = 0; i < ranks.length; i++) {
      if (ranks[i] !== bestRanks[i]) return ranks[i] < bestRanks[i];
    }
    return false;
  }

  function search(courseIndex, ranks) {
    // DFS visits earlier courses/sections first, so the first complete path is the preferred one.
    if (foundCompleteSchedule) return;
    if (chosen.length + pools.length - courseIndex < best.length) return;
    if (courseIndex === pools.length) {
      if (isBetter(ranks)) {
        best = [...chosen];
        bestRanks = [...ranks];
        foundCompleteSchedule = best.length === pools.length;
      }
      return;
    }

    const options = pools[courseIndex].options;
    for (let rank = 0; rank < options.length; rank++) {
      const option = options[rank];
      const sessions = option.flatMap((cls) => cls.sessions || []);
      if (hasScheduleConflict(occupied, sessions)) continue;
      const previousLength = occupied.length;
      chosen.push(...option);
      occupied.push(...sessions);
      search(courseIndex + 1, [...ranks, rank]);
      occupied.length = previousLength;
      chosen.length -= option.length;
    }

    // A missing/unavailable subject must not prevent scheduling the remaining subjects.
    search(courseIndex + 1, [...ranks, Number.MAX_SAFE_INTEGER]);
  }

  search(0, []);
  const chosenKeys = new Set(best.map((cls) => cls.regCode || `${cls.courseCode}|${cls.className}`));
  const selectedCourses = new Set(best.map((cls) => cls.courseCode));
  const emptyCourses = pools.filter((pool) => !selectedCourses.has(pool.courseCode)).map((pool) => pool.courseCode);
  const filteredCourseResults = courseResults.map((course) => ({
    ...course,
    classes: uniqueClasses(course.classes).filter((cls) =>
      chosenKeys.has(cls.regCode || `${cls.courseCode}|${cls.className}`)
    ),
  }));

  return { combinations: best.length ? [best] : [], emptyCourses, filteredCourseResults };
}

export function buildTxtExport(courseResults, combinations) {
  const lines = ["LỊCH HỌC ĐÃ LỌC", "Nguồn: courses.duytan.edu.vn", ""];
  if (combinations.length === 0) {
    lines.push("Không tìm thấy lớp còn chỗ với dữ liệu lịch đủ để xếp.");
  } else {
    const dayNames = { 2: "Thứ 2", 3: "Thứ 3", 4: "Thứ 4", 5: "Thứ 5", 6: "Thứ 6", 7: "Thứ 7", 8: "Chủ nhật" };
    const rows = combinations[0].flatMap((c) => {
      const sessions = (c.sessions?.length ? [...c.sessions] : parseScheduleSessions(c.scheduleText))
        .sort((a, b) => a.day - b.day || a.startMin - b.startMin);
      const common = [c.courseCode, c.className, c.regCode || "(thiếu mã ĐK)", c.type, String(c.slotsLeft ?? "không rõ")];
      if (!sessions.length) return [[...common, "Chưa có lịch", "", c.room || "", c.campus || ""]];
      return sessions.map((s, index) => [
        ...(index === 0 ? common : ["", "", "", "", ""]),
        dayNames[s.day] || `Thứ ${s.day}`,
        `${String(Math.floor(s.startMin / 60)).padStart(2, "0")}:${String(s.startMin % 60).padStart(2, "0")} - ${String(Math.floor(s.endMin / 60)).padStart(2, "0")}:${String(s.endMin % 60).padStart(2, "0")}`,
        c.room || "", c.campus || "",
      ]);
    }).sort((a, b) => {
      const order = { "Thứ 2": 2, "Thứ 3": 3, "Thứ 4": 4, "Thứ 5": 5, "Thứ 6": 6, "Thứ 7": 7, "Chủ nhật": 8 };
      return (order[a[5]] ?? 9) - (order[b[5]] ?? 9) || a[6].localeCompare(b[6]);
    });
    const headers = ["Mã môn", "Lớp", "Mã ĐK", "Loại", "Còn chỗ", "Thứ", "Thời gian", "Phòng", "Địa điểm"];
    const widths = headers.map((header, i) => Math.max(header.length, ...rows.map((row) => String(row[i] || "").length)));
    const formatRow = (row) => row.map((value, i) => String(value || "").padEnd(widths[i])).join("  ").trimEnd();
    lines.push(formatRow(headers), widths.map((width) => "─".repeat(width)).join("  "));
    rows.forEach((row) => lines.push(formatRow(row)));
  }
  return lines.join("\n");
}

export function buildCsvExport(courseResults, combinations) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [
    [
      "Loại",
      "Tổ hợp #",
      "Mã môn",
      "Tên lớp",
      "Mã đăng ký",
      "Loại hình",
      "Số chỗ còn",
      "Giờ học",
      "Tuần học",
      "Phòng",
      "Địa điểm",
      "Giảng viên",
    ]
      .map(esc)
      .join(","),
  ];

  const dayNames = { 2: "Thứ 2", 3: "Thứ 3", 4: "Thứ 4", 5: "Thứ 5", 6: "Thứ 6", 7: "Thứ 7", 8: "Chủ nhật" };
  combinations.forEach((combo) => {
    const expanded = combo.flatMap((c) => {
      const sessions = (c.sessions?.length ? [...c.sessions] : parseScheduleSessions(c.scheduleText))
        .sort((a, b) => a.day - b.day || a.startMin - b.startMin);
      const common = ["Lịch chính đã lọc", "", c.courseCode, c.className, c.regCode || "", c.type, c.slotsLeft, "", c.weeks, c.room, c.campus, c.lecturer];
      if (!sessions.length) return [[...common.slice(0, 7), "Chưa có lịch", ...common.slice(8)]];
      return sessions.map((session) => [
        ...common.slice(0, 7),
        `${dayNames[session.day] || `Thứ ${session.day}`}: ${String(Math.floor(session.startMin / 60)).padStart(2, "0")}:${String(session.startMin % 60).padStart(2, "0")} - ${String(Math.floor(session.endMin / 60)).padStart(2, "0")}:${String(session.endMin % 60).padStart(2, "0")}`,
        ...common.slice(8),
      ]);
    }).sort((a, b) => {
      const order = { "Thứ 2": 2, "Thứ 3": 3, "Thứ 4": 4, "Thứ 5": 5, "Thứ 6": 6, "Thứ 7": 7, "Chủ nhật": 8 };
      const day = (value) => order[String(value).match(/^(Thứ [2-7]|Chủ nhật)/)?.[0]] ?? 9;
      const mins = (value) => { const m = String(value).match(/(\d{2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; };
      return day(a[7]) - day(b[7]) || mins(a[7]) - mins(b[7]);
    });
    expanded.forEach((row) => rows.push(row.map(esc).join(",")));
  });

  // UTF-8 BOM so Microsoft Excel displays Vietnamese accents properly
  return "\uFEFF" + rows.join("\r\n");
}

export function buildExcelExport(combinations) {
  const escapeXml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  const dayNames = { 2: "Thứ 2", 3: "Thứ 3", 4: "Thứ 4", 5: "Thứ 5", 6: "Thứ 6", 7: "Thứ 7", 8: "Chủ nhật" };
  const headers = ["Mã môn", "Tên lớp", "Mã đăng ký", "Loại hình", "Số chỗ còn", "Thứ", "Thời gian", "Tuần học", "Phòng", "Địa điểm", "Giảng viên"];
  const rows = [headers];
  const order = { "Thứ 2": 2, "Thứ 3": 3, "Thứ 4": 4, "Thứ 5": 5, "Thứ 6": 6, "Thứ 7": 7, "Chủ nhật": 8 };
  combinations.forEach((combo) => {
    combo.forEach((c) => {
      const sessions = (c.sessions?.length ? [...c.sessions] : parseScheduleSessions(c.scheduleText)).sort((a, b) => a.day - b.day || a.startMin - b.startMin);
      const classRows = sessions.length ? sessions.map((s) => [
        c.courseCode, c.className, c.regCode || "", c.type, c.slotsLeft ?? "không rõ", dayNames[s.day] || `Thứ ${s.day}`,
        `${String(Math.floor(s.startMin / 60)).padStart(2, "0")}:${String(s.startMin % 60).padStart(2, "0")} - ${String(Math.floor(s.endMin / 60)).padStart(2, "0")}:${String(s.endMin % 60).padStart(2, "0")}`,
        c.weeks || "", c.room || "", c.campus || "", c.lecturer || "",
      ]) : [[c.courseCode, c.className, c.regCode || "", c.type, c.slotsLeft ?? "không rõ", "Chưa có lịch", "", c.weeks || "", c.room || "", c.campus || "", c.lecturer || ""]];
      rows.push(...classRows);
    });
  });
  const weekRange = (value) => {
    const matches = [...String(value ?? "").matchAll(/(\d+)(?:\s*-+\s*(\d+))?/g)];
    if (!matches.length) return [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER];
    const start = Number(matches[0][1]);
    const end = Number(matches[matches.length - 1][2] ?? matches[matches.length - 1][1]);
    return [start, end];
  };
  const dataRows = rows.slice(1).sort((a, b) => {
    const [sa, ea] = weekRange(a[7]);
    const [sb, eb] = weekRange(b[7]);
    return (
      sa - sb ||
      ea - eb ||
      (order[a[5]] ?? 9) - (order[b[5]] ?? 9) ||
      String(a[6]).localeCompare(String(b[6]))
    );
  });
  const allRows = [headers, ...dataRows];
  const columnWidths = headers.map((_, col) => Math.min(48, Math.max(12, ...allRows.map((row) => [...String(row[col] ?? "")].length + 2))));
  const cols = columnWidths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("");
  const cell = (value, ref, header = false) => {
    const style = header ? ' s="1"' : "";
    if (typeof value === "number") return `<c r="${ref}"${style}><v>${value}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  };
  const sheetRows = allRows.map((row, ri) => {
    const number = ri + 1;
    const cells = row.map((value, ci) => {
      let column = "", n = ci + 1;
      while (n) { const digit = (n - 1) % 26; column = String.fromCharCode(65 + digit) + column; n = Math.floor((n - 1) / 26); }
      return cell(value, `${column}${number}`, ri === 0);
    }).join("");
    return `<row r="${number}"${ri === 0 ? ' ht="26" customHeight="1"' : ""}>${cells}</row>`;
  }).join("");
  const lastColumn = (() => { let n = headers.length, s = ""; while (n) { const d = (n - 1) % 26; s = String.fromCharCode(65 + d) + s; n = Math.floor((n - 1) / 26); } return s; })();
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${lastColumn}${allRows.length}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${lastColumn}${allRows.length}"/></worksheet>`;
  const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Lịch học" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF245A81"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheet],
  ];
  return createStoredZip(files);
}

function createStoredZip(files) {
  const encoder = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (bytes) => { let crc = 0xFFFFFFFF; for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; };
  const u16 = (arr, value) => { arr.push(value & 0xFF, (value >>> 8) & 0xFF); };
  const u32 = (arr, value) => { u16(arr, value & 0xFFFF); u16(arr, value >>> 16); };
  const locals = [], centrals = [];
  let offset = 0;
  for (const [path, content] of files) {
    const name = encoder.encode(path), data = encoder.encode(content), crc = crc32(data), local = [];
    u32(local, 0x04034B50); u16(local, 20); u16(local, 0); u16(local, 0); u16(local, 0); u16(local, 0); u32(local, crc); u32(local, data.length); u32(local, data.length); u16(local, name.length); u16(local, 0);
    locals.push(new Uint8Array([...local, ...name, ...data]));
    const central = [];
    u32(central, 0x02014B50); u16(central, 20); u16(central, 20); u16(central, 0); u16(central, 0); u16(central, 0); u16(central, 0); u32(central, crc); u32(central, data.length); u32(central, data.length); u16(central, name.length); u16(central, 0); u16(central, 0); u16(central, 0); u16(central, 0); u32(central, 0); u32(central, offset);
    centrals.push(new Uint8Array([...central, ...name]));
    offset += local.length + name.length + data.length;
  }
  const centralSize = centrals.reduce((sum, bytes) => sum + bytes.length, 0), end = [];
  u32(end, 0x06054B50); u16(end, 0); u16(end, 0); u16(end, files.length); u16(end, files.length); u32(end, centralSize); u32(end, offset); u16(end, 0);
  return new Blob([...locals, ...centrals, new Uint8Array(end)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
