import { encryptRegistrationPara } from "./crypto.js";
import { allowedBackup } from "./courseSearch.js";

export function sanitizeBackups(courses) {
  for (const item of courses) {
    if (!item.backup || ["running", "ok", "unknown"].includes(item.status)) continue;
    const choice = item.options?.find(option => option.code === item.backup);
    if (!allowedBackup(item, choice, courses)) item.backup = "";
  }
}

export function queueData(courses) {
  // Never persist server messages, captcha or encrypted payloads.
  return courses.map(({ message, ...data }) => data);
}

export async function runRegistration(job, { storage, check, register }) {
  const { context, captcha, maxRetries, key } = job;
  const { studentId, curriculumId, yearid, semesterid } = context;
  const ids = [studentId, curriculumId, yearid, semesterid];
  if (!ids.every(id => /^\d+$/.test(id)) || key !== "queue:v1:" + ids.join(":") ||
      !captcha || !Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 5) {
    throw new Error("Thông tin đăng ký không hợp lệ.");
  }
  // Read under the cross-tab lock. Never replace newer results with a popup snapshot.
  const courses = (await storage.get(key))[key] || [];
  const codes = courses.map(c => c.code.toUpperCase());
  if (!courses.length || codes.some(code => !/^[A-Z0-9._-]{9,}$/.test(code)) ||
      new Set(codes).size !== codes.length || JSON.stringify(codes) !== JSON.stringify(job.codes) ||
      courses.some(c => ["running", "unknown"].includes(c.status))) {
    throw new Error("Hàng đợi đã thay đổi hoặc có lớp cần đối chiếu trên MyDTU.");
  }
  const pending = courses.filter(c => c.status !== "ok");
  if (!pending.length) throw new Error("Không có môn nào cần đăng ký.");
  const checked = await check(captcha);
  if (!checked.ok) return checked;

  async function save() {
    sanitizeBackups(courses);
    await storage.set({ [key]: queueData(courses) });
  }

  const attempted = new Set();
  async function submit(course, original) {
    const code = course.code;
    const normalized = code.toUpperCase();
    if (attempted.has(normalized) || !/^[A-Z0-9._-]{9,}$/.test(normalized)) {
      throw new Error("Mã lớp trùng hoặc không hợp lệ.");
    }
    attempted.add(normalized);
    course.status = "running";
    await save();
    const start = Date.now();
    const stages = [];
    const encryptedPara = await encryptRegistrationPara(
      [code, yearid, semesterid, studentId, curriculumId, captcha].join(",")
    );
    let result;
    for (let attempt = 0; ; attempt++) {
      const timings = {};
      result = await register({ classRegCode: code, encryptedPara, context }, timings);
      if (timings.temp != null) stages.push("Temp " + timings.temp + " ms");
      if (timings.add != null) stages.push("Add " + timings.add + " ms");
      if (result.kind !== "temp" || !result.retryable || attempt >= maxRetries) break;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    const time = Date.now();
    const history = [...(course.history || []), { time, code, kind: result.kind, ms: time - start, stages }].slice(-20);
    course.status = result.ok ? "ok" : result.kind === "unknown" ? "unknown" : "err";
    if (original) {
      if (result.ok || result.kind === "unknown") {
        course.options = [];
        course.backup = "";
      } else {
        Object.assign(course, original);
        course.status = ["rejected", "full"].includes(result.kind) ? "err" : "pending";
      }
    }
    course.history = history;
    await save();
    return result;
  }

  let success = 0;
  for (const course of pending) {
    let result = await submit(course);
    if (result.kind === "full" && course.backup) {
      const choice = course.options?.find(option => option.code === course.backup);
      if (allowedBackup(course, choice, courses) && !codes.includes(choice.code.toUpperCase()) &&
          !attempted.has(choice.code.toUpperCase())) {
        const original = { ...course };
        Object.assign(course, choice);
        result = await submit(course, original);
      }
    }
    if (result.ok) success++;
    else if (!["rejected", "full"].includes(result.kind)) {
      return { ...result, message: "Đã dừng ở " + course.code + ". " + result.message };
    }
  }
  const ok = success === pending.length;
  return { ok, message: ok ? `Đăng ký thành công ${success}/${pending.length} môn.`
    : `Hoàn tất: ${success}/${pending.length} môn thành công.` };
}
