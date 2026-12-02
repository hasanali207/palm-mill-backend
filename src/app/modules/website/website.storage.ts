import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

/* ==========================================================================
   Where uploaded website pictures are stored.

   • Cloudinary — when CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and
     CLOUDINARY_API_SECRET are set (recommended on Render/Vercel/Railway,
     where the disk is wiped on every deploy).
   • Local disk — otherwise. Files go to  <UPLOAD_DIR>/website/YYYY/MM/
     and are served by  app.use("/uploads", express.static(UPLOAD_DIR)).

   ENV
     UPLOAD_DIR       default "uploads"
     PUBLIC_API_URL   e.g. https://api.gilbricelogistics.com  (used to build
                      absolute URLs for local files; leave empty for relative)
   ========================================================================== */

export type StoredFile = {
  url: string;
  storageKey: string;
  width?: number;
  height?: number;
};

// --------------------------------------------------------------------------
// Detect the real image type from the first bytes (never trust the name)
// --------------------------------------------------------------------------

export const sniffImage = (
  buf: Buffer,
): { mime: string; ext: string; width?: number; height?: number } | null => {
  if (buf.length < 12) return null;

  // PNG
  if (buf.readUInt32BE(0) === 0x89504e47) {
    return { mime: "image/png", ext: "png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF
  if (buf.toString("ascii", 0, 3) === "GIF") {
    return { mime: "image/gif", ext: "gif", width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WEBP (RIFF....WEBP)
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    let width: number | undefined;
    let height: number | undefined;
    if (chunk === "VP8X") {
      width = 1 + buf.readUIntLE(24, 3);
      height = 1 + buf.readUIntLE(27, 3);
    } else if (chunk === "VP8 ") {
      width = buf.readUInt16LE(26) & 0x3fff;
      height = buf.readUInt16LE(28) & 0x3fff;
    } else if (chunk === "VP8L") {
      const b = buf.readUInt32LE(21);
      width = (b & 0x3fff) + 1;
      height = ((b >> 14) & 0x3fff) + 1;
    }
    return { mime: "image/webp", ext: "webp", width, height };
  }
  // ICO
  if (buf.readUInt32BE(0) === 0x00000100) {
    return { mime: "image/x-icon", ext: "ico", width: buf[6] || 256, height: buf[7] || 256 };
  }
  // JPEG — walk the markers to find the size
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return {
          mime: "image/jpeg",
          ext: "jpg",
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7),
        };
      }
      i += 2 + len;
    }
    return { mime: "image/jpeg", ext: "jpg" };
  }
  return null;
};

// --------------------------------------------------------------------------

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

// --------------------------------------------------------------------------

export const WebsiteStorage = {
  driver: () => (cloudinaryEnabled() ? "cloudinary" : "local"),

  async save(buf: Buffer, ext: string, mime: string): Promise<StoredFile> {
    const id = crypto.randomBytes(10).toString("hex");

    if (cloudinaryEnabled()) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const params = { folder: "gilbrice/website", public_id: id, timestamp };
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

    // ---- local disk ----
    const now = new Date();
    const rel = path.posix.join(
      "website",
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

  async remove(storageKey?: string | null) {
    if (!storageKey) return;

    if (storageKey.startsWith("cloudinary:")) {
      if (!cloudinaryEnabled()) return;
      const public_id = storageKey.slice("cloudinary:".length);
      const timestamp = String(Math.floor(Date.now() / 1000));
      const params = { public_id, timestamp };
      const form = new FormData();
      form.append("api_key", process.env.CLOUDINARY_API_KEY!);
      Object.entries(params).forEach(([k, v]) => form.append(k, v));
      form.append("signature", cloudinarySign(params));
      await fetch(`https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/destroy`, {
        method: "POST",
        body: form,
      }).catch(() => {});
      return;
    }

    if (storageKey.startsWith("local:")) {
      const rel = storageKey.slice("local:".length);
      const root = uploadDir();
      const abs = path.resolve(root, rel);
      // never delete outside the upload folder
      if (!abs.startsWith(root + path.sep)) return;
      await fs.unlink(abs).catch(() => {});
    }
  },
};
