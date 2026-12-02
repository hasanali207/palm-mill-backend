"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generatePackageCodes = exports.generatePackageBarcode = exports.generatePackageQr = void 0;
const bwipjs = require("bwip-js");
const qrcode_1 = __importDefault(require("qrcode"));
// ============================================================
// GENERATE QR CODE
// ============================================================
const generatePackageQr = async (packageCode) => {
    if (!packageCode?.trim()) {
        throw new Error("Package code is required");
    }
    return qrcode_1.default.toDataURL(packageCode.trim(), {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 300,
    });
};
exports.generatePackageQr = generatePackageQr;
// ============================================================
// GENERATE BARCODE
// ============================================================
const generatePackageBarcode = async (packageCode) => {
    if (!packageCode?.trim()) {
        throw new Error("Package code is required");
    }
    const buffer = await bwipjs.toBuffer({
        bcid: "code128",
        text: packageCode.trim(),
        scale: 3,
        height: 15,
        includetext: true,
        textxalign: "center",
    });
    return `data:image/png;base64,${buffer.toString("base64")}`;
};
exports.generatePackageBarcode = generatePackageBarcode;
// ============================================================
// GENERATE BOTH
// ============================================================
const generatePackageCodes = async (packageCode) => {
    const [qrCode, barcode] = await Promise.all([
        (0, exports.generatePackageQr)(packageCode),
        (0, exports.generatePackageBarcode)(packageCode),
    ]);
    return {
        packageCode,
        qrCode,
        barcode,
    };
};
exports.generatePackageCodes = generatePackageCodes;
