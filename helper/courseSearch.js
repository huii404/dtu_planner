const COURSES_BASE = "https://courses.duytan.edu.vn/Modules/academicprogram";

// [QUAN TRỌNG - CSP MV3] HTML từ courses.duytan.edu.vn thường chứa onchange="..." / <script>.
// Nếu đưa thẳng vào DOMParser trong popup.html, trình duyệt sẽ báo lỗi vi phạm CSP 'script-src self'.
// Đổi on*= thành data-on*= giúp vô hiệu hóa event inline nhưng vẫn giữ nguyên giá trị để trích xuất khi cần.
function parseHtml(html) {
  // Neutralize inline scripts and on* event handlers before DOMParser runs inside the MV3 popup CSP.
  const sanitized = String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[a-zA-Z][^>]*>/g, (tag) =>
      tag.replace(/(\s)(on[a-z]+\s*=)/gi, "$1data-$2")
    );
  return new DOMParser().parseFromString(sanitized, "text/html");
}

function cleanText(str) {
  return (str || "").replace(/\s+/g, " ").trim();
}

function cleanCellLines(cell) {
  if (!cell) return "";
  const clone = cell.cloneNode(true);
  for (const br of clone.querySelectorAll("br")) br.replaceWith("\n");
  for (const block of clone.querySelectorAll("p, div, li")) {
    block.prepend("\n");
    block.append("\n");
  }
  const parts = (clone.textContent || "")
    .split(/\n+/)
    .map(cleanText)
    .filter(Boolean);
  return [...new Set(parts)].join(" / ");
}

function normalizeCourseCode(value) {
  return cleanText(value).toUpperCase().replace(/[‐‑‒–—]/g, "-");
}

export function subjectKey(value) {
  return normalizeCourseCode(value).replace(/[^A-Z0-9]/g, "");
}

export function sameSubject(a, b) {
  const na = subjectKey(a);
  const nb = subjectKey(b);
  return !!na && na === nb;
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
// [LƯU Ý] Trang tìm kiếm trả về cả mã gần đúng (VD tìm "434" có thể ra "4341").
// Phải chuẩn hóa bỏ dấu '-' và ký tự đặc biệt rồi so khớp chính xác hoàn toàn.
function findCourseInfo(searchDoc, discipline, keyword) {
  const candidates = Array.from(searchDoc.querySelectorAll("a[href*='courseid=']"));
  const normalizedKeyword = normalizeCourseCode(keyword).replace(/\s+/g, "");
  const targetCode = `${discipline}${normalizedKeyword}`.replace(/[^A-Z0-9]/g, "");
  const matchingLink = candidates.find((link) => {
    const row = link.closest("tr");
    const codeCell = row?.querySelector("td");
    const codeText = normalizeCourseCode(codeCell?.textContent || "").replace(/[^A-Z0-9]/g, "");
    const linkText = normalizeCourseCode(link.textContent).replace(/[^A-Z0-9]/g, "");
    // The result table's first cell holds the course code; its next cell may contain Vietnamese text.
    return codeText === targetCode || linkText === targetCode;
  });

  if (!matchingLink) return { courseId: null, courseName: "" };
  const href = matchingLink.getAttribute("href") || "";
  const rowCells = matchingLink.closest("tr")?.querySelectorAll("td");
  const courseName = cleanText(rowCells?.[1]?.textContent || "");
  return {
    courseId: new URL(href, COURSES_BASE).searchParams.get("courseid"),
    courseName,
  };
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

// [DỄ SAI] KHÔNG được lấy `classid=` trên href làm mã đăng ký (đó chỉ là ID trang chi tiết).
// Mã đăng ký thật nằm ở text cột 2 (VD: DS371202602003). Lớp LEC của môn có LAB thường để trống ô này.
function extractRegistrationCode(row, cells, courseCode) {
  // DTU renders the registration code as link text in some rows; a link's classid
  // is only an internal detail-page ID and must never be used as the registration code.
  const compactCourseCode = normalizeCourseCode(courseCode).replace(/[^A-Z0-9]/g, "");
  const codePattern = new RegExp(`(?:^|[^A-Z0-9])(${compactCourseCode}[A-Z0-9]{6,})(?=$|[^A-Z0-9])`, "i");
  const candidates = [
    ...Array.from(cells, (cell) => cell.textContent || ""),
    ...Array.from(row.querySelectorAll("a"), (link) => link.textContent || ""),
    ...Array.from(
      row.querySelectorAll("a"),
      (link) => link.getAttribute("data-onclick") || link.getAttribute("onclick") || ""
    ),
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
// [DỄ SAI] Chỉ lấy phần lịch tuần định kỳ (cắt trước "Xem Lịch Học Bổ Sung" / "Tuần hủy")
// để tránh nhận nhầm ngày học bù/tuần nghỉ làm trùng lịch cố định.
export function parseScheduleSessions(scheduleText, weeks = "") {
  // DTU displays inclusive ranges such as 21--30. Unknown weeks still block overlapping hours.
  const range = weeks.trim().match(/^(\d{1,2})(?:\s*[-–—]{1,2}\s*(\d{1,2}))?$/);
  const first = Number(range?.[1]), last = Number(range?.[2] ?? first);
  // Only the recurring weekly schedule belongs in a conflict check.
  // Extra-class dates and cancelled weeks are annotations, not weekly meetings.
  const normalized = (scheduleText || "")
    .split(/Xem\s+Lịch\s+Học\s+Bổ\s+Sung|Lịch\s+(?:học\s+bù|bổ\s+sung|dã\s+ngoại)|Tuần\s+hủy/i)[0]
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
          ...(first > 0 && first <= last ? { first, last } : {}),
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

// [LƯU Ý] Dùng so sánh `<` nghiêm ngặt: ca 07:00-09:00 và 09:00-11:00 chạm mốc 09:00 KHÔNG bị tính trùng.
export function hasScheduleConflict(sessionsA, sessionsB) {
  for (const a of sessionsA) {
    for (const b of sessionsB) {
      if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
        if (a.last < b.first || b.last < a.first) continue;
        return true;
      }
    }
  }
  return false;
}

function isOpenClass(cls) {
  // Unknown, zero, and negative counts are not confirmed available seats.
  if (!Number.isFinite(cls.slotsLeft) || cls.slotsLeft <= 0) return false;
  if (cls.regStatus && /(?:đã\s*hủy|ngưng|hết\s*hạn|đóng|khóa)/iu.test(cls.regStatus)) {
    return false;
  }
  return true;
}

function sectionKey(className) {
  return (cleanText(className).split(/\s+/).at(-1) || "").replace(/\d+$/, "").toUpperCase();
}

function uniqueClasses(classes) {
  const seen = new Set();
  return classes.filter((cls) => {
    const key = cls.regCode ? `${cls.regCode}|${cls.type}` : `${cls.className}|${cls.type}|${cls.scheduleText}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// [QUAN TRỌNG - LOGIC DTU] Môn chỉ có LEC thì tự có regCode.
// Môn có cả LEC + LAB thì chỉ LAB mới có regCode -> ghép cặp theo sectionKey (VD: B với B1)
// rồi gán luôn regCode của LAB cho LEC để hiển thị và xuất Excel đồng bộ.
function buildCourseOptions(courseResult) {
  const classes = courseResult.classes;
  const lectures = classes.filter((cls) => /^LEC$/i.test(cls.type));
  const labs = classes.filter((cls) => /^(LAB|PRACTICE|THỰC HÀNH)$/i.test(cls.type));
  if (lectures.length && labs.length) {
    const openLabs = uniqueClasses(labs.filter(isOpenClass));
    return uniqueClasses(lectures.filter(isOpenClass)).flatMap((lecture) =>
      openLabs.filter((lab) =>
        sectionKey(lab.className) === sectionKey(lecture.className) &&
        !hasScheduleConflict(lecture.sessions || [], lab.sessions || []))
        .map((lab) => [
          { ...lecture, regCode: lecture.regCode || lab.regCode },
          lab,
        ])
    );
  }
  return uniqueClasses(classes.filter(isOpenClass)).map((cls) => [cls]);
}

// A backup must represent one complete registration, including its paired lecture.
export function registrationChoices(result) {
  return buildCourseOptions(result).flatMap(option => {
    const code = option[0].regCode;
    if (!code || option.some(cls => cls.regCode !== code)) return [];
    return [{
      code, subject: result.courseCode,
      label: option.map(cls => cls.className).join(" + "),
      slots: Math.min(...option.map(cls => cls.slotsLeft)),
      sessions: option.every(cls => cls.sessions?.length) ? option.flatMap(cls => cls.sessions) : [],
    }];
  });
}

function scheduleKey(sessions) {
  return sessions.map(s => `${s.day}:${s.startMin}-${s.endMin}@${s.first ?? ""}-${s.last ?? ""}`).sort().join("|");
}

export function sameSchedule(a, b) {
  return !!a?.length && !!b?.length && scheduleKey(a) === scheduleKey(b);
}

export function allowedBackup(item, choice, queue) {
  if (!choice || choice.code === item.code) return false;
  if (choice.sameTime) {
    const subjectOk = (!item.subject && !choice.subject) || sameSubject(choice.subject, item.subject);
    return subjectOk && !!item.fromTxt && queue.every(other => other === item || (
      other.code !== choice.code && !sameSubject(other.subject, choice.subject) &&
      (other.fromTxt || !!other.sessions?.length)
    ));
  }
  return !backupBlockReason(item, choice, queue);
}

function backupBlockReason(item, choice, queue) {
  if (!sameSubject(choice.subject, item.subject)) return "khác môn";
  if (!item.sessions?.length || !choice.sessions?.length) return "thiếu lịch học";
  for (const other of queue) {
    if (other === item) continue;
    if (other.code === choice.code || sameSubject(other.subject, choice.subject)) return "đã có trong lịch";
    const name = other.subject || other.code;
    if (!other.sessions?.length) return `thiếu lịch ${name}`;
    if (hasScheduleConflict(other.sessions, choice.sessions)) return `trùng lịch ${name}`;
  }
  return "";
}

// Equivalent options occupy the same time. Keep the best complete registration for search only.
function scheduleOptions(course) {
  const best = new Map();
  for (const option of buildCourseOptions(course)) {
    const code = option[0].regCode;
    const complete = code && option.every(c => c.regCode === code && c.sessions?.length);
    const key = complete ? scheduleKey(option.flatMap(c => c.sessions)) : option;
    const slots = Math.min(...option.map(c => c.slotsLeft));
    if (!best.has(key) || slots > best.get(key).slots) best.set(key, { option, slots });
  }
  return [...best.values()].map(entry => entry.option).sort(compareOptions);
}

function compareOptions(a, b) {
  const earliest = (option) => option.flatMap((cls) => cls.sessions || []).reduce(
    (best, s) => s.day < best[0] || (s.day === best[0] && s.startMin < best[1]) ? [s.day, s.startMin] : best,
    [8, 24 * 60]
  );
  const ra = earliest(a), rb = earliest(b);
  return ra[0] - rb[0] || ra[1] - rb[1];
}

function fetchCatalog(url) {
  return fetch(url, { signal: AbortSignal.timeout(12000) });
}

export async function fetchCourseYears() {
  const res = await fetchCatalog(
    `${COURSES_BASE}/ajax/LoadNamHoc.aspx?namhocname=cboNamHoc1`
  );
  if (!res.ok) throw new Error(`Không tải được danh sách năm học (HTTP ${res.status})`);
  const doc = parseHtml(await res.text());
  return Array.from(doc.querySelectorAll("select option"))
    .map((opt) => ({ id: opt.value, label: cleanText(opt.textContent) }))
    .filter((o) => o.id && o.id !== "0");
}

export async function fetchCourseSemesters(yearId) {
  const res = await fetchCatalog(
    `${COURSES_BASE}/ajax/LoadHocKy.aspx?namhoc=${encodeURIComponent(yearId)}`
  );
  if (!res.ok) throw new Error(`Không tải được danh sách học kỳ (HTTP ${res.status})`);
  const doc = parseHtml(await res.text());
  return Array.from(doc.querySelectorAll("select option"))
    .map((opt) => ({ id: opt.value, label: cleanText(opt.textContent) }))
    .filter((o) => o.id && o.id !== "0");
}

export function parseCredits(value) {
  // CS 464: "3 (2 LEC + 1 LAB)" — the leading number is already the course total.
  const match = cleanText(value).match(/^(\d+(?:[.,]\d+)?)\s*(?:\(.*\))?$/);
  return match ? Number(match[1].replace(",", ".")) : null;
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

  const searchRes = await fetchCatalog(searchUrl);
  if (!searchRes.ok) {
    throw new Error(`Tìm kiếm môn ${display} lỗi (HTTP ${searchRes.status})`);
  }
  const searchDoc = parseHtml(await searchRes.text());
  const { courseId, courseName } = findCourseInfo(searchDoc, discipline, keyword1);
  if (!courseId) {
    return { courseCode: display, classes: [] };
  }
  const classUrl = `${COURSES_BASE}/CourseClassResult.aspx?courseid=${courseId}&semesterid=${encodeURIComponent(
    semesterId
  )}&timespan=${encodeURIComponent(semesterId)}`;

  const classRes = await fetchCatalog(classUrl);
  if (!classRes.ok) {
    throw new Error(`Lấy danh sách lớp ${display} lỗi (HTTP ${classRes.status})`);
  }

  const classDoc = parseHtml(await classRes.text());
  const label = [...classDoc.querySelectorAll("span.title")].find(el => /Số\s+ĐVHT\s*:/iu.test(el.textContent));
  const credits = parseCredits(label?.closest("td")?.nextElementSibling?.textContent);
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
    const room = cleanCellLines(cells[7]);
    const campus = cleanCellLines(cells[8]);
    const lecturer = cleanText(cells[9]?.textContent);
    const regStatus = cleanText(cells[10]?.textContent);

    classes.push({
      courseCode: display,
      courseName,
      className,
      regCode,
      type,
      // null means the site returned an unrecognized value; do not misreport it as full.
      slotsLeft,
      regDeadline,
      weeks,
      scheduleText,
      sessions: parseScheduleSessions(scheduleText, weeks),
      room,
      campus,
      lecturer,
      regStatus,
    });
  }

  return { courseCode: display, credits, classes };
}

const creditLimit = hasPE => hasPE ? 20 : 19;

function isPhysicalEducation(course) {
  const code = subjectKey(course.courseCode);
  return course.credits === 1 && /^ES\d+$/.test(code) && code !== "ES100";
}

export function creditSummary(courses) {
  const unique = [...new Map(courses.map(c => [subjectKey(c.courseCode), c])).values()];
  const peCount = unique.filter(isPhysicalEducation).length;
  return {
    total: unique.reduce((sum, c) => sum + c.credits, 0),
    peCount,
    limit: creditLimit(peCount === 1),
  };
}

function canAddCourse(pool, total, hasPE) {
  return !(hasPE && pool.pe) && total + pool.credits <= creditLimit(hasPE || pool.pe);
}

export function findValidSchedules(courseResults) {
  const bySubject = new Map();
  for (const course of courseResults) {
    const key = subjectKey(course.courseCode) || course.courseCode;
    const existing = bySubject.get(key);
    if (existing) existing.classes.push(...course.classes);
    else bySubject.set(key, { ...course, classes: [...course.classes] });
  }
  courseResults = [...bySubject.values()];
  const pools = courseResults.map((course, index) => ({
    index,
    courseCode: course.courseCode,
    credits: course.credits,
    pe: isPhysicalEducation(course),
    options: (Number.isFinite(course.credits) && course.credits >= 0 ? scheduleOptions(course) : []).map(classes => {
      const sessions = classes.flatMap(cls => cls.sessions || []);
      return { classes: classes.map(cls => ({ ...cls, credits: course.credits })),
        sessions, last: Math.max(0, ...sessions.map(s => s.day)) };
    }),
  }));
  let best = [];
  let bestCourseCount = 0;

  const chosen = [];
  const occupied = [];
  // Cheapest remaining subjects give an upper bound even before checking times.
  const available = pools.filter(p => p.options.length).sort((a, b) => a.credits - b.credits || b.pe - a.pe);
  function capacity(i, total, hasPE, lastDay) {
    let count = 0;
    for (const pool of available) {
      if (pool.index < i || !pool.options.some(o => o.last <= lastDay)) continue;
      if (!canAddCourse(pool, total, hasPE)) continue;
      hasPE ||= pool.pe;
      total += pool.credits;
      count++;
    }
    return count;
  }
  const target = capacity(0, 0, false, 8);

  // Count one subject per choice, including a paired lecture and lab.
  function search(i, count, total, hasPE, lastDay) {
    if (count > bestCourseCount && (count === target || lastDay === 8)) {
      best = [...chosen];
      bestCourseCount = count;
    }
    const needed = lastDay === 8 ? bestCourseCount + 1 : target;
    if (bestCourseCount === target || count + capacity(i, total, hasPE, lastDay) < needed) return;
    const pool = pools[i];
    const nextTotal = total + pool.credits;
    const nextPE = hasPE || pool.pe;
    if (canAddCourse(pool, total, hasPE)) {
      for (const { classes, sessions, last } of pool.options) {
        if (last > lastDay || hasScheduleConflict(occupied, sessions)) continue;
        chosen.push(...classes);
        occupied.push(...sessions);
        search(i + 1, count + 1, nextTotal, nextPE, lastDay);
        occupied.length -= sessions.length;
        chosen.length -= classes.length;
        if (bestCourseCount === target) return;
      }
    }
    search(i + 1, count, total, hasPE, lastDay);
  }

  for (const lastDay of [6, 7, 8]) {
    if (bestCourseCount === target) break;
    search(0, 0, 0, false, lastDay);
  }
  // [LƯU Ý] Dùng key `courseCode|className|type` vì cặp LEC+LAB sau khi ghép sẽ dùng chung 1 regCode.
  const chosenByClassKey = new Map(
    best.map((cls) => [`${cls.courseCode}|${cls.className}|${cls.type}`, cls])
  );
  const selectedCourses = new Set(best.map((cls) => cls.courseCode));
  const emptyCourses = pools.filter((pool) => !selectedCourses.has(pool.courseCode)).map((pool) => pool.courseCode);
  const filteredCourseResults = courseResults.map((course) => ({
    ...course,
    classes: uniqueClasses(course.classes)
      .map((cls) => chosenByClassKey.get(`${cls.courseCode}|${cls.className}|${cls.type}`))
      .filter(Boolean),
  }));

  return { combinations: best.length ? [best] : [], emptyCourses, filteredCourseResults };
}


// Keep one row per registration. For a lecture/lab pair the tighter capacity wins.
export function registrationPlan(combo) {
  const rows = new Map();
  for (const cls of combo) {
    const code = cls.regCode;
    if (!code || !isOpenClass(cls)) continue;
    const row = rows.get(code);
    if (row) row.slots = Math.min(row.slots, cls.slotsLeft);
    else rows.set(code, { code, subject: cls.courseCode, slots: cls.slotsLeft });
  }
  return [...rows.values()].sort((a, b) => a.slots - b.slots);
}

export function buildTxtExport(plan, term, backups = new Map()) {
  const lines = [
    "# DTU-REG/2 " + term.year + " " + term.semester,
    "# Mã đăng ký @Số chỗ lúc tra cứu (ít trước)",
  ];
  for (const row of plan) {
    lines.push(row.code + " @" + row.slots);
    const backup = backups?.get(row.code);
    if (backup) {
      const sameTag = backup.sameTime ? " (cùng giờ)" : "";
      lines.push(`# Backup: ${row.code} -> ${backup.code} @${backup.slots} | ${backup.label}${sameTag}`);
    }
  }
  lines.push("");
  return lines.join("\r\n");
}

// A broken structured file must never fall through to the whitespace-separated legacy parser.
export function parseRegistrationTxt(text) {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean);
  const data = lines.filter(line => !line.startsWith("#"));
  if (!lines.some(line => /^#\s*DTU-REG/i.test(line) || (!line.startsWith("#") && /[|@]/.test(line)))) {
    if (data.some(line => /(?:^|[,;])\s*[A-Z]+-?\s+\d+[A-Z0-9]*(?=\s*[,;]|$)/i.test(line))) {
      throw new Error("Đây là danh sách mã môn. Hãy nhập ở tab Tiện ích để xếp lịch.");
    }
    return null;
  }
  const headerLine = lines.find(line => /^#\s*DTU-REG\//i.test(line));
  const header = headerLine?.match(/^# DTU-REG\/([12]) (\d+) (\d+)$/);
  if (!data.length || lines.filter(line => /^#\s*DTU-REG/i.test(line)).length !== Number(!!header)) {
    throw new Error("Tệp đăng ký thiếu tiêu đề hoặc dữ liệu hợp lệ.");
  }
  const term = header ? { year: header[2], semester: header[3] } : null;
  const backupMap = new Map();
  for (const line of lines) {
    const bm = line.match(/^#\s*Backup:\s*([A-Z0-9._-]+)\s*->\s*([A-Z0-9._-]{9,})\s*@([1-9]\d*)\s*\|\s*(.+)$/i);
    if (!bm) {
      if (/^#\s*Backup:/i.test(line)) throw new Error("Sai định dạng dự phòng: " + line);
      continue;
    }
    const primaryCode = bm[1].toUpperCase();
    if (backupMap.has(primaryCode)) throw new Error("Khai báo dự phòng nhiều lần cho " + primaryCode);
    if (primaryCode === bm[2].toUpperCase()) throw new Error("Lớp không thể tự dự phòng: " + primaryCode);
    const rawLabel = bm[4].trim();
    const sameTime = /\(cùng giờ\)\s*$/i.test(rawLabel);
    const label = rawLabel.replace(/\s*\(cùng giờ\)\s*$/i, "").trim();
    backupMap.set(primaryCode, {
      code: bm[2].toUpperCase(),
      slots: Number(bm[3]),
      label,
      sameTime,
    });
  }

  const seen = new Set(), subjects = new Set();
  const rows = data.map(line => {
    const legacy = header?.[1] === "1";
    const match = legacy
      ? line.match(/^([A-Z0-9._-]+)\s*\|\s*([A-Z]+-? \d+[A-Z0-9]*)\s*\|\s*@([1-9]\d*)$/i)
      : line.match(/^([A-Z0-9._-]{9,})\s*@([1-9]\d*)$/i);
    if (!match || !Number.isSafeInteger(Number(match.at(-1)))) throw new Error("Sai định dạng dòng: " + line);
    const code = match[1].toUpperCase();
    const subject = legacy ? splitCourseCode(match[2]).display : "";
    if (seen.has(code) || (subject && subjects.has(subject))) {
      throw new Error("Trùng mã lớp hoặc môn trong TXT: " + line);
    }
    seen.add(code);
    subjects.add(subject);
    const backupInfo = backupMap.get(code);
    const options = backupInfo
      ? [{ code: backupInfo.code, subject, label: backupInfo.label, slots: backupInfo.slots, sessions: [], sameTime: backupInfo.sameTime }]
      : [];
    return {
      code,
      subject,
      slots: Number(match.at(-1)),
      sessions: [],
      fromTxt: true,
      options,
      ...(backupInfo?.sameTime ? { backup: backupInfo.code } : {}),
    };
  });
  for (const [primary, backup] of backupMap) {
    if (!seen.has(primary)) throw new Error("Không tìm thấy lớp chính trong TXT: " + primary);
    if (seen.has(backup.code)) throw new Error("Mã dự phòng trùng lớp chính: " + backup.code);
  }
  return { term, rows: rows.sort((a, b) => a.slots - b.slots) };
}

/**
 * Finds a higher-slot backup option for low-slot classes in a scheduled combo,
 * prioritizing options with the exact same weekly schedule first.
 */
export function findBackupsForCombo(combo, courseResults = [], lowSlotThreshold = 5, reasons = null) {
  const backups = new Map();
  if (!combo?.length || !courseResults?.length) return backups;

  const bySubject = new Map();
  for (const cls of combo) {
    if (!cls.regCode) continue;
    const prev = bySubject.get(cls.courseCode);
    const sessions = cls.sessions || [];
    if (!prev) {
      bySubject.set(cls.courseCode, {
        code: cls.regCode,
        subject: cls.courseCode,
        slots: cls.slotsLeft,
        sessions: [...sessions],
      });
    } else {
      prev.slots = Math.min(prev.slots ?? Infinity, cls.slotsLeft ?? Infinity);
      prev.sessions.push(...sessions);
    }
  }

  const queueItems = [...bySubject.values()];
  for (const item of queueItems) {
    if (!Number.isFinite(item.slots) || item.slots > lowSlotThreshold) continue;
    const courseResult = courseResults.find((r) => sameSubject(r.courseCode, item.subject));
    if (!courseResult) {
      reasons?.set(item.code, "thiếu dữ liệu tra cứu môn");
      continue;
    }
    const rejected = new Set();
    const candidates = registrationChoices(courseResult)
      .filter(choice => {
        if (choice.code === item.code) return false;
        const reason = choice.slots <= item.slots ? `số chỗ không vượt quá ${item.slots}`
          : backupBlockReason(item, choice, queueItems);
        if (reason) rejected.add(reason);
        return !reason;
      })
      .sort((a, b) => {
        const sameA = sameSchedule(item.sessions, a.sessions) ? 1 : 0;
        const sameB = sameSchedule(item.sessions, b.sessions) ? 1 : 0;
        return sameB - sameA || b.slots - a.slots;
      });

    if (candidates.length) {
      const best = candidates[0];
      backups.set(item.code, {
        ...best,
        sameTime: sameSchedule(item.sessions, best.sessions),
      });
    } else if (reasons) {
      const others = courseResult.classes.filter(c => c.regCode && c.regCode !== item.code);
      if (others.some(c => c.slotsLeft === 0)) rejected.add("có lớp đã hết chỗ");
      reasons.set(item.code, [...rejected].join("; ") || (others.length
        ? "không có phương án đăng ký hợp lệ từ các lớp còn lại"
        : "không tìm thấy mã đăng ký khác"));
    }
  }

  return backups;
}

// Xuất file .xlsx đồng bộ với UI bảng tọa độ XY: cột A là khung giờ (Y), các cột sau là Thứ (X),
// nội dung từng ô trình bày giống card lịch học của app nhà trường; mã ĐK và số slot còn ghi ở phần ghi chú dưới bảng.
export function buildExcelExport(combinations, backups = new Map()) {
  const escapeXml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  const dayNames = { 2: "Thứ 2", 3: "Thứ 3", 4: "Thứ 4", 5: "Thứ 5", 6: "Thứ 6", 7: "Thứ 7", 8: "Chủ nhật" };
  const formatMin = (totalMin) => `${String(Math.floor(totalMin / 60)).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
  const formatClassCell = (c) => [
    c.courseName || c.courseCode,
    `Lớp học: ${c.className}`,
    ...(c.weeks ? [`Tuần: ${c.weeks}`] : []),
    `Phòng: ${c.room || "Chưa có"}`,
    `Cơ sở: ${c.campus || "Chưa có"}`,
    `Hình thức: ${c.type || "Chưa rõ"}`,
    `Giảng viên: ${c.lecturer || "Chưa có"}`,
  ].join("\n");

  const combo = combinations[0] || [];
  const slotMap = new Map();
  const cellMap = new Map();
  const daySet = new Set();
  const unscheduled = [];

  for (const c of combo) {
    const sessions = c.sessions?.length ? [...c.sessions] : parseScheduleSessions(c.scheduleText);
    if (!sessions.length) {
      unscheduled.push(c);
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
          label: `${formatMin(s.startMin)} - ${formatMin(s.endMin)}`,
        });
      }
      const cellKey = `${slotKey}|${s.day}`;
      if (!cellMap.has(cellKey)) cellMap.set(cellKey, []);
      cellMap.get(cellKey).push(formatClassCell(c));
    }
  }

  const days = [...daySet].sort((a, b) => a - b);
  const timeSlots = [...slotMap.values()].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const activeDays = days.length ? days : [2, 3, 4, 5, 6, 7];
  const headers = ["Giờ \\ Thứ", ...activeDays.map((d) => dayNames[d] || `Thứ ${d}`)];
  const tableRows = [headers];

  for (const slot of timeSlots) {
    const row = [slot.label, ...activeDays.map((d) => (cellMap.get(`${slot.key}|${d}`) || []).join("\n\n"))];
    tableRows.push(row);
  }

  if (unscheduled.length) {
    const row = ["Chưa có giờ", unscheduled.map(formatClassCell).join("\n\n"), ...activeDays.slice(1).map(() => "")];
    tableRows.push(row);
  }

  if (tableRows.length === 1) {
    tableRows.push(["Trống", "Không có lớp nào được xếp.", ...activeDays.slice(1).map(() => "")]);
  }

  const noteRows = [];
  if (combo.length) {
    noteRows.push([]);
    const { total, limit } = creditSummary(combo);
    noteRows.push([`Tổng tín chỉ: ${total}/${limit}`]);
    const plan = registrationPlan(combo);
    const printedBackups = new Set();
    for (const c of combo) {
      const slotsText = c.slotsLeft != null ? `còn ${c.slotsLeft} slot` : "không rõ slot";
      const regText = c.regCode ? `Mã ĐK: ${c.regCode}` : "chưa có mã ĐK";
      const typeText = c.type ? ` [${c.type}]` : "";
      const index = plan.findIndex(row => row.code === c.regCode);
      const priority = index < 0 ? "" : " | Ưu tiên " + (index + 1) + " (@" + plan[index].slots + ")";
      noteRows.push([`${c.className}${typeText}: ${slotsText} | ${regText}` + priority]);

      const backup = c.regCode ? backups.get(c.regCode) : null;
      if (backup && !printedBackups.has(c.regCode)) {
        printedBackups.add(c.regCode);
        const sameTag = backup.sameTime ? " (cùng giờ)" : "";
        noteRows.push([`  ↳ Backup${sameTag}: ${backup.label} | còn ${backup.slots} slot | Mã ĐK: ${backup.code}`]);
      }
    }
  }

  const allRows = [...tableRows, ...noteRows];
  const colLetter = (index) => {
    let column = "", n = index + 1;
    while (n) { const digit = (n - 1) % 26; column = String.fromCharCode(65 + digit) + column; n = Math.floor((n - 1) / 26); }
    return column;
  };

  const columnWidths = headers.map((_, col) => {
    const maxLine = Math.max(
      col === 0 ? 16 : 28,
      ...tableRows.flatMap((row) => String(row[col] ?? "").split("\n").map((line) => [...line].length + 3))
    );
    return Math.min(44, maxLine);
  });
  const cols = columnWidths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("");

  const cell = (value, ref, styleIdx) => `<c r="${ref}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;

  const sheetRows = allRows.map((row, ri) => {
    const number = ri + 1;
    const isTableRow = ri < tableRows.length;
    const maxLines = Math.max(1, ...row.map((v) => String(v ?? "").split("\n").length));
    const rowHeight = ri === 0 ? 26 : isTableRow ? Math.max(24, maxLines * 15 + 10) : 20;
    const cells = row.map((value, ci) => {
      if (!isTableRow) {
        const noteStyle = ri === tableRows.length + 1 ? 4 : 0;
        return cell(value, `${colLetter(ci)}${number}`, noteStyle);
      }
      const styleIdx = ri === 0 ? 1 : ci === 0 ? 2 : 3;
      return cell(value, `${colLetter(ci)}${number}`, styleIdx);
    }).join("");
    return `<row r="${number}" ht="${rowHeight}" customHeight="1">${cells}</row>`;
  }).join("");

  const lastColumn = colLetter(headers.length - 1);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${lastColumn}${allRows.length}"/><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;
  const borderXml = `<border><left style="thin"><color rgb="FFD1D5DB"/></left><right style="thin"><color rgb="FFD1D5DB"/></right><top style="thin"><color rgb="FFD1D5DB"/></top><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FF0F172A"/><sz val="11"/><name val="Aptos"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF245A81"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${borderXml}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`;

  const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Lịch học" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", stylesXml],
    ["xl/worksheets/sheet1.xml", sheet],
  ];
  return createStoredZip(files);
}

export async function buildScheduleBundle(combinations, txt, backups = new Map()) {
  const bytes = await buildExcelExport(combinations, backups).arrayBuffer();
  return createStoredZip([
    ["lich_hoc_dtu.xlsx", new Uint8Array(bytes)],
    ["dang_ky_dtu.txt", txt],
  ], "application/zip");
}

function createStoredZip(files, type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
  const encoder = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (bytes) => { let crc = 0xFFFFFFFF; for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; };
  const u16 = (arr, value) => { arr.push(value & 0xFF, (value >>> 8) & 0xFF); };
  const u32 = (arr, value) => { u16(arr, value & 0xFFFF); u16(arr, value >>> 16); };
  const locals = [], centrals = [];
  let offset = 0;
  for (const [path, content] of files) {
    const name = encoder.encode(path), data = typeof content === "string" ? encoder.encode(content) : content;
    const crc = crc32(data), local = [];
    u32(local, 0x04034B50); u16(local, 20); u16(local, 0); u16(local, 0); u16(local, 0); u16(local, 0); u32(local, crc); u32(local, data.length); u32(local, data.length); u16(local, name.length); u16(local, 0);
    locals.push(new Uint8Array(local), name, data);
    const central = [];
    u32(central, 0x02014B50); u16(central, 20); u16(central, 20); u16(central, 0); u16(central, 0); u16(central, 0); u16(central, 0); u32(central, crc); u32(central, data.length); u32(central, data.length); u16(central, name.length); u16(central, 0); u16(central, 0); u16(central, 0); u16(central, 0); u32(central, 0); u32(central, offset);
    centrals.push(new Uint8Array([...central, ...name]));
    offset += local.length + name.length + data.length;
  }
  const centralSize = centrals.reduce((sum, bytes) => sum + bytes.length, 0), end = [];
  u32(end, 0x06054B50); u16(end, 0); u16(end, 0); u16(end, files.length); u16(end, files.length); u32(end, centralSize); u32(end, offset); u16(end, 0);
  return new Blob([...locals, ...centrals, new Uint8Array(end)], { type });
}
