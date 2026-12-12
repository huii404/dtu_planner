const BASE_URL = "https://mydtu.duytan.edu.vn";
const ENDPOINTS = {
  temp: `${BASE_URL}/Modules/regonline/ajax/LoadCaptcha.aspx/Temp`,
  loadCaptcha: `${BASE_URL}/Modules/regonline/ajax/LoadCaptcha.aspx`,
  captchaImg: `${BASE_URL}/Modules/portal/JpegImage.aspx`,
  checkCaptcha: `${BASE_URL}/Modules/regonline/ajax/LoadCaptcha.aspx/CheckCapt`,
  addClass: `${BASE_URL}/Modules/regonline/ajax/RegistrationProcessing.aspx/AddClassProcessing`,
};

const REQUEST_TIMEOUT_MS = 10000;

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      credentials: "include",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function postPageMethod(url, bodyObj) {
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify(bodyObj),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} từ ${new URL(url).pathname}`);
  }
  return res.json();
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

  // If not in current URL, scan links on MyDTU (e.g. menu links to home_registeredall)
  if (!semesterid || !yearid) {
    const regLinks = document.querySelectorAll(
      "a[href*='semesterid='], a[href*='yearid='], a[href*='home_registeredall']"
    );
    for (const link of regLinks) {
      try {
        const linkUrl = new URL(link.href, window.location.origin);
        const s = linkUrl.searchParams.get("semesterid");
        const y = linkUrl.searchParams.get("yearid");
        if (s && !semesterid) semesterid = s;
        if (y && !yearid) yearid = y;
        if (semesterid && yearid) break;
      } catch {
        // Ignore malformed hrefs
      }
    }
  }

  let studentId = "";
  let curriculumId = "";

  // Try common ASP.NET DOM patterns on MyDTU registration pages
  const regTriggers = document.querySelectorAll(
    "[onclick*='AddClass'], [onclick*='DangKy'], a[href*='AddClass']"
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
      "input[id*='Curriculum' i], select[id*='Curriculum' i]"
    );
    if (hiddenCurr?.value) {
      curriculumId = hiddenCurr.value.trim();
    }
  }

  return {
    url: window.location.href,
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
    if (tempRes?.d !== undefined && String(tempRes.d) !== "1") {
      throw new Error(`Temp trả về mã không hợp lệ: ${tempRes.d}`);
    }
  }

  // 2. Initialize captcha in Session
  const loadUrl = `${ENDPOINTS.loadCaptcha}?cdate=${formatCdate()}`;
  const loadRes = await fetchWithTimeout(loadUrl, { method: "GET" });
  if (!loadRes.ok) {
    throw new Error(`LoadCaptcha lỗi HTTP ${loadRes.status}`);
  }
  if (loadRes.url && loadRes.url.toLowerCase().includes("signin.aspx")) {
    throw new Error("Bạn chưa đăng nhập MyDTU. Hãy đăng nhập rồi vào trang Đăng ký môn học.");
  }

  // 3. Fetch captcha JPEG image using same-origin Session cookie
  const imgUrl = `${ENDPOINTS.captchaImg}?t=${Date.now()}`;
  const imgRes = await fetchWithTimeout(imgUrl, { method: "GET" });
  if (!imgRes.ok) {
    throw new Error(`Tải ảnh Captcha lỗi HTTP ${imgRes.status}`);
  }

  const buffer = await imgRes.arrayBuffer();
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
    ok: Number(res?.d) === 1,
    raw: res?.d,
  };
}

async function handleRegisterClass({ classRegCode, encryptedPara }) {
  // Ensure Temp is set for this classRegCode before AddClassProcessing
  await postPageMethod(ENDPOINTS.temp, { termVal: classRegCode });

  const res = await postPageMethod(ENDPOINTS.addClass, { encryptedPara });
  const message = res?.d ?? "Không nhận được phản hồi từ server";
  const success =
    typeof message === "string" &&
    message.toLowerCase().includes("thành công");

  return {
    ok: success,
    message,
  };
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  (async () => {
    try {
      switch (request?.type) {
        case "GET_CONTEXT":
          sendResponse({ ok: true, data: extractPageContext() });
          break;
        case "LOAD_CAPTCHA":
          sendResponse(await handleLoadCaptcha(request.classRegCode));
          break;
        case "CHECK_CAPTCHA":
          sendResponse(await handleCheckCaptcha(request.captcha));
          break;
        case "REGISTER_CLASS":
          sendResponse(await handleRegisterClass(request));
          break;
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

  return true; // Keep message channel open for async sendResponse
});
