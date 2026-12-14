const COURSES_BASE = "https://courses.duytan.edu.vn/Modules/academicprogram";

function parseHtml(html) {
  // Neutralize inline scripts and on* event handlers before DOMParser runs inside the MV3 popup CSP.
  const sanitized = String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[a-zA-Z][^>]*>/g, (tag) => tag.replace(/(\s)(on[a-z]+\s*=)/gi, "$1data-$2"));
  return new DOMParser().parseFromString(sanitized, "text/html");
}

function cleanText(str) {
  return (str || "").replace(/\s+/g, " ").trim();
}

function extractCellLines(cell) {
  if (!cell) return [];
  const clone = cell.cloneNode(true);
  for (const br of clone.querySelectorAll("br")) br.replaceWith("\n");
  for (const block of clone.querySelectorAll("p, div, li")) {
    block.prepend("\n");
    block.append("\n");
  }
  return (clone.textContent || "").split(/\n+/).map(cleanText).filter(Boolean);
}

function normalizeCourseCode(value) {
  return cleanText(value)
    .toUpperCase()
    .replace(/[‐‑‒–—]/g, "-");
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

// Khớp toàn bộ mã để không lấy CS 4341 khi tìm CS 434.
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
  const match = cleanText(value)
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .match(/-?\d+/);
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
 * Parses week strings such as "21--30", "21--25, 27--30", or "25"
 * into sorted inclusive ranges [[start, end], ...].
 */
export function parseWeekRanges(weeks = "") {
  const text = cleanText(weeks);
  if (!text) return [];
  const ranges = [];
  const re = /(\d{1,2})(?:\s*[-–—]{1,2}\s*(\d{1,2}))?/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const start = Number(m[1]);
    const end = Number(m[2] ?? m[1]);
    if (start > 0 && end >= start && end <= 60) {
      ranges.push([start, end]);
    }
  }
  return ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function sessionWeekRanges(session) {
  if (session?.weekRanges?.length) return session.weekRanges;
  if (session?.first > 0 && session?.last >= session.first) {
    return [[session.first, session.last]];
  }
  return [];
}

function weeksOverlap(rangesA, rangesB) {
  if (!rangesA?.length || !rangesB?.length) return true;
  for (const [a1, a2] of rangesA) {
    for (const [b1, b2] of rangesB) {
      if (a1 <= b2 && b1 <= a2) return true;
    }
  }
  return false;
}

function normalizeVietnamese(str) {
  return cleanText(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

const FIELD_TRIP_RE = /dã\s*ngoại|da\s*ngoai/i;

/**
 * Classifies a DTU campus string into { id, cluster } for proximity scoring.
 * Central Da Nang campuses (Quang Trung, Nguyen Van Linh, Phan Thanh) share the "center" cluster;
 * Hoa Khanh Nam is in "lien_chieu"; Online/unknown incurs 0 travel penalty.
 */
export function classifyCampus(campusText = "") {
  const norm = normalizeVietnamese(campusText);
  if (!norm) return null;
  if (/online|truc\s*tuyen|e-?learning/.test(norm)) {
    return { id: "online", cluster: "online" };
  }
  if (/hoa\s*khanh\s*nam|lien\s*chieu/.test(norm)) {
    return { id: "hkn", cluster: "lien_chieu" };
  }
  if (/quang\s*trung/.test(norm)) {
    return { id: "quang_trung", cluster: "center" };
  }
  if (/nguyen\s*van\s*linh/.test(norm)) {
    return { id: "nguyen_van_linh", cluster: "center" };
  }
  if (/phan\s*thanh/.test(norm)) {
    return { id: "phan_thanh", cluster: "center" };
  }
  if (/phan\s*van\s*tri/.test(norm)) {
    return { id: "phan_van_tri", cluster: "center" };
  }
  if (/hai\s*chau|thanh\s*khe/.test(norm)) {
    return { id: "center_other", cluster: "center" };
  }
  return { id: norm, cluster: norm };
}

/**
 * Returns relative campus distance:
 * 0 = same campus or online/unknown, 1 = nearby (same Da Nang central cluster), 2 = far.
 */
export function campusDistance(campusA = "", campusB = "") {
  const a = classifyCampus(campusA);
  const b = classifyCampus(campusB);
  if (!a || !b || a.cluster === "online" || b.cluster === "online") return 0;
  if (a.id === b.id) return 0;
  if (a.cluster === b.cluster) return 1;
  return 2;
}

const NEARBY_GAP_MIN = 90;

/**
 * Computes total campus-switching penalty for same-day sessions separated by <= 90 minutes.
 * Never blocks a schedule; used purely to prefer nearby campuses when alternatives exist.
 */
export function campusProximityPenalty(combo = []) {
  const byDay = new Map();
  for (const cls of combo) {
    for (const s of cls.sessions || []) {
      const list = byDay.get(s.day) || [];
      list.push({
        startMin: s.startMin,
        endMin: s.endMin,
        weekRanges: sessionWeekRanges(s),
        campus: s.campus || cls.campus || "",
      });
      byDay.set(s.day, list);
    }
  }
  let penalty = 0;
  for (const list of byDay.values()) {
    list.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const curr = list[i];
      const gap = curr.startMin - prev.endMin;
      if (gap >= 0 && gap <= NEARBY_GAP_MIN && weeksOverlap(prev.weekRanges, curr.weekRanges)) {
        penalty += campusDistance(prev.campus, curr.campus);
      }
    }
  }
  return penalty;
}

// Ghép phòng và cơ sở theo vị trí trước khi bỏ dòng dã ngoại. Tuần hủy chỉ áp dụng cho thứ tương ứng.
export function parseScheduleSessions(scheduleText, weeks = "", meta = {}) {
  const weekRanges = parseWeekRanges(weeks);
  const cancelled = new Map();
  const notes =
    scheduleText
      ?.split(/Tuần\s+hủy\s*:/iu)
      .slice(1)
      .join(" ") || "";
  for (const m of notes.matchAll(/(T[2-7]|CN)\s*:\s*Hủy\s*([\d,\s–—-]+)/giu)) {
    const day = m[1].toUpperCase();
    cancelled.set(day, (cancelled.get(day) || []).concat(parseWeekRanges(m[2])));
  }

  const campusLines = Array.isArray(meta.campusLines) ? meta.campusLines : [];
  const roomLines = Array.isArray(meta.roomLines) ? meta.roomLines : [];
  const defaultCampus = meta.defaultCampus || "";

  const rawRecurring = (scheduleText || "").split(
    /Xem\s+Lịch\s+Học\s+Bổ\s+Sung|Lịch\s+(?:học\s+bù|bổ\s+sung|dã\s+ngoại)|Tuần\s+hủy/i
  )[0];
  const normalized = rawRecurring.replace(/\s+/g, " ").trim();
  const sessions = [];
  // Matches either a day marker (T2:, CN:) or a time range (17:45 -21:00)
  const tokenRegex = /(T[2-7]|CN)\s*:|(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/gi;

  let currentDayStr = "";
  let currentDay = 0;
  let slotIdx = 0;
  let m;
  while ((m = tokenRegex.exec(normalized)) !== null) {
    if (m[1]) {
      currentDayStr = m[1].toUpperCase();
      currentDay = currentDayStr === "CN" ? 8 : Number(currentDayStr.slice(1));
    } else if (currentDay > 0) {
      const idx = slotIdx++;
      const lineCampus = campusLines[idx] ?? "";
      const lineRoom = roomLines[idx] ?? "";
      const fieldTrip = FIELD_TRIP_RE.test(lineCampus) || FIELD_TRIP_RE.test(lineRoom);
      const startMin = Number(m[2]) * 60 + Number(m[3]);
      const endMin = Number(m[4]) * 60 + Number(m[5]);
      if (endMin > startMin) {
        const campus = lineCampus || (campusLines.length <= 1 ? defaultCampus : "");
        // Subtract only cancellations for this weekday, preserving all remaining intervals.
        const ranges = (cancelled.get(currentDayStr) || []).reduce(
          (active, [lo, hi]) =>
            active.flatMap(([a, b]) =>
              [
                [a, Math.min(b, lo - 1)],
                [Math.max(a, hi + 1), b],
              ].filter(([start, end]) => start <= end)
            ),
          weekRanges
        );
        if (weekRanges.length && !ranges.length) continue;
        // The catalog gives a weekday and time but no separate trip date.
        const target = fieldTrip ? meta.fieldTrips : sessions;
        target?.push({
          room: lineRoom || (roomLines.length === 1 ? roomLines[0] : ""),
          day: currentDay,
          ...(ranges.length ? { weekRanges: ranges } : {}),
          startMin,
          endMin,
          ...(campus ? { campus } : {}),
        });
      }
    }
  }
  // Some DTU rows repeat the same weekly slot; de-duplicate it before conflict checks.
  return sessions.filter(
    (session, index, all) =>
      all.findIndex(
        (item) =>
          item.day === session.day && item.startMin === session.startMin && item.endMin === session.endMin
      ) === index
  );
}

export function classAtSession(cls, session) {
  const single = (value) => (value?.includes(" / ") ? "" : value);
  return {
    ...cls,
    room: session.room || single(cls.room),
    campus: session.campus || single(cls.campus),
    weeks: session.weekRanges?.map(([a, b]) => (a === b ? String(a) : a + "--" + b)).join(", ") || cls.weeks,
  };
}

export function hasScheduleConflict(sessionsA, sessionsB) {
  for (const a of sessionsA) {
    const rangesA = sessionWeekRanges(a);
    for (const b of sessionsB) {
      if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
        const rangesB = sessionWeekRanges(b);
        if (!weeksOverlap(rangesA, rangesB)) continue;
        return true;
      }
    }
  }
  return false;
}

export function fieldTripNotices(combo = []) {
  const time = minutes => [Math.floor(minutes / 60), minutes % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
  return combo.flatMap(cls => (cls.fieldTrips || []).map(trip => {
    const conflicts = combo.filter(other => other !== cls && hasScheduleConflict([trip], other.sessions))
      .map(other => other.className);
    const day = trip.day === 8 ? "CN" : "T" + trip.day;
    const location = trip.room ? " tại " + trip.room : "";
    const warning = conflicts.length ? ", có thể trùng " + conflicts.join(", ") : "";
    return cls.className + " — Dã ngoại " + day + " " + time(trip.startMin) + "–" +
      time(trip.endMin) + location + ", cần xác nhận ngày" + warning;
  }));
}

function isOpenClass(cls) {
  // Unknown, zero, and negative counts are not confirmed available seats.
  if (!Number.isFinite(cls.slotsLeft) || cls.slotsLeft <= 0) return false;
  if (cls.regStatus && /(?:đã\s*hủy|ngưng|hết\s*hạn|đóng|khóa)/iu.test(cls.regStatus)) {
    return false;
  }
  if (cls.deployStatus && /(?:đã\s*hủy|ngưng|kết\s*thúc|đóng|khóa)/iu.test(cls.deployStatus)) {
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
    const key = cls.regCode
      ? `${cls.regCode}|${cls.type}`
      : `${cls.className}|${cls.type}|${cls.scheduleText}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// LEC có thể để trống mã đăng ký. Ghép đúng nhánh (AB + AB1) trước khi dùng mã lớp đi kèm.
function buildCourseOptions(courseResult, diagnostics) {
  const classes = courseResult.classes;
  const lectures = classes.filter((cls) => /^LEC$/i.test(cls.type));
  const companions = classes.filter((cls) =>
    /^(LAB|PRACTICE|PRAC|THỰC HÀNH|TH|SEM|DEM|DIS|CLC|EXP|STU|TUT|REC)$/i.test(cls.type)
  );
  if (lectures.length && companions.length) {
    const openCompanions = uniqueClasses(companions.filter(isOpenClass));
    const openLectures = uniqueClasses(lectures.filter(isOpenClass));
    const pairs = openLectures.flatMap((lecture) =>
      openCompanions
        .filter(
          (comp) =>
            sectionKey(comp.className) === sectionKey(lecture.className) &&
            !hasScheduleConflict(lecture.sessions || [], comp.sessions || [])
        )
        .map((comp) => [{ ...lecture, regCode: lecture.regCode || comp.regCode }, comp])
    );
    if (!pairs.length && diagnostics) {
      if (!openLectures.length) diagnostics.reason = "không có LEC còn mở và còn chỗ";
      else if (!openCompanions.length) diagnostics.reason = "không có lớp đi kèm còn mở và còn chỗ";
      else {
        const lecture = openLectures.find((l) =>
          openCompanions.some((c) => sectionKey(l.className) === sectionKey(c.className))
        );
        const companion =
          lecture && openCompanions.find((c) => sectionKey(lecture.className) === sectionKey(c.className));
        diagnostics.reason = lecture
          ? "các cặp cùng nhóm trùng giờ, ví dụ " + lecture.className + " và " + companion.className
          : "không có lớp đi kèm cùng nhóm với LEC còn chỗ";
      }
    }
    return pairs;
  }
  return uniqueClasses(classes.filter(isOpenClass)).map((cls) => [cls]);
}

// A backup must represent one complete registration, including its paired lecture.
export function registrationChoices(result) {
  return buildCourseOptions(result).flatMap((option) => {
    const code = option[0].regCode;
    if (!code || option.some((cls) => cls.regCode !== code)) return [];
    return [
      {
        code,
        subject: result.courseCode,
        label: option.map((cls) => cls.className).join(" + "),
        slots: Math.min(...option.map((cls) => cls.slotsLeft)),
        sessions: option.every((cls) => cls.sessions?.length) ? option.flatMap((cls) => cls.sessions) : [],
      },
    ];
  });
}

function scheduleKey(sessions) {
  return sessions
    .map((s) => {
      const ranges = sessionWeekRanges(s);
      const weekPart = ranges.length ? ranges.map(([a, b]) => `${a}-${b}`).join(",") : "";
      return `${s.day}:${s.startMin}-${s.endMin}@${weekPart}`;
    })
    .sort()
    .join("|");
}

function optionCampusKey(option) {
  return option
    .flatMap((cls) =>
      cls.sessions.map(
        (s) => scheduleKey([s]) + ":" + (classifyCampus(s.campus || cls.campus || "")?.id || "")
      )
    )
    .sort()
    .join("|");
}

function isRegistrableOption(option) {
  const code = option[0]?.regCode;
  return !!code && option.every((c) => c.regCode === code);
}

export function sameSchedule(a, b) {
  return !!a?.length && !!b?.length && scheduleKey(a) === scheduleKey(b);
}

export function allowedBackup(item, choice, queue) {
  if (!choice || choice.code === item.code) return false;
  if (choice.sameTime) {
    const subjectOk = (!item.subject && !choice.subject) || sameSubject(choice.subject, item.subject);
    return (
      subjectOk &&
      !!item.fromTxt &&
      queue.every(
        (other) =>
          other === item ||
          (other.code !== choice.code &&
            !sameSubject(other.subject, choice.subject) &&
            (other.fromTxt || !!other.sessions?.length))
      )
    );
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

// Equivalent options occupy the same time. Keep the best complete registration for search,
// while preserving same-time alternatives at different campuses for nearby-campus optimization.
function scheduleOptions(course) {
  const rawOptions = buildCourseOptions(course);
  const filtered = rawOptions.filter((o) => isRegistrableOption(o) && o.every((c) => c.sessions?.length));
  const byTimeCampus = new Map();
  for (const option of filtered) {
    const key = scheduleKey(option.flatMap((c) => c.sessions)) + "#" + optionCampusKey(option);
    const slots = Math.min(...option.map((c) => c.slotsLeft));
    if (!byTimeCampus.has(key) || slots > byTimeCampus.get(key).slots) {
      byTimeCampus.set(key, { option, slots });
    }
  }
  const allByCampus = [...byTimeCampus.values()].map((entry) => entry.option);

  // Deduplicate by time for fast backtracking search, keeping the highest-slot representative.
  const bestByTime = new Map();
  for (const option of allByCampus) {
    const key = scheduleKey(option.flatMap((c) => c.sessions));
    const slots = Math.min(...option.map((c) => c.slotsLeft));
    if (!bestByTime.has(key) || slots > bestByTime.get(key).slots) {
      bestByTime.set(key, { option, slots });
    }
  }
  return {
    searchOptions: [...bestByTime.values()].map((entry) => entry.option).sort(compareOptions),
    allOptions: allByCampus.sort(compareOptions),
  };
}

// Rank complete registrations, not individual LEC/LAB rows. Keep scarce
// options available for backtracking when safer ones conflict.
function seatTier(option) {
  const seats = Math.min(...option.map(c => c.slotsLeft));
  return seats <= 3 ? seats : seats <= 5 ? 4 : seats <= 10 ? 5 : 6;
}

function compareOptions(a, b) {
  const tierDiff = seatTier(b) - seatTier(a);
  if (tierDiff) return tierDiff;
  const earliest = (option) =>
    option
      .flatMap((cls) => cls.sessions || [])
      .reduce(
        (best, s) =>
          s.day < best[0] || (s.day === best[0] && s.startMin < best[1]) ? [s.day, s.startMin] : best,
        [8, 24 * 60]
      );
  const ra = earliest(a),
    rb = earliest(b);
  return ra[0] - rb[0] || ra[1] - rb[1];
}

function fetchCatalog(url) {
  return fetch(url, { signal: AbortSignal.timeout(12000) });
}

export async function fetchCourseYears() {
  const res = await fetchCatalog(`${COURSES_BASE}/ajax/LoadNamHoc.aspx?namhocname=cboNamHoc1`);
  if (!res.ok) throw new Error(`Không tải được danh sách năm học (HTTP ${res.status})`);
  const doc = parseHtml(await res.text());
  return Array.from(doc.querySelectorAll("select option"))
    .map((opt) => ({ id: opt.value, label: cleanText(opt.textContent) }))
    .filter((o) => o.id && o.id !== "0");
}

export async function fetchCourseSemesters(yearId) {
  const res = await fetchCatalog(`${COURSES_BASE}/ajax/LoadHocKy.aspx?namhoc=${encodeURIComponent(yearId)}`);
  if (!res.ok) throw new Error(`Không tải được danh sách học kỳ (HTTP ${res.status})`);
  const doc = parseHtml(await res.text());
  return Array.from(doc.querySelectorAll("select option"))
    .map((opt) => ({ id: opt.value, label: cleanText(opt.textContent) }))
    .filter((o) => o.id && o.id !== "0");
}

export function parseCredits(value) {
  // CS 464: "3 (2 LEC + 1 LAB)", "3 tín chỉ", "3 ĐVHT" — the leading number is already the course total.
  const match = cleanText(value).match(/^(\d+(?:[.,]\d+)?)(?:\s*\([^)]*\))?(?:\s*(?:tín\s*chỉ|tc|đvht))?$/iu);
  return match ? Number(match[1].replace(",", ".")) : null;
}

export async function fetchClassesForCourse(rawCourseCode, semesterId) {
  const { discipline, keyword1, display } = splitCourseCode(rawCourseCode);
  if (!discipline) {
    throw new Error(`Mã môn không hợp lệ: "${rawCourseCode}"`);
  }

  const searchUrl = `${COURSES_BASE}/CourseResultSearch.aspx?discipline=${encodeURIComponent(
    discipline
  )}&keyword1=${encodeURIComponent(keyword1)}&hocky=${encodeURIComponent(semesterId)}&t=${Date.now()}`;

  const searchRes = await fetchCatalog(searchUrl);
  if (!searchRes.ok) {
    throw new Error(`Tìm kiếm môn ${display} lỗi (HTTP ${searchRes.status})`);
  }
  const searchDoc = parseHtml(await searchRes.text());
  const { courseId, courseName } = findCourseInfo(searchDoc, discipline, keyword1);
  if (!courseId) {
    return { courseCode: display, courseFound: false, classes: [] };
  }
  const classUrl = `${COURSES_BASE}/CourseClassResult.aspx?courseid=${courseId}&semesterid=${encodeURIComponent(
    semesterId
  )}&timespan=${encodeURIComponent(semesterId)}`;

  const classRes = await fetchCatalog(classUrl);
  if (!classRes.ok) {
    throw new Error(`Lấy danh sách lớp ${display} lỗi (HTTP ${classRes.status})`);
  }

  const classDoc = parseHtml(await classRes.text());
  const label = [...classDoc.querySelectorAll("span.title")].find((el) =>
    /Số\s+ĐVHT\s*:/iu.test(el.textContent)
  );
  const credits = parseCredits(label?.closest("td")?.nextElementSibling?.textContent);
  const rows = findClassRows(classDoc);

  const classes = [];
  for (const row of rows) {
    const cells = row.querySelectorAll("td");
    // Require the schedule and registration columns; extra trailing columns are optional.
    if (cells.length < 7) continue;

    const className = cleanText(cells[0].textContent);
    const regCode = extractRegistrationCode(row, cells, display);
    const type = cleanText(cells[2].textContent);
    const slotsRaw = cleanText(cells[3].textContent);
    const slotsLeft = parseSlotCount(slotsRaw);
    const weeks = extractCellLines(cells[5]).join(", ");
    const scheduleText = extractCellLines(cells[6]).join(" ");
    const roomLines = extractCellLines(cells[7]);
    const campusLines = extractCellLines(cells[8]);
    const room = [...new Set(roomLines)].join(" / ");
    const campus = [...new Set(campusLines)].join(" / ");
    const lecturer = cleanText(cells[9]?.textContent);
    const regStatus = cleanText(cells[10]?.textContent);
    const deployStatus = cleanText(cells[11]?.textContent);

    const fieldTrips = [];
    classes.push({
      courseCode: display,
      courseName,
      className,
      regCode,
      type,
      // null means the site returned an unrecognized value; do not misreport it as full.
      slotsLeft,
      weeks,
      scheduleText,
      sessions: parseScheduleSessions(scheduleText, weeks, {
        fieldTrips,
        campusLines,
        roomLines,
        defaultCampus: campusLines.find((c) => !FIELD_TRIP_RE.test(c)) || campus,
      }),
      fieldTrips,
      room,
      campus,
      lecturer,
      regStatus,
      deployStatus,
    });
  }

  return { courseCode: display, courseFound: true, credits, classes };
}

const SUMMER_CREDIT_LIMIT = 11;

export function isSummerSemester(semesterLabel = "") {
  return /\b(?:he|summer)\b/i.test(normalizeVietnamese(semesterLabel));
}

const creditLimit = (hasPE, { isSummer, overload }) =>
  isSummer ? SUMMER_CREDIT_LIMIT : (hasPE ? 20 : 19) + (overload ? 3 : 0);

function isPhysicalEducation(course) {
  const code = subjectKey(course.courseCode);
  return course.credits === 1 && /^ES\d+$/.test(code) && code !== "ES100";
}

export function creditSummary(courses, options = {}) {
  const unique = [...new Map(courses.map((c) => [subjectKey(c.courseCode), c])).values()];
  const peCount = unique.filter(isPhysicalEducation).length;
  return {
    total: unique.reduce((sum, c) => sum + c.credits, 0),
    peCount,
    limit: creditLimit(peCount === 1, options),
  };
}

export function overloadNotes(combo, { overload, isSummer } = {}) {
  const tags = new Map();
  const tag = cls => tags.get(subjectKey(cls.courseCode)) || "";
  if (!overload || isSummer) return { tag, summary: "" };

  const { total, limit, peCount } = creditSummary(combo);
  const extra = Math.max(0, total - limit);
  const names = [];
  let remaining = limit - peCount;
  const unique = new Map(combo.map(c => [subjectKey(c.courseCode), c]));
  for (const [key, c] of unique) {
    if (isPhysicalEducation(c)) continue;
    const used = Math.max(0, c.credits - remaining);
    remaining = Math.max(0, remaining - c.credits);
    if (used) {
      tags.set(key, " [Học vượt +" + used + " TC]");
      names.push(c.courseCode + " (+" + used + " TC)");
    }
  }
  const summary = "Học vượt: " + extra + "/3 TC" +
    (extra ? " · Gợi ý theo thứ tự nhập: " + names.join(", ") : " · Chưa vượt mức thường");
  return { tag, summary };
}

function canAddCourse(pool, total, hasPE, options) {
  return !(hasPE && pool.pe) && total + pool.credits <= creditLimit(hasPE || pool.pe, options);
}

function optimizeCampusProximity(best, pools) {
  if (!best.length) return best;
  const poolByKey = new Map(pools.map((p) => [subjectKey(p.courseCode) || p.courseCode, p]));
  // Group chosen classes by subject so paired LEC+LAB stay together during swaps.
  const selected = [];
  const indexByKey = new Map();
  for (const cls of best) {
    const key = subjectKey(cls.courseCode) || cls.courseCode;
    if (!indexByKey.has(key)) {
      indexByKey.set(key, selected.length);
      selected.push({ key, classes: [] });
    }
    selected[indexByKey.get(key)].classes.push(cls);
  }

  const flatten = () => selected.flatMap((entry) => entry.classes);
  let currentPenalty = campusProximityPenalty(flatten());
  if (currentPenalty === 0) return best;

  const optionMinSlots = (classes) => Math.min(...classes.map((c) => c.slotsLeft ?? 0));

  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (let idx = 0; idx < selected.length; idx++) {
      const entry = selected[idx];
      const pool = poolByKey.get(entry.key);
      if (!pool || pool.allOptions.length <= 1) continue;

      const currentSessions = entry.classes.flatMap((c) => c.sessions || []);

      let bestChoice = null;
      let bestPenalty = currentPenalty;
      let bestSlots = optionMinSlots(entry.classes);

      for (const candidate of pool.allOptions) {
        if (seatTier(candidate.classes) < seatTier(entry.classes)) continue;
        // Identical weekdays, hours and weeks preserve all existing conflict checks.
        if (!sameSchedule(currentSessions, candidate.sessions)) continue;

        const saved = entry.classes;
        entry.classes = candidate.classes;
        const penalty = campusProximityPenalty(flatten());
        entry.classes = saved;

        const candSlots = optionMinSlots(candidate.classes);
        const strictlyCloser = penalty < bestPenalty;
        if (strictlyCloser || (penalty === bestPenalty && bestChoice && candSlots > bestSlots)) {
          bestChoice = candidate.classes;
          bestPenalty = penalty;
          bestSlots = candSlots;
        }
      }

      if (bestChoice && bestPenalty < currentPenalty) {
        entry.classes = bestChoice;
        currentPenalty = bestPenalty;
        improved = true;
        if (currentPenalty === 0) return flatten();
      }
    }
    if (!improved) break;
  }
  return flatten();
}

function maxReachableCredits(pools, options) {
  const regSize = creditLimit(false, options);
  const peSize = creditLimit(true, options);
  const canReg = new Uint8Array(regSize + 1);
  const canPE = new Uint8Array(peSize + 1);
  canReg[0] = 1;

  for (const pool of pools) {
    if (!pool.options.length) continue;
    const step = pool.credits;
    if (pool.pe) {
      for (let c = peSize; c >= step; c--) {
        if (c - step <= regSize && canReg[c - step]) canPE[c] = 1;
      }
    } else {
      for (let c = peSize; c >= step; c--) {
        if (canPE[c - step]) canPE[c] = 1;
      }
      for (let c = regSize; c >= step; c--) {
        if (canReg[c - step]) canReg[c] = 1;
      }
    }
  }

  for (let c = peSize; c >= 0; c--) {
    if (canPE[c] || (c <= regSize && canReg[c])) return c;
  }
  return 0;
}

export function findValidSchedules(courseResults, options = {}) {
  const bySubject = new Map();
  for (const course of courseResults) {
    const key = subjectKey(course.courseCode) || course.courseCode;
    const existing = bySubject.get(key);
    if (existing) {
      existing.classes.push(...course.classes);
      if (course.courseFound) {
        existing.courseFound = true;
        existing.credits ??= course.credits;
      }
    }
    else bySubject.set(key, { ...course, classes: [...course.classes] });
  }
  courseResults = [...bySubject.values()];
  const wrapOption = (course) => (classes) => {
    const sessions = classes.flatMap((cls) => cls.sessions || []);
    return {
      classes: classes.map((cls) => ({ ...cls, credits: course.credits })),
      sessions,
    };
  };
  const pools = courseResults.map((course, index) => {
    const validCredits = Number.isInteger(course.credits) && course.credits >= 1 && course.credits <= 4;
    const { searchOptions, allOptions } = validCredits
      ? scheduleOptions(course)
      : { searchOptions: [], allOptions: [] };
    const wrap = wrapOption(course);
    return {
      index,
      courseCode: course.courseCode,
      credits: course.credits,
      pe: isPhysicalEducation(course),
      options: searchOptions.map(wrap),
      allOptions: allOptions.map(wrap),
    };
  });
  let best = [];

  let bestCredits = 0,
    nodes = 0,
    truncated = false;

  function stop() {
    if (++nodes > 60000) truncated = true;
    return truncated;
  }

  // Assign sections only after choosing subjects. Try the most constrained subject first.
  function fit(remaining, occupied, picked) {
    if (!remaining.length)
      return picked
        .slice()
        .sort((a, b) => a.index - b.index)
        .flatMap((x) => x.classes);
    if (stop()) return null;
    let first;
    for (const pool of remaining) {
      const options = pool.options.filter((o) => !hasScheduleConflict(occupied, o.sessions));
      if (!options.length) return null;
      if (!first || options.length < first.options.length) first = { pool, options };
    }
    const rest = remaining.filter((p) => p !== first.pool);
    for (const o of first.options) {
      const hit = fit(
        rest,
        occupied.concat(o.sessions),
        picked.concat({ index: first.pool.index, classes: o.classes })
      );
      if (hit || truncated) return hit;
    }
    return null;
  }

  // Keep a feasible partial solution even when the search budget is exhausted.
  function search(window, i, total, pe, goal, current) {
    const { available, suffix } = window;
    if (total > bestCredits) {
      bestCredits = total;
      best = current;
    }
    if (total === goal) {
      best = current;
      return true;
    }
    if (i >= available.length || total + suffix[i] < goal || stop()) return false;
    const pool = available[i];
    if (pool.options.length && total + pool.credits <= goal && canAddCourse(pool, total, pe, options)) {
      selected.push(pool);
      const hit = fit(selected, [], []);
      if (hit && search(window, i + 1, total + pool.credits, pe || pool.pe, goal, hit)) return true;
      selected.pop();
    }
    return !truncated && search(window, i + 1, total, pe, goal, current);
  }
  // At each credit target, try all weekday subject sets before opening the weekend.
  const windows = [6, 7, 8].map(lastDay => {
    const available = pools.map(pool => ({
      ...pool,
      options: pool.options.filter(o => o.sessions.every(s => s.day <= lastDay)),
    }));
    const suffix = Array(available.length + 1).fill(0);
    for (let i = available.length - 1; i >= 0; i--) {
      const pool = available[i];
      suffix[i] = suffix[i + 1] + (pool.options.length ? pool.credits : 0);
    }
    const changed = lastDay === 6 || available.some(pool =>
      pool.options.some(option => option.sessions.some(s => s.day === lastDay))
    );
    return { available, suffix, changed, max: maxReachableCredits(available, options) };
  });
  const selected = [];
  goals: for (let goal = windows[2].max; goal > 0 && goal >= bestCredits && !truncated; goal--) {
    for (const window of windows) {
      if (!window.changed || goal > window.max) continue;
      if (search(window, 0, 0, false, goal, []) || truncated) break goals;
    }
  }
  best = optimizeCampusProximity(best, pools);
  const selectedCourses = new Set(best.map((cls) => cls.courseCode));

  const exclusions = pools
    .filter((p) => !selectedCourses.has(p.courseCode))
    .map((pool) => ({
      courseCode: pool.courseCode,
      reason: explainExclusion(courseResults[pool.index], pool, best, options, truncated),
    }));
  const emptyCourses = exclusions.map((row) => row.courseCode);
  return { combinations: best.length ? [best] : [], emptyCourses, truncated, exclusions };
}

function explainExclusion(course, pool, combo, options, truncated) {
  if (!course.classes.length)
    return course.courseFound === false ? "không tìm thấy môn" : "không tìm thấy lớp";
  if (!Number.isInteger(course.credits) || course.credits < 1 || course.credits > 4)
    return "cần kiểm tra số tín chỉ";
  if (!pool.options.length) {
    if (course.classes.every((c) => c.slotsLeft === 0)) return "tất cả lớp đã hết chỗ";
    if (!course.classes.some(isOpenClass)) return "không xác nhận được lớp còn mở và còn chỗ";
    const diagnostics = {};
    const options = buildCourseOptions(course, diagnostics);
    if (!options.length) return diagnostics.reason || "không có lớp hợp lệ";
    if (!options.some(isRegistrableOption)) return "thiếu hoặc không khớp mã đăng ký";
    return "thiếu giờ học hoặc không còn buổi học hợp lệ";
  }
  const next = creditSummary([...combo, course], options);
  if (next.peCount > 1) return "chỉ xếp tối đa một môn thể dục";
  if (next.total > next.limit) return "thêm vào sẽ vượt " + next.limit + " tín chỉ";
  let example;
  for (const option of pool.options) {
    const hit = option.classes.find((c) =>
      combo.some((other) => hasScheduleConflict(c.sessions, other.sessions))
    );
    if (!hit) return truncated ? "đã chạm giới hạn tìm kiếm" : "chưa chọn trong phương án này";
    if (!example) {
      const other = combo.find((c) => hasScheduleConflict(hit.sessions, c.sessions));
      example = hit.className + " [" + hit.type + "] trùng " + other.className + " [" + other.type + "]";
    }
  }
  return "mọi phương án hợp lệ đều trùng lịch đã chọn, ví dụ " + example;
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
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const data = lines.filter((line) => !line.startsWith("#"));
  if (!lines.some((line) => /^#\s*DTU-REG/i.test(line) || (!line.startsWith("#") && /[|@]/.test(line)))) {
    if (data.some((line) => /(?:^|[,;])\s*[A-Z]+-?\s+\d+[A-Z0-9]*(?=\s*[,;]|$)/i.test(line))) {
      throw new Error("Đây là danh sách mã môn. Hãy nhập ở tab Tiện ích để xếp lịch.");
    }
    return null;
  }
  const headerLine = lines.find((line) => /^#\s*DTU-REG\//i.test(line));
  const header = headerLine?.match(/^# DTU-REG\/([12]) (\d+) (\d+)$/);
  if (!data.length || lines.filter((line) => /^#\s*DTU-REG/i.test(line)).length !== Number(!!header)) {
    throw new Error("Tệp đăng ký thiếu tiêu đề hoặc dữ liệu hợp lệ.");
  }
  const term = header ? { year: header[2], semester: header[3] } : null;
  const backupMap = new Map();
  for (const line of lines) {
    const bm = line.match(
      /^#\s*Backup:\s*([A-Z0-9._-]+)\s*->\s*([A-Z0-9._-]{9,})\s*@([1-9]\d*)\s*\|\s*(.+)$/i
    );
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

  const seen = new Set(),
    subjects = new Set();
  const rows = data.map((line) => {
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
      ? [
          {
            code: backupInfo.code,
            subject,
            label: backupInfo.label,
            slots: backupInfo.slots,
            sessions: [],
            sameTime: backupInfo.sameTime,
          },
        ]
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
      .filter((choice) => {
        if (choice.code === item.code) return false;
        const reason =
          choice.slots <= item.slots
            ? `số chỗ không vượt quá ${item.slots}`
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
      const others = courseResult.classes.filter((c) => c.regCode && c.regCode !== item.code);
      if (others.some((c) => c.slotsLeft === 0)) rejected.add("có lớp đã hết chỗ");
      reasons.set(
        item.code,
        [...rejected].join("; ") ||
          (others.length
            ? "không có phương án đăng ký hợp lệ từ các lớp còn lại"
            : "không tìm thấy mã đăng ký khác")
      );
    }
  }

  return backups;
}

// Xuất file .xlsx đồng bộ với UI bảng tọa độ XY: cột A là khung giờ (Y), các cột sau là Thứ (X),
// nội dung từng ô trình bày giống card lịch học của app nhà trường; mã ĐK và số slot còn ghi ở phần ghi chú dưới bảng.
export function buildExcelExport(combinations, backups = new Map(), options = {}) {
  const { notices = [] } = options;
  const escapeXml = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  const dayNames = { 2: "Thứ 2", 3: "Thứ 3", 4: "Thứ 4", 5: "Thứ 5", 6: "Thứ 6", 7: "Thứ 7", 8: "Chủ nhật" };
  const formatMin = (totalMin) =>
    `${String(Math.floor(totalMin / 60)).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
  const formatClassCell = (c) =>
    [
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
  for (const c of combo) {
    for (const s of c.sessions) {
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
      cellMap.get(cellKey).push(formatClassCell(classAtSession(c, s)));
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

  if (tableRows.length === 1) {
    tableRows.push(["Trống", "Không có lớp nào được xếp.", ...activeDays.slice(1).map(() => "")]);
  }

  const noteRows = [];
  if (combo.length) {
    noteRows.push([]);
    const { total, limit } = creditSummary(combo, options);
    noteRows.push([`Tổng tín chỉ: ${total}/${limit}`]);
    const plan = registrationPlan(combo);
    const notes = overloadNotes(combo, options);
    if (notes.summary) noteRows.push([notes.summary]);
    const printedBackups = new Set();
    for (const c of combo) {
      const slotsText = c.slotsLeft != null ? `còn ${c.slotsLeft} slot` : "không rõ slot";
      const regText = c.regCode ? `Mã ĐK: ${c.regCode}` : "chưa có mã ĐK";
      const typeText = c.type ? ` [${c.type}]` : "";
      const index = plan.findIndex((row) => row.code === c.regCode);
      const priority = index < 0 ? "" : " | Ưu tiên " + (index + 1) + " (@" + plan[index].slots + ")";
      noteRows.push([`${c.className}${typeText}${notes.tag(c)}: ${slotsText} | ${regText}` + priority]);

      const backup = c.regCode ? backups.get(c.regCode) : null;
      if (backup && !printedBackups.has(c.regCode)) {
        printedBackups.add(c.regCode);
        const sameTag = backup.sameTime ? " (cùng giờ)" : "";
        noteRows.push([
          `  ↳ Backup${sameTag}: ${backup.label} | còn ${backup.slots} slot | Mã ĐK: ${backup.code}`,
        ]);
      }
    }
  }

  for (const notice of [...fieldTripNotices(combinations[0]), ...notices]) noteRows.push([notice]);
  const allRows = [...tableRows, ...noteRows];
  const colLetter = (index) => {
    let column = "",
      n = index + 1;
    while (n) {
      const digit = (n - 1) % 26;
      column = String.fromCharCode(65 + digit) + column;
      n = Math.floor((n - 1) / 26);
    }
    return column;
  };

  const columnWidths = headers.map((_, col) => {
    const maxLine = Math.max(
      col === 0 ? 16 : 28,
      ...tableRows.flatMap((row) =>
        String(row[col] ?? "")
          .split("\n")
          .map((line) => [...line].length + 3)
      )
    );
    return Math.min(44, maxLine);
  });
  const cols = columnWidths
    .map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`)
    .join("");

  const cell = (value, ref, styleIdx) =>
    `<c r="${ref}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;

  const sheetRows = allRows
    .map((row, ri) => {
      const number = ri + 1;
      const isTableRow = ri < tableRows.length;
      const maxLines = Math.max(1, ...row.map((v) => String(v ?? "").split("\n").length));
      const rowHeight = ri === 0 ? 26 : isTableRow ? Math.max(24, maxLines * 15 + 10) : 20;
      const cells = row
        .map((value, ci) => {
          if (!isTableRow) {
            const noteStyle = ri === tableRows.length + 1 ? 4 : 0;
            return cell(value, `${colLetter(ci)}${number}`, noteStyle);
          }
          const styleIdx = ri === 0 ? 1 : ci === 0 ? 2 : 3;
          return cell(value, `${colLetter(ci)}${number}`, styleIdx);
        })
        .join("");
      return `<row r="${number}" ht="${rowHeight}" customHeight="1">${cells}</row>`;
    })
    .join("");

  const lastColumn = colLetter(headers.length - 1);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${lastColumn}${allRows.length}"/><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;
  const borderXml = `<border><left style="thin"><color rgb="FFD1D5DB"/></left><right style="thin"><color rgb="FFD1D5DB"/></right><top style="thin"><color rgb="FFD1D5DB"/></top><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FF0F172A"/><sz val="11"/><name val="Aptos"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF245A81"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${borderXml}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`;

  const files = [
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Lịch học" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", stylesXml],
    ["xl/worksheets/sheet1.xml", sheet],
  ];
  return createStoredZip(files);
}

export async function buildScheduleBundle(combinations, txt, backups = new Map(), options = {}) {
  const bytes = await buildExcelExport(combinations, backups, options).arrayBuffer();
  return createStoredZip(
    [
      ["lich_hoc_dtu.xlsx", new Uint8Array(bytes)],
      ["dang_ky_dtu.txt", txt],
    ],
    "application/zip"
  );
}

function createStoredZip(files, type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
  const encoder = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };
  const u16 = (arr, value) => {
    arr.push(value & 0xff, (value >>> 8) & 0xff);
  };
  const u32 = (arr, value) => {
    u16(arr, value & 0xffff);
    u16(arr, value >>> 16);
  };
  const locals = [],
    centrals = [];
  let offset = 0;
  for (const [path, content] of files) {
    const name = encoder.encode(path),
      data = typeof content === "string" ? encoder.encode(content) : content;
    const crc = crc32(data),
      local = [];
    u32(local, 0x04034b50);
    u16(local, 20);
    u16(local, 0);
    u16(local, 0);
    u16(local, 0);
    u16(local, 0);
    u32(local, crc);
    u32(local, data.length);
    u32(local, data.length);
    u16(local, name.length);
    u16(local, 0);
    locals.push(new Uint8Array(local), name, data);
    const central = [];
    u32(central, 0x02014b50);
    u16(central, 20);
    u16(central, 20);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, crc);
    u32(central, data.length);
    u32(central, data.length);
    u16(central, name.length);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, 0);
    u32(central, offset);
    centrals.push(new Uint8Array([...central, ...name]));
    offset += local.length + name.length + data.length;
  }
  const centralSize = centrals.reduce((sum, bytes) => sum + bytes.length, 0),
    end = [];
  u32(end, 0x06054b50);
  u16(end, 0);
  u16(end, 0);
  u16(end, files.length);
  u16(end, files.length);
  u32(end, centralSize);
  u32(end, offset);
  u16(end, 0);
  return new Blob([...locals, ...centrals, new Uint8Array(end)], { type });
}
