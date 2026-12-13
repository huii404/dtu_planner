/**
 * Infers the current DTU academic term (1, 2, or Summer) from a Date:
 * - Kỳ 1: 01/08 -> 30/11 (and late July 21/07 -> 31/07 preparing for Kỳ 1)
 * - Kỳ 2: 01/12 -> 10/05
 * - Kỳ hè: 11/05 -> 20/07
 */
export function detectTermByDate(date = new Date()) {
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate();

  if (month === 12 || month <= 4 || (month === 5 && day <= 10)) {
    return 2;
  }

  if ((month === 5 && day >= 11) || month === 6 || (month === 7 && day <= 20)) {
    return 3;
  }

  return 1;
}
