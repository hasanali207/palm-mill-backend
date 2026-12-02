"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isSalesRep = void 0;
const isSalesRep = (actor) => {
    return actor?.role === "SALES_REP";
};
exports.isSalesRep = isSalesRep;
