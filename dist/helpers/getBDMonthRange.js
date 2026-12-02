"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getBDMonthRange = void 0;
// utils/dateRange.ts
const date_fns_tz_1 = require("date-fns-tz");
const BD_TZ = "Asia/Dhaka";
const getBDMonthRange = (year, month) => {
    // BD midnight start of month
    const monthStartBD = new Date(year, month - 1, 1, 0, 0, 0, 0);
    // BD 23:59:59 end of month
    const monthEndBD = new Date(year, month, 0, 23, 59, 59, 999);
    // convert BD local time → UTC for DB query
    const monthStartUTC = (0, date_fns_tz_1.zonedTimeToUtc)(monthStartBD, BD_TZ);
    const monthEndUTC = (0, date_fns_tz_1.zonedTimeToUtc)(monthEndBD, BD_TZ);
    return { monthStartUTC, monthEndUTC };
};
exports.getBDMonthRange = getBDMonthRange;
