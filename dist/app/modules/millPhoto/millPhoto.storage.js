"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillPhotoStorage = exports.sniffImage = void 0;
const crypto_1 = __importDefault(require("crypto"));
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const imageStorage_1 = require("./imageStorage");
Object.defineProperty(exports, "sniffImage", { enumerable: true, get: function () { return imageStorage_1.sniffImage; } });
const cloudinaryEnabled = () => !!(process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET);
const cloudinarySign = (params) => {
    const toSign = Object.keys(params)
        .sort()
        .map((k) => `${k}=${params[k]}`)
        .join("&");
    return crypto_1.default
        .createHash("sha1")
        .update(toSign + process.env.CLOUDINARY_API_SECRET)
        .digest("hex");
};
const uploadDir = () => path_1.default.resolve(process.env.UPLOAD_DIR || "uploads");
exports.MillPhotoStorage = {
    async save(buf, ext, mime, folder) {
        const id = crypto_1.default.randomBytes(10).toString("hex");
        if (cloudinaryEnabled()) {
            const timestamp = String(Math.floor(Date.now() / 1000));
            const params = { folder: `mill/${folder}`, public_id: id, timestamp };
            const form = new FormData();
            form.append("file", new Blob([new Uint8Array(buf)], { type: mime }), `${id}.${ext}`);
            form.append("api_key", process.env.CLOUDINARY_API_KEY);
            Object.entries(params).forEach(([k, v]) => form.append(k, v));
            form.append("signature", cloudinarySign(params));
            const res = await fetch(`https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`, { method: "POST", body: form });
            if (!res.ok)
                throw new Error(`Cloudinary upload failed: ${await res.text()}`);
            const data = (await res.json());
            return {
                url: data.secure_url,
                storageKey: `cloudinary:${data.public_id}`,
                width: data.width,
                height: data.height,
            };
        }
        const now = new Date();
        const rel = path_1.default.posix.join("mill", folder, String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"), `${id}.${ext}`);
        const abs = path_1.default.join(uploadDir(), rel);
        await promises_1.default.mkdir(path_1.default.dirname(abs), { recursive: true });
        await promises_1.default.writeFile(abs, buf, { flag: "wx" });
        const base = (process.env.PUBLIC_API_URL || "").replace(/\/$/, "");
        return { url: `${base}/uploads/${rel}`, storageKey: `local:${rel}` };
    },
    // deleting works the same for both folders
    remove: imageStorage_1.WebsiteStorage.remove,
};
