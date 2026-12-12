import { encryptRegistrationPara } from "./helper/crypto.js";
import { detectTermByDate, inferSemesterId } from "./helper/term.js";
import { initToolsTab, loadToolsOptions } from "./tools.js";

const STORAGE_KEYS = ["studentId", "curriculumId", "yearId", "semesterId", "courses"];

const state = {
  tabId: null,
  isDtu: false,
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
  await chrome.storage.local.set({
    studentId: el("student-id").value.trim(),
    curriculumId: el("curriculum-id").value.trim(),
    yearId: el("year-id").value.trim(),
    semesterId: el("semester-id").value.trim(),
    courses: state.courses.map((c) => c.code),
  });
}

function renderCourses() {
  const list = el("course-list");
  list.innerHTML = "";

  for (const item of state.courses) {
    const li = document.createElement("li");
    li.className = "course-item";

    const info = document.createElement("div");
    const codeDiv = document.createElement("div");
    codeDiv.className = "course-code";
    codeDiv.textContent = item.code;

    const statusDiv = document.createElement("div");
    statusDiv.className = `course-status ${
      item.status === "ok" ? "ok" : item.status === "err" ? "err" : ""
    }`;
    statusDiv.textContent = item.message || "Chờ đăng ký";

    info.append(codeDiv, statusDiv);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-icon";
    removeBtn.textContent = "×";
    removeBtn.disabled = state.isBusy;
    removeBtn.addEventListener("click", () => {
      state.courses = state.courses.filter((c) => c.code !== item.code);
      renderCourses();
      savePrefs();
    });

    li.append(info, removeBtn);
    list.appendChild(li);
  }
}

function addCourseCodes(rawText) {
  const codes = rawText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("#"))
    .join(" ")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let added = 0;
  for (const code of codes) {
    if (!state.courses.some((c) => c.code === code)) {
      state.courses.push({ code, status: "pending", message: "Chờ đăng ký" });
      added++;
    }
  }

  if (added > 0) {
    renderCourses();
    savePrefs();
  }
  return added;
}

function addCoursesFromInput() {
  const raw = el("course-input").value.trim();
  if (!raw) return;
  addCourseCodes(raw);
  el("course-input").value = "";
}

async function loadCaptcha() {
  clearBanner();
  if (el("course-input").value.trim()) {
    addCoursesFromInput();
  }
  const targetCourse = state.courses.find((c) => c.status !== "ok") || state.courses[0];

  el("btn-load-captcha").disabled = true;
  try {
    const res = await sendToTab({
      type: "LOAD_CAPTCHA",
      classRegCode: targetCourse?.code || "",
    });
    if (!res?.ok) {
      throw new Error(res?.message || "Không tải được Captcha.");
    }
    el("img-captcha").src = res.imageDataUrl;
    el("captcha-input").focus();
  } catch (err) {
    showBanner("error", err.message);
  } finally {
    el("btn-load-captcha").disabled = false;
  }
}

async function registerWithRetry(course, params, maxRetries) {
  const plain = [
    course.code,
    params.yearId,
    params.semesterId,
    params.studentId,
    params.curriculumId,
    params.captcha,
  ].join(",");

  const encryptedPara = await encryptRegistrationPara(plain);

  let lastError = "Thất bại";
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await sendToTab({
        type: "REGISTER_CLASS",
        classRegCode: course.code,
        encryptedPara,
      });
      if (res?.ok) {
        return { ok: true, message: res.message || "Đăng ký Thành công" };
      }
      // Server returned a business message (e.g. full class, conflict) — do not retry blindly
      return { ok: false, message: res?.message || "Đăng ký thất bại" };
    } catch (err) {
      lastError = err.message;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }
  return { ok: false, message: lastError };
}

async function handleRegisterAll() {
  clearBanner();
  const studentId = el("student-id").value.trim();
  const curriculumId = el("curriculum-id").value.trim();
  const yearId = el("year-id").value.trim();
  const semesterId = el("semester-id").value.trim();
  const captcha = el("captcha-input").value.trim();
  const maxRetries = Math.max(0, Math.min(5, Number(el("retry-count").value) || 0));

  if (!studentId || !curriculumId || !yearId || !semesterId) {
    showBanner(
      "error",
      "Thiếu Mã sinh viên, Mã khung chương trình, Mã năm học hoặc Mã học kỳ."
    );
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

  state.isBusy = true;
  el("btn-register-all").disabled = true;
  el("btn-load-captcha").disabled = true;
  renderCourses();

  try {
    const check = await sendToTab({ type: "CHECK_CAPTCHA", captcha });
    if (!check?.ok) {
      showBanner("error", "Mã Captcha không đúng. Đang tải lại Captcha mới...");
      await loadCaptcha();
      return;
    }

    let successCount = 0;
    for (const course of pendingCourses) {
      course.status = "running";
      course.message = "Đang gửi...";
      renderCourses();

      const result = await registerWithRetry(
        course,
        { studentId, curriculumId, yearId, semesterId, captcha },
        maxRetries
      );

      course.status = result.ok ? "ok" : "err";
      course.message = result.message;
      if (result.ok) successCount++;
      renderCourses();
    }

    if (successCount === pendingCourses.length) {
      showBanner("success", `Đăng ký thành công ${successCount}/${pendingCourses.length} môn.`);
    } else {
      showBanner(
        "warn",
        `Hoàn tất: ${successCount}/${pendingCourses.length} môn thành công.`
      );
    }
  } catch (err) {
    showBanner("error", err.message);
  } finally {
    state.isBusy = false;
    el("btn-register-all").disabled = false;
    el("btn-load-captcha").disabled = false;
    renderCourses();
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

async function init() {
  setupTabs();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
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

  state.isDtu = isDtu;
  el("app").classList.remove("hidden");

  if (!isDtu) {
    el("not-dtu-banner").classList.add("show");
  } else if (isSigninPage) {
    showBanner(
      "warn",
      "Bạn đang ở trang Đăng nhập (Signin.aspx). Hãy đăng nhập MyDTU trước rồi mở mục Đăng ký môn học."
    );
  }

  state.tabId = tab?.id || null;

  const detectedTerm = detectTermByDate();
  el("term-select").value = String(detectedTerm.termOrder);
  el("term-auto-hint").textContent = `(tự nhận diện: ${detectedTerm.label})`;

  const saved = await chrome.storage.local.get(STORAGE_KEYS);
  if (saved.studentId) el("student-id").value = saved.studentId;
  if (saved.curriculumId) el("curriculum-id").value = saved.curriculumId;
  if (saved.yearId) el("year-id").value = saved.yearId;
  if (saved.semesterId) el("semester-id").value = saved.semesterId;
  if (Array.isArray(saved.courses)) {
    state.courses = saved.courses.map((code) => ({
      code,
      status: "pending",
      message: "Chờ đăng ký",
    }));
    renderCourses();
  }

  if (isDtu) {
    try {
      const ctxRes = await sendToTab({ type: "GET_CONTEXT" });
      if (ctxRes?.ok && ctxRes.data) {
        const { semesterid, yearid, studentId, curriculumId } = ctxRes.data;
        if (yearid) el("year-id").value = yearid;
        if (semesterid) {
          el("semester-id").value = semesterid;
          // Sync dropdown if yearid & semesterid match offset 1..3
          const offset = Number(semesterid) - Number(el("year-id").value);
          if ([1, 2, 3].includes(offset)) {
            el("term-select").value = String(offset);
          }
        } else if (el("year-id").value && !el("semester-id").value) {
          el("semester-id").value = inferSemesterId(
            el("year-id").value,
            el("term-select").value
          );
        }
        if (studentId && !el("student-id").value) el("student-id").value = studentId;
        if (curriculumId && !el("curriculum-id").value) {
          el("curriculum-id").value = curriculumId;
        }
        await savePrefs();
      }
    } catch (err) {
      showBanner("warn", err.message);
    }
  }

  el("term-select").addEventListener("change", () => {
    const inferred = inferSemesterId(el("year-id").value, el("term-select").value);
    if (inferred) {
      el("semester-id").value = inferred;
      savePrefs();
    }
  });
  el("year-id").addEventListener("change", () => {
    const inferred = inferSemesterId(el("year-id").value, el("term-select").value);
    if (inferred) el("semester-id").value = inferred;
    savePrefs();
  });
  el("semester-id").addEventListener("change", savePrefs);
  el("student-id").addEventListener("change", savePrefs);
  el("curriculum-id").addEventListener("change", savePrefs);
  el("btn-add-course").addEventListener("click", addCoursesFromInput);
  el("course-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") addCoursesFromInput();
  });
  el("btn-import-txt").addEventListener("click", () => {
    el("file-import-txt").click();
  });
  el("file-import-txt").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const added = addCourseCodes(text);
      showBanner(
        added > 0 ? "success" : "warn",
        added > 0
          ? `Đã import ${added} mã lớp từ "${file.name}".`
          : `Không tìm thấy mã lớp mới nào trong "${file.name}".`
      );
    } catch {
      showBanner("error", "Không đọc được file .txt.");
    } finally {
      e.target.value = "";
    }
  });
  el("btn-load-captcha").addEventListener("click", loadCaptcha);
  el("btn-register-all").addEventListener("click", handleRegisterAll);

  initToolsTab({
    showBanner,
    clearBanner,
    sendToTab,
    onUseCombo: (combo, idx) => {
      addCourseCodes(combo.map((c) => c.regCode).join(", "));
      el("tab-btn-reg").click();
      showBanner("success", `Đã nạp ${combo.length} mã lớp từ Tổ hợp #${idx + 1}.`);
    },
  });
}

document.addEventListener("DOMContentLoaded", init);
