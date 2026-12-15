import { sanitizeBackups, queueData } from "./helper/registration.js";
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
    studentId: state.detected.studentId || "",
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
  el("restore-draft").hidden = !state.savedDraft || !state.key;
}

function lockForm(busy) {
  state.isBusy = busy;
  for (const id of [
    "restore-draft",
    "btn-import-txt",
    "btn-register-all",
    "btn-load-captcha",
    "captcha-input",
    "retry-count",
    "sort-slots",
    "btn-clear-queue",
    "btn-reset-unknown",
    "dashboard",
  ]) {
    el(id).disabled = busy;
  }
  el("btn-clear-queue").disabled = busy || !state.courses.length;
  el("btn-reset-unknown").hidden = !state.courses.some((c) => c.status === "unknown");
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
  lockForm(true);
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
  sanitizeBackups(state.courses);
  const key = queueKey();
  if (!key) {
    await chrome.storage.session.set({ [draftKey()]: { ...context(), courses: state.courses } });
    return;
  }
  state.key = key;
  await chrome.storage.local.set({ [key]: queueData(state.courses) });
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

let pendingSave;
function saveChanges() {
  const write = savePrefs();
  pendingSave = write;
  write.then(() => {
    if (pendingSave === write) pendingSave = null;
  }, err => showBanner("error", err.message));
}

function sortBySlots() {
  if (state.isBusy) return;
  state.courses.sort((a, b) => (a.slots ?? Infinity) - (b.slots ?? Infinity));
  renderCourses();
  saveChanges();
}

function clearQueue() {
  if (state.isBusy || !state.courses.length) return;
  state.courses = [];
  el("captcha-input").value = "";
  el("img-captcha").removeAttribute("src");
  lockForm(false);
  saveChanges();
  showBanner("success", "Đã xóa hàng đợi.");
}

function resetUnknownCourses() {
  if (state.isBusy) return;
  let count = 0;
  for (const course of state.courses) {
    if (course.status === "unknown") {
      course.status = "pending";
      course.message = "Chờ đăng ký";
      count++;
    }
  }
  if (!count) return;
  lockForm(false);
  saveChanges();
  showBanner("success", `Đã gỡ khóa ${count} lớp. Kiểm tra MyDTU trước khi đăng ký lại.`);
}

function renderCourses() {
  const done = state.courses.filter((item) => item.status === "ok").length;
  el("progress").textContent = "Đã đăng ký " + done + "/" + state.courses.length;
  renderHistory();
}

function renderHistory() {
  if (!el("history-panel").open) return;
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
    lockForm(false);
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

// Only observe storage. Closing this UI must never cancel or restart the batch.
async function observeRegistration(request) {
  lockForm(true);
  const key = state.key;
  function progress(courses, initial = false) {
    state.courses = courses;
    const current = courses.find(c => c.status === "running");
    if (initial || !current) renderCourses();
    showBanner("warn", (current ? "Đang gửi " + current.code : "Đang đăng ký") +
      ". Có thể đóng popup. Giữ tab MyDTU mở và không tải lại.");
  }
  function changed(changes, area) {
    if (area === "local" && changes[key]?.newValue) progress(changes[key].newValue);
  }
  chrome.storage.onChanged.addListener(changed);
  let result;
  try {
    if (request.type === "START_REGISTRATION") {
      if (pendingSave) await pendingSave;
      showBanner("warn", "Đang chuyển hàng đợi sang tab MyDTU…");
    } else {
      progress((await chrome.storage.local.get(key))[key] || [], true);
    }
    result = await sendToTab(request);
  } catch (err) {
    result = { ok: false, message: err.message };
  } finally {
    chrome.storage.onChanged.removeListener(changed);
  }
  try {
    const saved = (await chrome.storage.local.get(key))[key] || [];
    state.courses = saved.map(c => c.status === "running" ? { ...c, status: "unknown" } : c);
  } catch (err) {
    showBanner("error", "Không đọc được kết quả. Hãy mở lại popup và đối chiếu MyDTU. " + err.message);
    return;
  }
  lockForm(false);
  if (result?.kind === "captcha") {
    await loadCaptcha();
    if (el("img-captcha").getAttribute("src")) showBanner("warn", "Nhập lại Captcha để tiếp tục.");
  } else {
    showBanner(result?.ok ? "success" : "warn", result?.message || "Hãy đối chiếu kết quả trên MyDTU.");
  }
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
    showBanner("warn", "Có lớp chưa rõ kết quả. Đối chiếu trên MyDTU rồi bấm Gỡ khóa hoặc Xóa hàng đợi.");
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

  await observeRegistration({
    type: "START_REGISTRATION", id: crypto.randomUUID(), key: state.key,
    context: context(), captcha, maxRetries,
    codes: state.courses.map(c => c.code.toUpperCase()),
  });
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
  const previousTab = (await chrome.storage.session.get("registrationTab")).registrationTab;
  let active;
  if (previousTab) {
    try {
      const job = await chrome.tabs.sendMessage(previousTab, { type: "GET_REGISTRATION" });
      if (job?.id && job.key && job.context) active = job;
    } catch {
      // A closed or reloaded source tab leaves running entries for reconciliation.
    }
  }
  const source = active ? previousTab : params.get("source");
  const tab = source
    ? await chrome.tabs.get(Number(source))
    : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const handoff = params.get("handoff");
  let previous;
  if (params.has("source")) {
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
        if (studentId && previous?.studentId && previous.studentId !== studentId) {
          showBanner("warn", "Thông tin trên MyDTU khác popup. Hãy kiểm tra lại.");
        }
      }
    } catch (err) {
      showBanner("warn", err.message);
    }
  }
  if (active) {
    state.detected = active.context;
    state.key = active.key;
    el("year-id").value = active.context.yearid;
    el("semester-id").value = active.context.semesterid;
    void observeRegistration({ type: "WAIT_REGISTRATION", id: active.id });
  } else {
    // Remember the source before enabling Start so dispatch needs no session write.
    if (state.isDtu) await chrome.storage.session.set({ registrationTab: state.tabId });
    await restoreQueue(true);
  }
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
  el("sort-slots").addEventListener("click", sortBySlots);
  el("btn-clear-queue").addEventListener("click", clearQueue);
  el("btn-reset-unknown").addEventListener("click", resetUnknownCourses);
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
      if (state.courses.length > 0 && state.courses.every((c) => !["ok", "unknown"].includes(c.status))) {
        state.courses = [];
      }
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
  el("history-panel").addEventListener("toggle", renderHistory);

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
  const { version } = chrome.runtime.getManifest();
  document.querySelector(".app-version").textContent = "v" + version;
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
