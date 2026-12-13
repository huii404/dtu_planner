import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseWeekRanges,
  parseScheduleSessions,
  hasScheduleConflict,
  parseCredits,
  isSummerSemester,
  creditSummary,
  classifyCampus,
  campusDistance,
  campusProximityPenalty,
  findValidSchedules,
  registrationPlan,
} from "../helper/courseSearch.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makeClass({
  courseCode,
  className,
  regCode,
  type = "LEC",
  slotsLeft = 20,
  weeks = "21--30",
  scheduleText,
  campus = "Hòa Khánh Nam - Tòa Nhà C",
  campusLines,
  roomLines,
  regStatus = "Còn Hạn Đăng Ký",
  deployStatus = "Lớp Học Chưa Bắt Đầu",
}) {
  return {
    courseCode,
    courseName: courseCode,
    className,
    regCode,
    type,
    slotsLeft,
    weeks,
    scheduleText,
    campus,
    regStatus,
    deployStatus,
    sessions: parseScheduleSessions(scheduleText, weeks, {
      campusLines: campusLines ?? (campus ? [campus] : []),
      roomLines: roomLines ?? [],
      defaultCampus: campus,
    }),
  };
}

test("1. Lọc buổi Dã Ngoại (dữ liệu thật POS 351 B/D/F) không gây trùng lịch ảo", () => {
  // Mô phỏng chính xác POS 351 B trên courses.duytan.edu.vn (4_thong_tin.png)
  const pos351B = makeClass({
    courseCode: "POS 351",
    className: "POS 351 B",
    regCode: "POS351202602001",
    weeks: "21--30",
    scheduleText: "T2: 17:45 -21:00\n13:00 -16:15\nTuần hủy:\nT2: Hủy 26, 27, 28",
    roomLines: ["504", "Bảo tàng Hoàng Sa (Thọ Quang - Sơn Trà)"],
    campusLines: ["Hòa Khánh Nam - Tòa Nhà C", "Dã Ngoại"],
    campus: "Hòa Khánh Nam - Tòa Nhà C / Dã Ngoại",
  });

  assert.equal(pos351B.sessions.length, 1);
  assert.equal(pos351B.sessions[0].day, 2);
  assert.equal(pos351B.sessions[0].startMin, 17 * 60 + 45);
  assert.equal(pos351B.sessions[0].endMin, 21 * 60);

  // Môn học chiều Thứ 2 (13:00-16:15) KHÔNG được trùng với POS 351 B
  const afternoonClass = makeClass({
    courseCode: "ENG 337",
    className: "ENG 337 A",
    regCode: "ENG337202602001",
    weeks: "21--30",
    scheduleText: "T2: 13:00 - 16:15",
  });
  assert.equal(hasScheduleConflict(pos351B.sessions, afternoonClass.sessions), false);

  // Mô phỏng POS 351 D có 3 dòng: T3 học chính, T3 Dã Ngoại, T6 học chính
  const pos351D = makeClass({
    courseCode: "POS 351",
    className: "POS 351 D",
    regCode: "POS351202602002",
    weeks: "25--30",
    scheduleText: "T3: 13:00 -16:15\n13:00 -16:15\nT6: 13:00 -16:15\nTuần hủy:\nT3: Hủy 26, 27, 30",
    roomLines: ["501", "Bảo tàng Hoàng Sa", "501"],
    campusLines: ["Hòa Khánh Nam - Tòa Nhà C", "Dã Ngoại", "Hòa Khánh Nam - Tòa Nhà C"],
  });
  assert.equal(pos351D.sessions.length, 2);
  assert.deepEqual(
    pos351D.sessions.map((s) => s.day),
    [3, 6]
  );
});

test("2. Phân tích nhiều khoảng tuần (multi-range weeks) và kiểm tra giao tuần", () => {
  assert.deepEqual(parseWeekRanges("21--30"), [[21, 30]]);
  assert.deepEqual(parseWeekRanges("21--25, 27--30"), [
    [21, 25],
    [27, 30],
  ]);
  assert.deepEqual(parseWeekRanges("26"), [[26, 26]]);

  const s1 = parseScheduleSessions("T2: 07:00 - 09:00", "21--25, 27--30");
  const sWeek26 = parseScheduleSessions("T2: 07:00 - 09:00", "26");
  const sWeek28 = parseScheduleSessions("T2: 07:00 - 09:00", "28--30");

  assert.equal(hasScheduleConflict(s1, sWeek26), false);
  assert.equal(hasScheduleConflict(s1, sWeek28), true);
});

test("3. parseCredits hỗ trợ định dạng DTU mở rộng", () => {
  assert.equal(parseCredits("3"), 3);
  assert.equal(parseCredits("3 (2 LEC + 1 LAB)"), 3);
  assert.equal(parseCredits("3 tín chỉ"), 3);
  assert.equal(parseCredits("2 ĐVHT"), 2);
  assert.equal(parseCredits("3 (2 LEC + 1 LAB) tín chỉ"), 3);
  assert.equal(parseCredits("1,5"), 1.5);
  assert.equal(parseCredits("không rõ"), null);
});

test("4. Loại lớp bị hủy ở cột Tình trạng Triển khai (cells[11])", () => {
  const course = {
    courseCode: "POS 151",
    credits: 2,
    classes: [
      makeClass({
        courseCode: "POS 151",
        className: "POS 151 AA",
        regCode: "POS151202602001",
        scheduleText: "T2: 07:00 - 09:00",
        deployStatus: "Lớp Học Đã Hủy",
      }),
      makeClass({
        courseCode: "POS 151",
        className: "POS 151 AB",
        regCode: "POS151202602002",
        scheduleText: "T2: 09:15 - 11:00",
        deployStatus: "Lớp Học Chưa Bắt Đầu",
      }),
    ],
  };

  const { combinations } = findValidSchedules([course]);
  assert.equal(combinations.length, 1);
  assert.equal(combinations[0][0].className, "POS 151 AB");
});

test("5. Ghép cặp LEC + SEM / DEM / LAB theo sectionKey (VD: AB + AB1) và tránh chọn lớp thiếu regCode", () => {
  const course = {
    courseCode: "CS 464",
    credits: 3,
    classes: [
      // Nhánh AA có LEC nhưng không có SEM/LAB mở -> không có regCode
      makeClass({
        courseCode: "CS 464",
        className: "CS 464 AA",
        regCode: "",
        type: "LEC",
        scheduleText: "T2: 07:00 - 09:00",
      }),
      // Nhánh AB có đủ cặp LEC + SEM
      makeClass({
        courseCode: "CS 464",
        className: "CS 464 AB",
        regCode: "",
        type: "LEC",
        scheduleText: "T3: 07:00 - 09:00",
      }),
      makeClass({
        courseCode: "CS 464",
        className: "CS 464 AB1",
        regCode: "CS464202602009",
        type: "SEM",
        scheduleText: "T5: 07:00 - 09:00",
      }),
    ],
  };

  const { combinations } = findValidSchedules([course]);
  assert.equal(combinations.length, 1);
  assert.equal(combinations[0].length, 2);
  assert.deepEqual(
    combinations[0].map((c) => c.className),
    ["CS 464 AB", "CS 464 AB1"]
  );
  assert.equal(combinations[0][0].regCode, "CS464202602009");
  assert.equal(registrationPlan(combinations[0]).length, 1);
});

test("6. Hạn mức tín chỉ: Kỳ chính (19 / 20 có GDTC) và Kỳ hè (tối đa 11 TC)", () => {
  assert.equal(isSummerSemester("Học Kỳ Hè"), true);
  assert.equal(isSummerSemester("Học kỳ Hè 2026"), true);
  assert.equal(isSummerSemester("Học Kỳ I"), false);
  assert.equal(isSummerSemester("Học Kỳ II"), false);

  const courses = [
    {
      courseCode: "CS 101",
      credits: 4,
      classes: [
        makeClass({
          courseCode: "CS 101",
          className: "CS 101 A",
          regCode: "CS101202603001",
          scheduleText: "T2: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "CS 102",
      credits: 4,
      classes: [
        makeClass({
          courseCode: "CS 102",
          className: "CS 102 A",
          regCode: "CS102202603001",
          scheduleText: "T3: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "CS 103",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "CS 103",
          className: "CS 103 A",
          regCode: "CS103202603001",
          scheduleText: "T4: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "ES 101",
      credits: 1,
      classes: [
        makeClass({
          courseCode: "ES 101",
          className: "ES 101 A",
          regCode: "ES101202603001",
          scheduleText: "T5: 07:00 - 09:00",
        }),
      ],
    },
  ];

  // Kỳ chính: xếp được cả 4 môn = 12 TC (hạn mức 20 vì có 1 môn thể dục ES 101)
  const regular = findValidSchedules(courses, { isSummer: false });
  assert.equal(regular.combinations[0].length, 4);
  assert.deepEqual(creditSummary(regular.combinations[0], { isSummer: false }), {
    total: 12,
    peCount: 1,
    limit: 20,
  });

  // Kỳ hè: tổng 4 môn = 12 TC > 11 TC -> chỉ được xếp tối đa 11 TC (3 môn: 4+4+3=11 hoặc 4+3+1=8)
  const summer = findValidSchedules(courses, { isSummer: true });
  const summerSummary = creditSummary(summer.combinations[0], { isSummer: true });
  assert.equal(summerSummary.limit, 11);
  assert.ok(summerSummary.total <= 11, `Kỳ hè không được vượt 11 TC, nhận ${summerSummary.total}`);
  assert.equal(summer.combinations[0].length, 3);
});

test("7. Ưu tiên cơ sở gần cho các ca gần giờ cùng ngày (KHÔNG chặn nếu chỉ có cơ sở xa)", () => {
  assert.equal(classifyCampus("Hòa Khánh Nam - Tòa Nhà C").id, "hkn");
  assert.equal(classifyCampus("78A Phan Văn Trị").id, "phan_van_tri");
  assert.equal(campusDistance("03 Quang Trung", "03 Quang Trung"), 0);
  assert.equal(campusDistance("03 Quang Trung", "209 Phan Thanh"), 1);
  assert.equal(campusDistance("78A Phan Văn Trị", "K7/25 Quang Trung"), 1);
  assert.equal(campusDistance("78A Phan Văn Trị", "Hòa Khánh Nam - Tòa Nhà C"), 2);
  assert.equal(campusDistance("03 Quang Trung", "Hòa Khánh Nam - Tòa Nhà C"), 2);
  assert.equal(campusDistance("Online", "Hòa Khánh Nam - Tòa Nhà C"), 0);

  // Trường hợp A: Chỉ có lớp ở cơ sở xa (Hòa Khánh Nam -> Quang Trung) -> VẪN PHẢI XẾP ĐƯỢC
  const farOnlyCourses = [
    {
      courseCode: "POS 151",
      credits: 2,
      classes: [
        makeClass({
          courseCode: "POS 151",
          className: "POS 151 A",
          regCode: "POS151202602001",
          scheduleText: "T2: 07:00 - 09:00",
          campus: "Hòa Khánh Nam - Tòa Nhà C",
        }),
      ],
    },
    {
      courseCode: "ENG 337",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "ENG 337",
          className: "ENG 337 A",
          regCode: "ENG337202602001",
          scheduleText: "T2: 09:15 - 11:00",
          campus: "03 Quang Trung",
        }),
      ],
    },
  ];
  const farRes = findValidSchedules(farOnlyCourses);
  assert.equal(farRes.combinations[0].length, 2);
  assert.equal(campusProximityPenalty(farRes.combinations[0]), 2);

  // Trường hợp B: Có lớp cùng giờ 09:15-11:00 ở Hòa Khánh Nam (cùng cơ sở, dù ít slot hơn Quang Trung)
  // -> Tự động thế vào lớp ở Hòa Khánh Nam để điểm khoảng cách giảm về 0!
  const withCloserSameTime = [
    farOnlyCourses[0],
    {
      courseCode: "ENG 337",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "ENG 337",
          className: "ENG 337 A",
          regCode: "ENG337202602001",
          slotsLeft: 80,
          scheduleText: "T2: 09:15 - 11:00",
          campus: "03 Quang Trung",
        }),
        makeClass({
          courseCode: "ENG 337",
          className: "ENG 337 B",
          regCode: "ENG337202602002",
          slotsLeft: 30,
          scheduleText: "T2: 09:15 - 11:00",
          campus: "Hòa Khánh Nam - Tòa Nhà F",
        }),
      ],
    },
  ];
  const closerRes = findValidSchedules(withCloserSameTime);
  assert.equal(closerRes.combinations[0].length, 2);
  assert.equal(closerRes.combinations[0][1].className, "ENG 337 B");
  assert.equal(campusProximityPenalty(closerRes.combinations[0]), 0);

  // Trường hợp C: 2 ca cùng ngày nhưng cách xa nhau (sáng 07:00-09:00 và tối 17:45-21:00, gap > 90p)
  // -> Không bị phạt khoảng cách cơ sở
  const farTimeCombo = [
    makeClass({
      courseCode: "POS 151",
      className: "POS 151 A",
      regCode: "POS151202602001",
      scheduleText: "T2: 07:00 - 09:00",
      campus: "Hòa Khánh Nam - Tòa Nhà C",
    }),
    makeClass({
      courseCode: "ENG 337",
      className: "ENG 337 C",
      regCode: "ENG337202602003",
      scheduleText: "T2: 17:45 - 21:00",
      campus: "03 Quang Trung",
    }),
  ];
  assert.equal(campusProximityPenalty(farTimeCombo), 0);
});

test("8. Kiểm tra sửa regex studentId trong popup.js", () => {
  const popupSrc = fs.readFileSync(path.join(__dirname, "..", "popup.js"), "utf8");
  assert.equal(popupSrc.includes("/^d+$/"), false, "popup.js vẫn còn regex lỗi /^d+$/");
  assert.equal(popupSrc.includes("/^\\d+$/"), true, "popup.js phải dùng /^\\d+$/");
});

test("9. Danh sách TXT 30+ tín chỉ: tự bù môn dự phòng khi môn chính fail/trùng, ưu tiên sát 19 TC & đúng thứ tự TXT", () => {
  const courses32TC = [
    // Nhóm môn chính đầu file TXT
    {
      courseCode: "POS 351",
      credits: 2,
      classes: [
        makeClass({
          courseCode: "POS 351",
          className: "POS 351 B",
          regCode: "POS351202602001",
          scheduleText: "T2: 17:45 - 21:00",
        }),
      ],
    },
    {
      courseCode: "ENG 337",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "ENG 337",
          className: "ENG 337 D",
          regCode: "ENG337202602002",
          scheduleText: "T2: 09:15 - 11:15",
        }),
      ],
    },
    {
      courseCode: "IS 401",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "IS 401",
          className: "IS 401 F",
          regCode: "IS401202602014",
          scheduleText: "T2: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "CS 464",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "CS 464",
          className: "CS 464 A",
          regCode: "CS464202602009",
          scheduleText: "T3: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "CS 252",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "CS 252",
          className: "CS 252 B",
          regCode: "CS252202602015",
          scheduleText: "T3: 13:00 - 15:00",
        }),
      ],
    },
    // Môn chính bị hết chỗ (0 slot) -> phải bỏ qua
    {
      courseCode: "DS 371",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "DS 371",
          className: "DS 371 A",
          regCode: "DS371202602001",
          slotsLeft: 0,
          scheduleText: "T4: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "DS 397",
      credits: 2,
      classes: [
        makeClass({
          courseCode: "DS 397",
          className: "DS 397 D",
          regCode: "DS397202602002",
          scheduleText: "T4: 07:00 - 11:15",
        }),
      ],
    },
    // Môn chính bị trùng giờ hoàn toàn với IS 401 -> phải bỏ qua
    {
      courseCode: "CS 434",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "CS 434",
          className: "CS 434 A",
          regCode: "CS434202602001",
          scheduleText: "T2: 07:00 - 09:00",
        }),
      ],
    },
    // Nhóm môn dự phòng phía dưới TXT (đẩy tổng TXT lên > 30 TC)
    {
      courseCode: "SE 301",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "SE 301",
          className: "SE 301 A",
          regCode: "SE301202602001",
          scheduleText: "T5: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "IS 305",
      credits: 3,
      classes: [
        makeClass({
          courseCode: "IS 305",
          className: "IS 305 A",
          regCode: "IS305202602001",
          scheduleText: "T5: 09:15 - 11:15",
        }),
      ],
    },
    {
      courseCode: "CS 311",
      credits: 2,
      classes: [
        makeClass({
          courseCode: "CS 311",
          className: "CS 311 A",
          regCode: "CS311202602001",
          scheduleText: "T6: 07:00 - 09:00",
        }),
      ],
    },
    {
      courseCode: "MGT 201",
      credits: 2,
      classes: [
        makeClass({
          courseCode: "MGT 201",
          className: "MGT 201 A",
          regCode: "MGT201202602001",
          scheduleText: "T6: 09:15 - 11:15",
        }),
      ],
    },
  ];

  const { combinations, emptyCourses } = findValidSchedules(courses32TC);
  const combo = combinations[0];
  const summary = creditSummary(combo);
  const picked = combo.map((c) => c.courseCode);

  // Đạt đúng 19/19 TC thay vì bị hụt 16/19
  assert.equal(summary.total, 19);
  assert.equal(summary.limit, 19);
  // Giữ toàn bộ 6 môn chính hợp lệ đầu file + bù đúng môn dự phòng đầu tiên (SE 301 = 3 TC) để tròn 19 TC
  assert.deepEqual(picked, ["POS 351", "ENG 337", "IS 401", "CS 464", "CS 252", "DS 397", "SE 301"]);
  // Các môn dự phòng phía sau (IS 305, CS 311, MGT 201) bị bỏ qua vì đã đủ 19 TC
  assert.ok(emptyCourses.includes("IS 305"));
  assert.ok(emptyCourses.includes("CS 311"));
  assert.ok(emptyCourses.includes("MGT 201"));
});

test("10. Ưu tiên tổng tín chỉ cao hơn (18 TC) thay vì số môn nhiều hơn nhưng ít tín chỉ hơn (14 TC)", () => {
  // 6 môn 3 TC (18 TC) chiếm 6 khung giờ; 7 môn 2 TC (14 TC) chiếm khung rộng trùng nhau (không thể ghép lên 19)
  // -> phải chọn 18 TC (6 môn đầu file) thay vì 7 môn nhỏ = 14 TC
  const mainCourses = Array.from({ length: 6 }, (_, i) => ({
    courseCode: `CS ${301 + i}`,
    credits: 3,
    classes: [
      makeClass({
        courseCode: `CS ${301 + i}`,
        className: `CS ${301 + i} A`,
        regCode: `CS${301 + i}202602001`,
        scheduleText: `T${2 + (i % 3)}: ${i < 3 ? "07:00 - 11:00" : "13:00 - 17:00"}`,
      }),
    ],
  }));
  const smallBackupCourses = Array.from({ length: 7 }, (_, i) => ({
    courseCode: `MGT ${101 + i}`,
    credits: 2,
    classes: [
      makeClass({
        courseCode: `MGT ${101 + i}`,
        className: `MGT ${101 + i} A`,
        regCode: `MGT${101 + i}202602001`,
        // Mỗi môn 2 TC đều trùng với ít nhất 2 môn 3 TC nên chọn nhóm 2 TC tối đa chỉ được 14 TC
        scheduleText: `T2: 07:00 - 17:00, T3: 07:00 - 17:00, T4: 07:00 - 17:00`.split(", ")[i % 3],
      }),
    ],
  }));

  const { combinations } = findValidSchedules([...mainCourses, ...smallBackupCourses]);
  const summary = creditSummary(combinations[0]);
  assert.equal(summary.total, 18);
  assert.equal(combinations[0].length, 6);
  assert.ok(combinations[0].every((c) => c.courseCode.startsWith("CS ")));
});

function sample(i, credits, day, n = 1) {
  const courseCode = "CS " + (301 + i);
  return {
    courseCode,
    credits,
    classes: Array.from({ length: n }, (_, j) =>
      makeClass({
        courseCode,
        className: courseCode + " A" + j,
        regCode: "CS" + (301 + i) + "20260200" + j,
        scheduleText: "T" + day + ": " + (7 + j) + ":00 - " + (8 + j) + ":00",
      })
    ),
  };
}
test("31 TC, đổi ca môn đầu để đạt 19", () => {
  const courses = [
    sample(0, 3, 2, 2),
    ...Array.from({ length: 4 }, (_, i) => sample(i + 1, 3, i + 3, 13)),
    ...Array.from({ length: 4 }, (_, i) => sample(i + 5, 4, 2)),
  ];
  const result = findValidSchedules(courses);
  assert.equal(creditSummary(result.combinations[0]).total, 19);
  assert.equal(result.truncated, false);
});
test("Giữ môn T7 đầu TXT khi cùng 19 TC", () => {
  const cs = [
    sample(0, 4, 7),
    sample(1, 4, 2),
    sample(2, 4, 3),
    sample(3, 4, 4),
    sample(4, 3, 5),
    sample(5, 4, 6),
  ];
  assert.equal(findValidSchedules(cs).combinations[0][0].courseCode, "CS 301");
});
test("POS 351 D hủy tuần 30 riêng T3", () => {
  const sessions = parseScheduleSessions(
    "T3: 13:00 -16:15 13:00 -16:15 T6: 13:00 -16:15 Tuần hủy: T3: Hủy 26, 27, 30 T6: Hủy 26, 27",
    "25--30",
    { campusLines: ["Hòa Khánh Nam", "Dã Ngoại", "Hòa Khánh Nam"], roomLines: ["501", "Bảo tàng", "501"] }
  );
  assert.deepEqual(
    sessions.map((s) => [s.day, s.room, s.weekRanges]),
    [
      [
        3,
        "501",
        [
          [25, 25],
          [28, 29],
        ],
      ],
      [
        6,
        "501",
        [
          [25, 25],
          [28, 30],
        ],
      ],
    ]
  );
});
test("Thiếu mã, thiếu giờ, sai TC không tự tính là xếp thành công", () => {
  const a = sample(0, 3, 2),
    b = sample(1, 3, 3);
  a.classes[0].regCode = "";
  b.classes[0].sessions = [];
  assert.deepEqual(findValidSchedules([a, b, sample(2, 5, 4)]).combinations, []);
});
test("Excel B2, giờ trùng nhưng tuần tách rời", () => {
  const s = (w) => parseScheduleSessions("T2: 07:00 -09:00", w);
  assert.equal(hasScheduleConflict(s("21--30"), s("33--40")), false);
  assert.equal(hasScheduleConflict(s("21--30"), s("30--40")), true);
});

test("Học kỳ mặc định đổi đúng ngày chuyển kỳ", async () => {
  const { detectTermByDate } = await import("../helper/term.js");
  for (const [month, day, expected] of [
    [5, 10, 2],
    [5, 11, 3],
    [7, 20, 3],
    [7, 21, 1],
    [11, 30, 1],
    [12, 1, 2],
  ]) {
    assert.equal(detectTermByDate(new Date(2026, month - 1, day)), expected);
  }
});

test("Xuất và nạp TXT giữ kỳ học và thứ tự ít chỗ trước", async () => {
  const { buildTxtExport, parseRegistrationTxt } = await import("../helper/courseSearch.js");
  const term = { year: "74", semester: "76" };
  const txt = buildTxtExport(
    [
      { code: "POS351202602001", slots: 194 },
      { code: "CS464202602009", slots: 1 },
    ],
    term
  );
  const parsed = parseRegistrationTxt(txt);
  assert.deepEqual(parsed.term, term);
  assert.deepEqual(
    parsed.rows.map((row) => row.code),
    ["CS464202602009", "POS351202602001"]
  );
});

test("Các tệp khai báo trong manifest và giao diện tồn tại", () => {
  const root = path.resolve(__dirname, "..");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  const html = fs.readFileSync(path.join(root, manifest.action.default_popup), "utf8");
  assert.ok(html.includes("<title>" + manifest.name + "</title>"));
  const files = [
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap((s) => s.js),
    ...Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), (m) => m[1]),
  ];
  for (const name of files) assert.ok(fs.existsSync(path.join(root, name)), name);
});
