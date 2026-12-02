import bwipjs = require("bwip-js");
import QRCode from "qrcode";

// ============================================================
// GENERATE QR CODE
// ============================================================

export const generatePackageQr = async (
  packageCode: string,
): Promise<string> => {
  if (!packageCode?.trim()) {
    throw new Error("Package code is required");
  }

  return QRCode.toDataURL(packageCode.trim(), {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 300,
  });
};

// ============================================================
// GENERATE BARCODE
// ============================================================

export const generatePackageBarcode = async (
  packageCode: string,
): Promise<string> => {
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

// ============================================================
// GENERATE BOTH
// ============================================================

export const generatePackageCodes = async (packageCode: string) => {
  const [qrCode, barcode] = await Promise.all([
    generatePackageQr(packageCode),
    generatePackageBarcode(packageCode),
  ]);

  return {
    packageCode,
    qrCode,
    barcode,
  };
};
