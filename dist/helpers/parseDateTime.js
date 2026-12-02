"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseDateTime = void 0;
const parseDateTime = (dateStr) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d, 0, 0, 0);
};
exports.parseDateTime = parseDateTime;
