/**
 * Infers the current DTU academic term (1, 2, or Summer) from a Date:
 * - Kỳ 1: 01/08 -> 10/12 (and late July 21/07 -> 31/07 preparing for Kỳ 1)
 * - Kỳ 2: 11/12 -> 10/05
 * - Kỳ hè: 11/05 -> 20/07
 */
export function detectTermByDate(date = new Date()) {
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate();

  if ((month === 12 && day >= 11) || month <= 4 || (month === 5 && day <= 10)) {
    return { termOrder: 2, label: "Học kỳ 2 (giữa T12 – đầu T5)" };
  }

  if ((month === 5 && day >= 11) || month === 6 || (month === 7 && day <= 20)) {
    return { termOrder: 3, label: "Học kỳ Hè (giữa T5 – giữa T7)" };
  }

  return { termOrder: 1, label: "Học kỳ 1 (T8 – đầu T12)" };
}

/**
 * Computes MyDTU semesterId from yearId and termOrder (1, 2, 3),
 * matching MyDTU's DB pattern (e.g. year 65 -> Hè 68; year 74 -> HK2 76).
 */
export function inferSemesterId(yearId, termOrder) {
  const y = Number(yearId);
  const t = Number(termOrder);
  if (!Number.isFinite(y) || y <= 0 || ![1, 2, 3].includes(t)) {
    return "";
  }
  return String(y + t);
}
