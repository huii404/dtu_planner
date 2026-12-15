const BASE_URL = "https://mydtu.duytan.edu.vn";
const ENDPOINTS = {
  temp: `${BASE_URL}/Modules/regonline/ajax/LoadCaptcha.aspx/Temp`,
  loadCaptcha: `${BASE_URL}/Modules/regonline/ajax/LoadCaptcha.aspx`,
  captchaImg: `${BASE_URL}/Modules/portal/JpegImage.aspx`,
  checkCaptcha: `${BASE_URL}/Modules/regonline/ajax/LoadCaptcha.aspx/CheckCapt`,
  addClass: `${BASE_URL}/Modules/regonline/ajax/RegistrationProcessing.aspx/AddClassProcessing`,
};

const REQUEST_TIMEOUT_MS = 10000;
let resumeAt = 0;

async function fetchWithTimeout(url, options = {}, read = null) {
  if (Date.now() < resumeAt) {
    throw Object.assign(new Error("MyDTU yêu cầu chờ đến " + new Date(resumeAt).toLocaleString("vi-VN")), {
      kind: "rate_limit",
    });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...options,
      credentials: "include",
      signal: controller.signal,
    });
    if (response.redirected && url === ENDPOINTS.addClass) {
      throw new Error("MyDTU chuyển hướng sau khi gửi. Hãy đối chiếu kết quả đăng ký.");
    }
    if (/signin\.aspx/i.test(response.url) || response.status === 401) {
      throw Object.assign(new Error("Phiên đăng nhập không hợp lệ. Hãy đăng nhập lại."), { kind: "session" });
    }
    if (response.status === 403) {
      throw Object.assign(new Error("MyDTU từ chối quyền truy cập (403)."), { kind: "forbidden" });
    }
    if (!response.ok) {
      const retry = response.headers?.get("Retry-After");
      if (retry && [429, 503].includes(response.status)) {
        const until = /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
        if (Number.isFinite(until)) resumeAt = Math.max(resumeAt, until);
      }
      const error = new Error("HTTP " + response.status + (retry ? " · Retry-After: " + retry : ""));
      if (response.status === 429) error.kind = "rate_limit";
      throw error;
    }
    return read ? await read(response) : response;
  } finally {
    clearTimeout(timer);
  }
}

async function postPageMethod(url, bodyObj) {
  return fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify(bodyObj),
    },
    (response) => response.json()
  );
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function formatCdate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

/**
 * Attempts to extract semesterid, yearid, studentId, and curriculumId from the current MyDTU page.
 */
function extractPageContext() {
  const params = new URLSearchParams(window.location.search);
  let semesterid = params.get("semesterid") || "";
  let yearid = params.get("yearid") || "";
  let ambiguousTerm = false;

  // If not in current URL, scan links on MyDTU (e.g. menu links to home_registeredall)
  if (!semesterid || !yearid) {
    const registration = new Map();
    const fallback = new Map();
    const regLinks = document.querySelectorAll("a[href*='semesterid=']");
    for (const link of regLinks) {
      try {
        const linkUrl = new URL(link.href, window.location.origin);
        if (linkUrl.origin !== window.location.origin) continue;
        const s = linkUrl.searchParams.get("semesterid");
        const y = linkUrl.searchParams.get("yearid");
        if (
          /^\d+$/.test(s) &&
          /^\d+$/.test(y) &&
          (!semesterid || semesterid === s) &&
          (!yearid || yearid === y)
        ) {
          const terms = /home_registeredall/i.test(linkUrl.href) ? registration : fallback;
          terms.set(y + ":" + s, { yearid: y, semesterid: s });
        }
      } catch {
        // Ignore malformed hrefs
      }
    }
    const terms = registration.size ? registration : fallback;
    ambiguousTerm = terms.size > 1;
    if (terms.size === 1) ({ yearid, semesterid } = terms.values().next().value);
  }

  let studentId = "";
  let curriculumId = "";

  // Try common ASP.NET DOM patterns on MyDTU registration pages
  const regTriggers = document.querySelectorAll(
    // MyDTU also uses Add_Click for the registration button.
    "[onclick*='Add_Click'], [onclick*='AddClass'], [onclick*='DangKy'], a[href*='AddClass']"
  );
  for (const el of regTriggers) {
    const attr = el.getAttribute("onclick") || el.getAttribute("href") || "";
    // Pattern often includes (..., studentId, curriculumId, ...)
    const match = attr.match(/['"]?(\d{8,12})['"]?\s*,\s*['"]?(\d{2,5})['"]?/);
    if (match) {
      studentId = studentId || match[1];
      curriculumId = curriculumId || match[2];
      break;
    }
  }

  // Fallback: look for student ID in header/profile or hidden inputs
  if (!studentId) {
    const hiddenStudent = document.querySelector(
      "input[id*='StudentId' i], input[id*='MaSV' i], input[name*='student' i]"
    );
    if (hiddenStudent?.value) {
      studentId = hiddenStudent.value.trim();
    }
  }

  if (!curriculumId) {
    const hiddenCurr = document.querySelector(
      "input[type='hidden'][id*='Curriculum' i], input[type='hidden'][name*='Curriculum' i], " +
        "select[id*='Curriculum' i], input[id*='Curriculum' i]"
    );
    if (hiddenCurr?.value) {
      curriculumId = hiddenCurr.value.trim();
    }
  }

  return {
    url: window.location.href,
    ambiguousTerm,
    semesterid,
    yearid,
    studentId,
    curriculumId,
  };
}

async function handleLoadCaptcha(classRegCode) {
  // 1. Register termVal in ASP.NET Session if a class code is available
  if (classRegCode) {
    const tempRes = await postPageMethod(ENDPOINTS.temp, { termVal: classRegCode });
    if (String(tempRes?.d) !== "1") {
      throw new Error(`Temp trả về mã không hợp lệ: ${tempRes?.d}`);
    }
  }

  // 2. Initialize captcha in Session
  const loadUrl = `${ENDPOINTS.loadCaptcha}?cdate=${formatCdate()}`;
  await fetchWithTimeout(loadUrl, {}, (response) => response.text());
  const imgUrl = ENDPOINTS.captchaImg + "?t=" + Date.now();
  const buffer = await fetchWithTimeout(imgUrl, {}, (response) => response.arrayBuffer());
  const base64 = arrayBufferToBase64(buffer);
  return {
    ok: true,
    imageDataUrl: `data:image/jpeg;base64,${base64}`,
  };
}

async function handleCheckCaptcha(captcha) {
  const res = await postPageMethod(ENDPOINTS.checkCaptcha, {
    captValue: captcha.trim(),
  });
  return {
    ok: String(res?.d) === "1",
    kind: String(res?.d) === "0" ? "captcha" : "check",
    message: "Không xác minh được Captcha.",
  };
}

function classifyResult(raw) {
  const message = typeof raw === "string" ? raw.trim() : "";
  if (/^(?:đăng ký(?: (?:môn học|lớp))? )?thành công[.!]?$/iu.test(message)) {
    return { ok: true, kind: "ok", message };
  }
  if (
    /captcha|mã xác nhận|mã xác thực/iu.test(message) &&
    /sai|không (?:đúng|hợp lệ|chính xác)|hết hạn|invalid|expired/iu.test(message)
  ) {
    return { ok: false, kind: "captcha", message };
  }
  if (/đăng nhập|hết phiên|phiên .*hết hạn/iu.test(message)) {
    return { ok: false, kind: "session", message };
  }
  if (/^(?:lớp đã đầy|hết chỗ|lớp đã hết chỗ)[.!]?$/iu.test(message)) {
    return { ok: false, kind: "full", message };
  }
  if (/^(?:đăng ký không thành công|trùng lịch)[.!]?$/iu.test(message)) {
    return { ok: false, kind: "rejected", message };
  }
  return { ok: false, kind: "unknown", message: message || "Phản hồi không xác định" };
}

async function handleRegisterClass({ classRegCode, encryptedPara, context }, timings) {
  const current = extractPageContext();
  if (current.ambiguousTerm) {
    return { ok: false, kind: "context", message: "Có nhiều học kỳ. Hãy mở đúng trang đăng ký trên MyDTU." };
  }
  if (
    !context ||
    /signin\.aspx/i.test(current.url) ||
    ["studentId", "curriculumId", "yearid", "semesterid"].some(
      (key) => current[key] && current[key] !== context[key]
    )
  ) {
    return { ok: false, kind: "context", message: "Thông tin MyDTU đã thay đổi. Kiểm tra lại." };
  }
  const start = Date.now();
  try {
    const temp = await postPageMethod(ENDPOINTS.temp, { termVal: classRegCode });
    if (String(temp?.d) !== "1") {
      return { ok: false, kind: "temp", message: "Temp không xác nhận mã lớp." };
    }
  } catch (err) {
    return {
      ok: false,
      kind: err.kind || "temp",
      message: "Temp: " + err.message,
      retryable: err.name === "AbortError" || err.name === "TypeError",
    };
  } finally {
    timings.temp = Date.now() - start;
  }
  // After dispatch, a lost response cannot prove that the server did not commit.
  const dispatched = Date.now();
  try {
    const result = await postPageMethod(ENDPOINTS.addClass, { encryptedPara });
    return classifyResult(result?.d);
  } catch (err) {
    return { ok: false, kind: err.kind || "unknown", message: err.message };
  } finally {
    timings.add = Date.now() - dispatched;
  }
}

// The MyDTU document owns the task even when the sender disappears.
let activeJob = null;
let lastJob = null;
function withRegistrationLock(fn) {
  return navigator.locks.request("dtu-planner-registration", { ifAvailable: true }, lock => {
    if (!lock) throw new Error("Một tab MyDTU khác đang đăng ký. Hãy đợi hoàn tất.");
    return fn();
  });
}

function startJob(request) {
  if (activeJob) throw new Error("Đang đăng ký. Không gửi lại.");
  const { id, key, context } = request;
  if (!id || lastJob?.id === id) throw new Error("Lượt đăng ký này đã được xử lý.");
  const job = { id, key, context };
  job.done = withRegistrationLock(async () => {
    const { runRegistration } = await import(chrome.runtime.getURL("helper/registration.js"));
    return runRegistration(request, {
      storage: chrome.storage.local,
      check: handleCheckCaptcha,
      register: handleRegisterClass,
    });
  }).catch(err => ({ ok: false, message: err.message })).finally(() => {
    lastJob = job;
    activeJob = null;
  });
  activeJob = job;
  return job.done;
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  (async () => {
    try {
      switch (request?.type) {
        case "START_REGISTRATION":
          sendResponse(await startJob(request));
          break;
        case "GET_REGISTRATION":
          sendResponse(activeJob && { id: activeJob.id, key: activeJob.key, context: activeJob.context });
          break;
        case "WAIT_REGISTRATION": {
          const job = [activeJob, lastJob].find(item => item && item.id === request.id);
          sendResponse(job ? await job.done : { ok: false, message: "Hãy đối chiếu kết quả trên MyDTU." });
          break;
        }
        case "GET_CONTEXT":
          sendResponse({ ok: true, data: extractPageContext() });
          break;
        case "LOAD_CAPTCHA":
          sendResponse(await withRegistrationLock(() => handleLoadCaptcha(request.classRegCode)));
          break;
        case "CHECK_CAPTCHA":
          sendResponse(await handleCheckCaptcha(request.captcha));
          break;
        case "REGISTER_CLASS": {
          const timings = {};
          const result = await withRegistrationLock(() => handleRegisterClass(request, timings));
          sendResponse({ ...result, timings });
          break;
        }
        default:
          sendResponse({ ok: false, message: "Unknown message type" });
      }
    } catch (err) {
      const msg =
        err?.name === "AbortError"
          ? "Quá thời gian chờ phản hồi từ MyDTU (timeout 10s)"
          : err?.message || "Lỗi không xác định";
      sendResponse({ ok: false, message: msg });
    }
  })();

  return true; // Bắt buộc trả về true để giữ kênh message mở cho sendResponse bất đồng bộ (MV3)
});
