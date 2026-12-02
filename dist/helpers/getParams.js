"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getParam = void 0;
const getParam = (param) => {
    if (Array.isArray(param)) {
        throw new Error("Invalid route parameter");
    }
    return param;
};
exports.getParam = getParam;
