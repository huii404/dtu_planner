import { encryptRegistrationPara } from "./helper/crypto.js";
import { initToolsTab, loadToolsOptions } from "./tools.js";
import {
  registrationChoices,
  allowedBackup,
  sameSchedule,
  sameSubject,
  parseRegistrationTxt,
} from "./helper/courseSearch.js";

let queueRestoreVersion = 0;

function context() {
  return {
    ...state.detected,
    yearid: state.detected.yearid || el("year-id").value || "",
    semesterid: state.detected.semesterid || el("semester-id").value || "",
    studentId: state.detected.studentId || el("student-id").value.trim(),
    curriculumId: state.detected.curriculumId || "",
  };
}

function queueKey() {
  const { studentId, curriculumId, yearid, semesterid } = context();
  const values = [studentId, curriculumId, yearid, semesterid];
  return values.every((value) => /^\d+$/.test(value)) ? "queue:v1:" + values.join(":") : "";
}

function draftKey() {
  return "draft:" + state.tabId;
}

function updateContextView() {
  const { yearid, semesterid, studentId, curriculumId } = context();
  const summary = [
    yearid && semesterid
      ? "Năm học " + yearid + " · Học kỳ " + semesterid
      : "Nạp TXT có học kỳ hoặc chọn lịch ở Tiện ích.",
    studentId && "SV " + studentId,
    curriculumId && "Đã nhận diện khung MyDTU",
  ].filter(Boolean);
  if (state.ambiguousTerm) summary.push("Có nhiều học kỳ. Hãy mở đúng trang đăng ký MyDTU rồi mở lại popup.");
  else if (!state.isDtu) summary.push("Mở tab MyDTU đang đăng nhập để tiếp tục.");
  else if (!curriculumId)
    summary.push("Chưa đọc được mã khung. Mở trang MyDTU có nút Đăng ký lớp rồi tải lại trang.");
  else if (!studentId || !yearid || !semesterid) summary.push("Thiếu thông tin đăng ký, chưa thể gửi.");
  else if (!state.key || state.key !== queueKey()) summary.push("Đang nạp hàng đợi cho sinh viên này.");
  el("context-summary").textContent = summary.join(" · ");
  el("student-field").hidden = !!state.detected.studentId;
  el("restore-draft").hidden = !state.savedDraft || !state.key;
}

function lockForm(busy, { keepStudentIdEnabled = false } = {}) {
  state.isBusy = busy;
  for (const id of [
    "student-id",
    "restore-draft",
    "btn-import-txt",
    "btn-register-all",
    "btn-load-captcha",
    "captcha-input",
    "retry-count",
    "sort-slots",
    "dashboard",
  ]) {
    el(id).disabled = busy;
  }
  if (keepStudentIdEnabled) el("student-id").disabled = false;
  el("btn-register-all").disabled =
    busy ||
    state.ambiguousTerm ||
    !state.key ||
    state.key !== queueKey() ||
    !state.isDtu ||
    !["studentId", "curriculumId", "yearid", "semesterid"].every((key) => /^\d+$/.test(context()[key] || ""));
  el("btn-load-captcha").disabled =
    busy ||
    !state.isDtu ||
    !state.courses.length ||
    !context().studentId ||
    !context().curriculumId ||
    !context().yearid ||
    !context().semesterid;
  updateContextView();
  renderCourses();
}

async function restoreQueue(initial = false) {
  const restoreVersion = ++queueRestoreVersion;
  const currentCourses = state.courses;
  const currentKey = state.key;
  lockForm(true, { keepStudentIdEnabled: true });
  el("captcha-input").value = "";
  el("img-captcha").removeAttribute("src");
  try {
    const draft = (await chrome.storage.session.get(draftKey()))[draftKey()];
    if (restoreVersion !== queueRestoreVersion) return;
    const ctx = context();
    const matches =
      draft?.courses.length &&
      ["yearid", "semesterid", "studentId"].every(
        (field) => !draft[field] || !ctx[field] || draft[field] === ctx[field]
      );
    if (initial && matches) {
      el("year-id").value ||= draft.yearid || "";
      el("semester-id").value ||= draft.semesterid || "";
    }
    const key = queueKey();
    const saved = key ? (await chrome.storage.local.get(key))[key] || [] : [];
    if (restoreVersion !== queueRestoreVersion) return;
    state.key = key;
    state.savedDraft = matches && key ? draft : null;
    state.courses = saved.map(({ code, status, ...data }) => {
      if (status === "running" || status === "unknown") {
        return { ...data, code, status: "unknown", message: "Cần đối chiếu trên MyDTU" };
      }
      if (status === "ok") return { ...data, code, status, message: "Đã đăng ký" };
      return { ...data, code, status: "pending", message: "Chờ đăng ký" };
    });
    if (!currentKey && currentCourses.length) {
      if (key) await mergeDraft(currentCourses);
      else state.courses = currentCourses;
    } else if (!key && matches) {
      state.courses = draft.courses;
    }
  } catch (err) {
    showBanner("error", err.message);
  } finally {
    if (restoreVersion === queueRestoreVersion) lockForm(false);
  }
}

const state = {
  detected: {},
  savedDraft: null,
  key: "",
  tabId: null,
  tabUrl: "",
  isDtu: false,
  ambiguousTerm: false,
  courses: [], // [{ code, status: 'pending' | 'running' | 'ok' | 'err', message }]
  isBusy: false,
};

const el = (id) => document.getElementById(id);

function showBanner(type, message) {
  const banner = el("status-banner");
  banner.className = `banner show ${type}`;
  banner.textContent = message;
}

function clearBanner() {
  const banner = el("status-banner");
  banner.className = "banner";
  banner.textContent = "";
}

async function sendToTab(payload) {
  if (!state.tabId) {
    throw new Error("Không tìm thấy tab MyDTU đang hoạt động.");
  }
  try {
    return await chrome.tabs.sendMessage(state.tabId, payload);
  } catch {
    throw new Error("Không kết nối được với trang MyDTU. Hãy tải lại (F5) tab MyDTU.");
  }
}

async function savePrefs() {
  for (const item of state.courses) {
    if (!item.backup || ["running", "ok", "unknown"].includes(item.status)) continue;
    const choice = item.options?.find((option) => option.code === item.backup);
    if (!allowedBackup(item, choice, state.courses)) item.backup = "";
  }
  const key = queueKey();
  if (!key) {
    await chrome.storage.session.set({ [draftKey()]: { ...context(), courses: state.courses } });
    return;
  }
  state.key = key;
  await chrome.storage.local.set({
    // Server messages may contain personal data. Keep only local fields and short outcome codes.
    [key]: state.courses.map((course) => {
      const data = { ...course };
      delete data.message;
      return data;
    }),
  });
}

async function mergeDraft(courses) {
  const additions = courses.filter(
    (item) =>
      !state.courses.some(
        (existing) => existing.code === item.code || sameSubject(existing.subject, item.subject)
      )
  );
  state.courses.push(...additions);
  await savePrefs();
  await chrome.storage.session.remove(draftKey());
  state.savedDraft = null;
  if (additions.length < courses.length) showBanner("warn", "Đã giữ lớp có sẵn khi trùng mã hoặc môn.");
}

// Never overwrite an identified MyDTU term with one from a file.
async function syncTerm(term) {
  if (!term) return;
  const { yearid, semesterid } = context();
  if ((yearid && yearid !== term.year) || (semesterid && semesterid !== term.semester)) {
    throw new Error("Năm hoặc kỳ khác kỳ đăng ký. Hãy kiểm tra lại MyDTU và Tiện ích.");
  }
  if (!yearid || !semesterid) {
    state.detected.yearid = term.year;
    state.detected.semesterid = term.semester;
    el("year-id").value = term.year;
    el("semester-id").value = term.semester;
    await restoreQueue();
  }
}

function saveChanges() {
  savePrefs().catch((err) => showBanner("error", err.message));
}

function moveCourse(item, delta) {
  const index = state.courses.indexOf(item);
  if (state.isBusy || index < 0 || !state.courses[index + delta]) return;
  state.courses.splice(index, 1);
  state.courses.splice(index + delta, 0, item);
  renderCourses();
  saveChanges();
}

function sortBySlots() {
  if (state.isBusy) return;
  state.courses.sort((a, b) => (a.slots ?? Infinity) - (b.slots ?? Infinity));
  renderCourses();
  saveChanges();
}

function renderCourses() {
  const list = el("course-list");
  list.innerHTML = "";
  const done = state.courses.filter((item) => item.status === "ok").length;
  el("progress").textContent = "Đã đăng ký " + done + "/" + state.courses.length;
  el("history").textContent =
    state.courses
      .flatMap((item) => item.history || [])
      .sort((a, b) => b.time - a.time)
      .map((entry) =>
        [
          new Date(entry.time).toLocaleString("vi-VN"),
          entry.code,
          entry.kind,
          entry.ms + " ms",
          ...(entry.stages || []),
        ].join(" · ")
      )
      .join("\n") || "Chưa có lượt đăng ký.";

  for (const item of state.courses) {
    const li = document.createElement("li");
    li.className = "course-item";

    const info = document.createElement("div");
    const codeDiv = document.createElement("div");
    codeDiv.className = "course-code";
    codeDiv.textContent = item.code + (item.slots != null ? " @" + item.slots : "");
    codeDiv.title = item.subject || "Mã đăng ký lớp";

    const statusDiv = document.createElement("div");
    statusDiv.className = `course-status ${item.status === "ok" ? "ok" : item.status === "err" ? "err" : ""}`;
    statusDiv.textContent = item.message || "Chờ đăng ký";

    info.append(codeDiv, statusDiv);
    if (item.options?.length && !["ok", "unknown"].includes(item.status)) {
      const select = document.createElement("select");
      select.title = "Chỉ tự đổi khi lớp chính hết chỗ. Kiểm tra lịch trước khi chọn.";
      select.disabled = state.isBusy;
      const none = document.createElement("option");
      none.value = "";
      none.textContent = "Không tự đổi lớp";
      select.append(none);
      for (const option of item.options) {
        const choice = document.createElement("option");
        choice.value = option.code;
        const valid = allowedBackup(item, option, state.courses);
        if (!valid && item.backup === option.code && item.status !== "running") item.backup = "";
        choice.disabled = !valid;
        const times = option.sessions?.length
          ? option.sessions
              .map(
                (s) =>
                  (s.day === 8 ? "CN" : "T" + s.day) +
                  " " +
                  [s.startMin, s.endMin]
                    .map((m) => Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0"))
                    .join("–")
              )
              .join(", ")
          : option.sameTime
            ? "Cùng giờ lớp chính"
            : "trùng hoặc thiếu lịch";
        choice.textContent =
          "Dự phòng " +
          option.label +
          " · " +
          option.code +
          " · " +
          (valid ? times : "trùng hoặc thiếu lịch");
        select.append(choice);
      }
      select.value = item.backup || "";
      select.addEventListener("change", () => {
        item.backup = select.value;
        saveChanges();
      });
      info.append(select);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-icon";
    removeBtn.textContent = "×";
    removeBtn.disabled = state.isBusy;
    removeBtn.addEventListener("click", () => {
      state.courses = state.courses.filter((c) => c.code !== item.code);
      renderCourses();
      saveChanges();
    });

    li.append(info);
    for (const delta of [-1, 1]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-secondary";
      button.textContent = delta < 0 ? "↑" : "↓";
      button.title = delta < 0 ? "Tăng ưu tiên" : "Giảm ưu tiên";
      button.disabled = state.isBusy || !state.courses[state.courses.indexOf(item) + delta];
      button.addEventListener("click", () => moveCourse(item, delta));
      li.append(button);
    }
    if (item.status === "unknown") {
      const reconcile = document.createElement("button");
      reconcile.type = "button";
      reconcile.disabled = state.isBusy;
      reconcile.textContent = "Đối chiếu";
      reconcile.addEventListener("click", () => {
        const answer = prompt(
          "Kiểm tra " + item.code + " trên MyDTU. Nhập 1 nếu đã đăng ký, 0 nếu chắc chắn chưa đăng ký."
        );
        if (answer !== "1" && answer !== "0") return;
        item.status = answer === "1" ? "ok" : "pending";
        item.message = answer === "1" ? "Đã đăng ký" : "Chờ đăng ký";
        renderCourses();
        saveChanges();
      });
      li.append(reconcile);
    } else li.append(removeBtn);
    list.appendChild(li);
  }
}

function addCourseCodes(rawText, choices = []) {
  if (state.isBusy) {
    showBanner("warn", "Đang xử lý hàng đợi. Hãy đợi xong rồi thêm lớp.");
    return -1;
  }
  const codes = rawText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("#"))
    .join(" ")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (
    choices.some(
      (choice) =>
        codes.includes(choice.code) &&
        state.courses.some(
          (c) =>
            (sameSubject(c.subject, choice.subject) && c.code !== choice.code) ||
            (c.code === choice.code && c.subject && choice.subject && !sameSubject(c.subject, choice.subject))
        )
    )
  ) {
    showBanner("warn", "Đã có lớp khác cùng môn hoặc mã lớp không khớp. Kiểm tra hàng đợi trước khi nạp.");
    return -1;
  }
  let added = 0;
  let updated = false;
  for (const code of codes) {
    const existing = state.courses.find((c) => c.code.toUpperCase() === code.toUpperCase());
    const primary = choices.find((choice) => choice.code === code);
    const options = primary?.options?.length
      ? primary.options
      : primary
        ? choices.filter(
            (choice) =>
              sameSubject(choice.subject, primary.subject) && choice.code !== code && choice.sessions.length
          )
        : [];
    if (!existing) {
      state.courses.push({ ...primary, code, options, status: "pending", message: "Chờ đăng ký" });
      added++;
    } else if (primary && !["ok", "unknown"].includes(existing.status)) {
      if (primary.subject) existing.subject = primary.subject;
      existing.slots = primary.slots;
      if (primary.fromTxt) {
        existing.fromTxt = true;
        existing.options = options.map((option) => ({
          ...option,
          subject: existing.subject || option.subject,
        }));
        existing.backup = primary.backup || "";
      } else if (primary.label) {
        Object.assign(existing, primary, { options });
        if (!options.some((o) => o.code === existing.backup)) existing.backup = "";
      }
      updated = true;
    }
  }

  for (const item of state.courses) {
    if (
      !item.backup &&
      item.options?.length &&
      Number.isFinite(item.slots) &&
      item.slots <= 5 &&
      !["ok", "unknown"].includes(item.status)
    ) {
      const bestBackup = [...item.options]
        .filter((opt) => (opt.slots ?? 0) > item.slots && allowedBackup(item, opt, state.courses))
        .sort((a, b) => {
          const sameA = sameSchedule(item.sessions, a.sessions) ? 1 : 0;
          const sameB = sameSchedule(item.sessions, b.sessions) ? 1 : 0;
          return sameB - sameA || (b.slots ?? 0) - (a.slots ?? 0);
        })[0];
      if (bestBackup) {
        item.backup = bestBackup.code;
        updated = true;
      }
    }
  }

  if (added > 0 || updated) {
    renderCourses();
    saveChanges();
  }
  return added;
}

async function loadCaptcha() {
  clearBanner();
  const targetCourse = state.courses.find((c) => c.status !== "ok") || state.courses[0];

  if (state.isBusy || !state.isDtu || !state.courses.length) {
    return showBanner("warn", "Nạp danh sách lớp và mở MyDTU trước khi tải Captcha.");
  }
  lockForm(true);
  el("captcha-input").value = "";
  el("img-captcha").removeAttribute("src");
  try {
    const res = await sendToTab({
      type: "LOAD_CAPTCHA",
      classRegCode: targetCourse?.code || "",
    });
    if (!res?.ok) {
      throw new Error(res?.message || "Không tải được Captcha.");
    }
    el("img-captcha").src = res.imageDataUrl;
  } catch (err) {
    showBanner("error", err.message);
  } finally {
    lockForm(false);
    el("captcha-input").focus();
  }
}

// [QUAN TRỌNG] Thứ tự trường trong chuỗi mã hóa `plain` phải khớp chính xác API AddClassProcessing của MyDTU:
// classRegCode, yearId, semesterId, studentId, curriculumId, captcha
async function registerWithRetry(course, params, maxRetries, stages) {
  const plain = [
    course.code,
    params.yearId,
    params.semesterId,
    params.studentId,
    params.curriculumId,
    params.captcha,
  ].join(",");

  const encryptedPara = await encryptRegistrationPara(plain);

  for (let attempt = 0; ; attempt++) {
    try {
      const res = await sendToTab({
        type: "REGISTER_CLASS",
        classRegCode: course.code,
        encryptedPara,
        context: context(),
      });
      if (!res?.kind) return { kind: "unknown", message: "Cần tải lại tab MyDTU." };
      if (res.timings?.temp != null) stages.push("Temp " + res.timings.temp + " ms");
      if (res.timings?.add != null) stages.push("Add " + res.timings.add + " ms");
      if (res.kind !== "temp" || !res.retryable || attempt >= maxRetries) return res;
      await new Promise((resolve) => setTimeout(resolve, 400));
    } catch (err) {
      return { kind: "unknown", message: err.message };
    }
  }
}

async function submitCourse(course, params, maxRetries, original = null) {
  course.status = "running";
  course.message = "Đang gửi...";
  renderCourses();
  await savePrefs();
  const start = Date.now();
  const stages = [];
  const result = await registerWithRetry(course, params, maxRetries, stages);
  const time = Date.now();
  course.history = [
    ...(course.history || []),
    { time, code: course.code, kind: result.kind, ms: time - start, stages },
  ].slice(-20);
  course.status = result.ok ? "ok" : result.kind === "unknown" ? "unknown" : "err";
  course.message = result.message;
  if (original) {
    if (result.ok || result.kind === "unknown") {
      // Reconciliation must target the code actually sent.
      course.options = [];
      course.backup = "";
    } else {
      const { history, message } = course;
      Object.assign(course, original, { history, message });
      course.status = ["rejected", "full"].includes(result.kind) ? "err" : "pending";
    }
  }
  await savePrefs();
  renderCourses();
  return result;
}

async function handleRegisterAll() {
  if (!state.isDtu || state.ambiguousTerm || state.isBusy || !state.key || state.key !== queueKey()) {
    showBanner("warn", "Kiểm tra thông tin sinh viên và học kỳ.");
    return;
  }
  if (state.courses.some((course) => !course.code || !/^[A-Z0-9._-]{9,}$/i.test(course.code))) {
    showBanner("error", "Danh sách có mã chưa phải mã đăng ký dài. Nạp lại TXT xuất từ Tiện ích.");
    return;
  }
  if (new Set(state.courses.map(c => c.code.toUpperCase())).size !== state.courses.length) {
    showBanner("warn", "Hàng đợi có mã lớp trùng nhau. Kiểm tra và xóa dòng trùng trước khi đăng ký.");
    return;
  }
  if (state.courses.some((c) => c.status === "unknown")) {
    showBanner("warn", "Hãy đối chiếu các lớp chưa rõ kết quả trên MyDTU trước.");
    return;
  }
  clearBanner();
  const studentId = context().studentId || "";
  const curriculumId = context().curriculumId || "";
  const yearId = context().yearid;
  const semesterId = context().semesterid;
  const captcha = el("captcha-input").value.trim();
  const maxRetries = Math.trunc(Math.max(0, Math.min(5, Number(el("retry-count").value) || 0)));

  if (!studentId || !curriculumId || !yearId || !semesterId) {
    showBanner("error", "Thiếu Mã sinh viên, Mã khung chương trình, Mã năm học hoặc Mã học kỳ.");
    return;
  }
  if (!captcha) {
    showBanner("error", "Vui lòng nhập mã Captcha.");
    return;
  }

  const pendingCourses = state.courses.filter((c) => c.status !== "ok");
  if (pendingCourses.length === 0) {
    showBanner("warn", "Không có môn nào cần đăng ký.");
    return;
  }

  lockForm(true);
  let refresh = false;
  try {
    const check = await sendToTab({ type: "CHECK_CAPTCHA", captcha });
    if (!check?.ok) {
      refresh = check?.kind === "captcha";
      if (!refresh) showBanner("error", check?.message || "Không kiểm tra được Captcha.");
      return;
    }

    let successCount = 0;
    for (const course of pendingCourses) {
      const params = { studentId, curriculumId, yearId, semesterId, captcha };
      let result = await submitCourse(course, params, maxRetries);
      if (result.kind === "full" && course.backup) {
        const choice = course.options.find((option) => option.code === course.backup);
        if (allowedBackup(course, choice, state.courses)) {
          const original = { ...course };
          Object.assign(course, choice);
          result = await submitCourse(course, params, maxRetries, original);
        } else {
          course.message += " Không đổi lớp vì trùng hoặc thiếu lịch.";
        }
      }
      if (result.ok) successCount++;
      renderCourses();
      if (!result.ok && !["rejected", "full"].includes(result.kind)) {
        refresh = result.kind === "captcha";
        showBanner("warn", "Đã dừng ở " + course.code + ". " + result.message);
        return;
      }
    }

    if (successCount === pendingCourses.length) {
      showBanner("success", `Đăng ký thành công ${successCount}/${pendingCourses.length} môn.`);
    } else {
      showBanner("warn", `Hoàn tất: ${successCount}/${pendingCourses.length} môn thành công.`);
    }
  } catch (err) {
    showBanner("error", err.message);
  } finally {
    for (const course of pendingCourses) {
      if (course.status === "running") {
        course.status = "unknown";
        course.message = "Cần đối chiếu trên MyDTU";
      }
    }
    lockForm(false);
    if (refresh) {
      await loadCaptcha();
      if (el("img-captcha").getAttribute("src")) showBanner("warn", "Nhập lại Captcha để tiếp tục.");
    }
  }
}

function setupTabs() {
  const btnReg = el("tab-btn-reg");
  const btnTools = el("tab-btn-tools");
  const secReg = el("tab-reg");
  const secTools = el("tab-tools");

  btnReg.addEventListener("click", () => {
    btnReg.classList.add("active");
    btnTools.classList.remove("active");
    secReg.classList.remove("hidden");
    secTools.classList.add("hidden");
  });

  btnTools.addEventListener("click", () => {
    btnTools.classList.add("active");
    btnReg.classList.remove("active");
    secTools.classList.remove("hidden");
    secReg.classList.add("hidden");
    loadToolsOptions(showBanner);
  });
}

async function openDashboard() {
  if (state.isBusy || !state.isDtu) return showBanner("warn", "Hãy mở trang MyDTU đã đăng nhập.");
  lockForm(true);
  try {
    if (state.key || state.courses.length) await savePrefs();
    const token = crypto.randomUUID();
    await chrome.storage.session.set({ [token]: context() });
    const url = chrome.runtime.getURL("popup.html") + "?source=" + state.tabId + "&handoff=" + token;
    await chrome.tabs.create({ url });
    window.close();
  } catch (error) {
    lockForm(false);
    showBanner("error", error.message);
  }
}

async function init(params = new URLSearchParams()) {
  setupTabs();
  const source = params.get("source");
  const tab = source
    ? await chrome.tabs.get(Number(source))
    : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const handoff = params.get("handoff");
  let previous;
  if (source) {
    document.body.classList.add("dashboard");
    el("dashboard").classList.add("hidden");
    if (handoff) {
      previous = (await chrome.storage.session.get(handoff))[handoff];
      await chrome.storage.session.remove(handoff);
      history.replaceState(null, "", "?source=" + source);
    }
  }
  el("dashboard").addEventListener("click", openDashboard);
  let isDtu = false;
  let isSigninPage = false;
  if (tab?.url) {
    try {
      const parsedUrl = new URL(tab.url);
      isDtu = parsedUrl.hostname === "mydtu.duytan.edu.vn";
      isSigninPage = parsedUrl.pathname.toLowerCase().includes("signin.aspx");
    } catch {
      isDtu = false;
    }
  }

  state.isDtu = isDtu && !isSigninPage;
  el("app").classList.remove("hidden");

  if (!state.isDtu) {
    el("not-dtu-banner").classList.add("show");
  } else if (isSigninPage) {
    showBanner(
      "warn",
      "Bạn đang ở trang Đăng nhập (Signin.aspx). Hãy đăng nhập MyDTU trước rồi mở mục Đăng ký môn học."
    );
  }

  state.tabId = tab?.id || null;
  state.tabUrl = tab?.url || "";

  lockForm(true);
  if (isDtu && !isSigninPage) {
    try {
      const res = await sendToTab({ type: "GET_CONTEXT" });
      if (res?.ok) {
        state.ambiguousTerm = !!res.data.ambiguousTerm;
        state.detected = Object.fromEntries(
          Object.entries(res.data).filter(([, value]) => value && /^\d+$/.test(value))
        );
        state.tabUrl = res.data.url || state.tabUrl;
        const pageUrl = new URL(state.tabUrl);
        state.detected.yearid ||= pageUrl.searchParams.get("yearid") || "";
        state.detected.semesterid ||= pageUrl.searchParams.get("semesterid") || "";
        el("year-id").value = state.detected.yearid;
        el("semester-id").value = state.detected.semesterid;
        const studentId = state.detected.studentId;
        if (!studentId) {
          el("student-id").value =
            previous?.studentId || (await chrome.storage.local.get("studentId")).studentId || "";
        } else if (previous?.studentId && previous.studentId !== studentId) {
          showBanner("warn", "Thông tin trên MyDTU khác popup. Hãy kiểm tra lại.");
        }
      }
    } catch (err) {
      showBanner("warn", err.message);
    }
  }
  await restoreQueue(true);
  el("restore-draft").addEventListener("click", async () => {
    if (!state.savedDraft || state.isBusy) return;
    lockForm(true);
    try {
      await mergeDraft(state.savedDraft.courses);
    } catch (err) {
      showBanner("error", err.message);
    } finally {
      lockForm(false);
    }
  });
  let studentIdDebounce;
  el("student-id").addEventListener("input", () => {
    queueRestoreVersion++;
    lockForm(true, { keepStudentIdEnabled: true });
    window.clearTimeout(studentIdDebounce);
    studentIdDebounce = window.setTimeout(() => {
      const studentId = el("student-id").value.trim();
      const remember = /^\d+$/.test(studentId)
        ? chrome.storage.local.set({ studentId })
        : chrome.storage.local.remove("studentId");
      remember.catch((err) => showBanner("error", err.message));
      restoreQueue();
    }, 300);
  });
  el("sort-slots").addEventListener("click", sortBySlots);
  el("btn-import-txt").addEventListener("click", () => {
    el("file-import-txt").click();
  });
  el("file-import-txt").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const key = state.key;
      const text = await file.text();
      if (state.key !== key || state.isBusy) {
        showBanner("warn", "Kiểm tra thông tin và nhập lại tệp.");
        return;
      }
      const parsed = parseRegistrationTxt(text);
      const url = new URL(state.tabUrl || "https://mydtu.duytan.edu.vn/");
      const pageTerm = {
        year: url.searchParams.get("yearid") || "",
        semester: url.searchParams.get("semesterid") || "",
      };
      if (parsed?.term) await syncTerm(parsed.term);
      else if (pageTerm.year && pageTerm.semester) await syncTerm(pageTerm);
      const plan = parsed?.rows;
      const codes = plan ? plan.map((row) => row.code).join(",") : text.replace(/^\uFEFF/, "");
      const added = addCourseCodes(codes, plan);
      if (added < 0) return;
      if (plan) {
        showBanner(
          "success",
          "Đã đọc " +
            plan.length +
            " mã theo số chỗ, thêm " +
            added +
            " lớp. Bấm Ít chỗ trước để sắp lại toàn bộ hàng đợi."
        );
        return;
      }
      showBanner(
        added > 0 ? "success" : "warn",
        added > 0
          ? `Đã import ${added} mã lớp từ "${file.name}".`
          : `Không tìm thấy mã lớp mới nào trong "${file.name}".`
      );
    } catch (error) {
      showBanner("error", error.message || "Không đọc được file .txt.");
    } finally {
      e.target.value = "";
    }
  });
  el("btn-load-captcha").addEventListener("click", loadCaptcha);
  el("btn-register-all").addEventListener("click", handleRegisterAll);

  initToolsTab({
    showBanner,
    clearBanner,
    onUseCombo: async (plan, idx, term, results) => {
      if (state.isBusy) return;
      try {
        await syncTerm(term);
      } catch (error) {
        showBanner("warn", error.message);
        return;
      }
      const choices = results.flatMap(registrationChoices);
      for (const row of plan) {
        const choice = choices.find((item) => item.code === row.code);
        if (choice) choice.slots = row.slots;
        else choices.push({ ...row, sessions: [] });
      }
      const added = addCourseCodes(plan.map((row) => row.code).join(","), choices);
      if (added < 0) return;
      el("tab-btn-reg").click();
      showBanner("success", `Đã nạp ${added} mã lớp từ Tổ hợp #${idx + 1}.`);
    },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const { name, version } = chrome.runtime.getManifest();
  document.querySelector(".app-version").textContent = "v" + version;
  document.querySelector(".footer").textContent = name + " · v" + version;
  const params = new URLSearchParams(location.search);
  // Keep a single queue editor across the popup and extension tabs.
  const options = params.has("source") ? { signal: AbortSignal.timeout(3000) } : { ifAvailable: true };
  navigator.locks
    .request("dtu-queue", options, async (lock) => {
      if (!lock) return showBanner("warn", "Trang đăng ký đang mở. Hãy tiếp tục ở trang đó.");
      await init(params);
      await new Promise((resolve) => window.addEventListener("pagehide", resolve, { once: true }));
    })
    .catch((err) =>
      showBanner(
        "error",
        err.name === "TimeoutError"
          ? "Đã có trang đăng ký khác đang mở."
          : "Không mở được trang đăng ký. " + err.message
      )
    );
});
