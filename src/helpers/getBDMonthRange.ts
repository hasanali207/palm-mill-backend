// utils/dateRange.ts
import { zonedTimeToUtc } from "date-fns-tz";

const BD_TZ = "Asia/Dhaka";

export const getBDMonthRange = (year: number, month: number) => {
  // BD midnight start of month
  const monthStartBD = new Date(year, month - 1, 1, 0, 0, 0, 0);
  // BD 23:59:59 end of month
  const monthEndBD = new Date(year, month, 0, 23, 59, 59, 999);

  // convert BD local time → UTC for DB query
  const monthStartUTC = zonedTimeToUtc(monthStartBD, BD_TZ);
  const monthEndUTC = zonedTimeToUtc(monthEndBD, BD_TZ);

  return { monthStartUTC, monthEndUTC };
};
