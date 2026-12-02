import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { sniffImage, WebsiteStorage } from "./imageStorage";

/* ==========================================================================
   Same storage as the website pictures (Cloudinary when its ENV is set,
   otherwise local disk served from /uploads), but in a "mill" folder.
   ========================================================================== */

export { sniffImage };

const cloudinaryEnabled = () =>
  !!(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );

const cloudinarySign = (params: Record<string, string>) => {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto
    .createHash("sha1")
    .update(toSign + process.env.CLOUDINARY_API_SECRET)
    .digest("hex");
};

const uploadDir = () => path.resolve(process.env.UPLOAD_DIR || "uploads");

export const MillPhotoStorage = {
  async save(buf: Buffer, ext: string, mime: string, folder: string) {
    const id = crypto.randomBytes(10).toString("hex");

    if (cloudinaryEnabled()) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const params = { folder: `mill/${folder}`, public_id: id, timestamp };
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(buf)], { type: mime }), `${id}.${ext}`);
      form.append("api_key", process.env.CLOUDINARY_API_KEY!);
      Object.entries(params).forEach(([k, v]) => form.append(k, v));
      form.append("signature", cloudinarySign(params));

      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`,
        { method: "POST", body: form },
      );
      if (!res.ok) throw new Error(`Cloudinary upload failed: ${await res.text()}`);
      const data = (await res.json()) as {
        secure_url: string;
        public_id: string;
        width?: number;
        height?: number;
      };
      return {
        url: data.secure_url,
        storageKey: `cloudinary:${data.public_id}`,
        width: data.width,
        height: data.height,
      };
    }

    const now = new Date();
    const rel = path.posix.join(
      "mill",
      folder,
      String(now.getFullYear()),
      String(now.getMonth() + 1).padStart(2, "0"),
      `${id}.${ext}`,
    );
    const abs = path.join(uploadDir(), rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, buf, { flag: "wx" });

    const base = (process.env.PUBLIC_API_URL || "").replace(/\/$/, "");
    return { url: `${base}/uploads/${rel}`, storageKey: `local:${rel}` };
  },

  // deleting works the same for both folders
  remove: WebsiteStorage.remove,
};
