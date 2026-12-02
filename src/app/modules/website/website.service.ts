import { Locale, Prisma, type WebsiteSection } from "@prisma/client";
import httpStatus from "http-status";

import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import {
  ICON_OPTIONS,
  LIMITS,
  MEDIA,
  SECTION_DEFINITIONS,
  SETTINGS_ID,
  SOCIAL_KEYS,
  getDefinition,
  type ItemField,
  type SectionContent,
  type SectionDefinition,
  type SectionField,
  type SectionItem,
} from "./website.constant";
import { WebsiteStorage, sniffImage } from "./website.storage";

type Actor = { id: string; role: string };

const LOCALES: Locale[] = [Locale.EN, Locale.FR];
const SECTION_FIELDS: SectionField[] = [
  "eyebrow",
  "title",
  "subtitle",
  "body",
  "imageUrl",
  "buttonText",
  "buttonUrl",
];

const toLocale = (value: unknown): Locale =>
  String(value ?? "").toUpperCase() === "FR" ? Locale.FR : Locale.EN;

// =====================================================================
// Validation helpers
// =====================================================================

const text = (value: unknown, max: number, label: string): string | null => {
  if (value === undefined || value === null) return null;
  const s = String(value).replace(/\r\n/g, "\n").trim();
  if (!s) return null;
  if (s.length > max) {
    throw new ApiError(httpStatus.BAD_REQUEST, `${label} is too long (max ${max} characters)`);
  }
  return s;
};

/** links: #anchor, /page, https://…, mailto:, tel:. Never javascript: */
const link = (value: unknown, label: string): string | null => {
  const s = text(value, LIMITS.url, label);
  if (!s) return null;
  if (/^(#|\/(?!\/))/.test(s)) return s;
  if (/^(mailto:|tel:)/i.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
  } catch {
    /* fall through */
  }
  throw new ApiError(
    httpStatus.BAD_REQUEST,
    `${label} must be a web link (https://…), a page (/contact) or an anchor (#quote)`,
  );
};

/** pictures: https://… or a local upload path (/uploads/…) */
const imageLink = (value: unknown, label: string): string | null => {
  const s = text(value, LIMITS.url, label);
  if (!s) return null;
  if (/^\/uploads\//.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
  } catch {
    /* fall through */
  }
  throw new ApiError(httpStatus.BAD_REQUEST, `${label} must be an image link`);
};

const color = (value: unknown, label: string): string | null => {
  const s = text(value, 9, label);
  if (!s) return null;
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
    throw new ApiError(httpStatus.BAD_REQUEST, `${label} must be a hex colour like #f26b1d`);
  }
  return s.toLowerCase();
};

const email = (value: unknown): string | null => {
  const s = text(value, 254, "Email");
  if (!s) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Enter a valid email");
  }
  return s.toLowerCase();
};

/** accepts the embed URL or the whole <iframe …> code copied from Google Maps */
const mapEmbed = (value: unknown): string | null => {
  let s = text(value, 3000, "Map");
  if (!s) return null;
  const fromIframe = s.match(/src=["']([^"']+)["']/i);
  if (fromIframe) s = fromIframe[1];
  if (!/^https:\/\/(www\.)?google\.[a-z.]+\/maps\/embed\?/i.test(s)) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Paste the Google Maps embed link (Share → Embed a map → copy HTML)",
    );
  }
  return s;
};

const analyticsId = (value: unknown): string | null => {
  const s = text(value, 40, "Google Analytics ID");
  if (!s) return null;
  if (!/^(G|GT|UA|AW)-[A-Z0-9-]+$/i.test(s)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Google Analytics ID looks like G-XXXXXXXXXX");
  }
  return s.toUpperCase();
};

const socialLinks = (value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull => {
  if (value === null || value === undefined || value === "") return Prisma.DbNull;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "socialLinks must be an object");
  }
  const out: Record<string, string> = {};
  for (const key of SOCIAL_KEYS) {
    const v = link((value as Record<string, unknown>)[key], `${key} link`);
    if (v) {
      if (!/^https?:\/\//.test(v)) {
        throw new ApiError(httpStatus.BAD_REQUEST, `${key} link must start with https://`);
      }
      out[key] = v;
    }
  }
  return Object.keys(out).length ? out : Prisma.DbNull;
};

// =====================================================================
// Content merge: saved row → (field empty) → default for that language
// =====================================================================

const rowToContent = (row: WebsiteSection | undefined): SectionContent => {
  if (!row) return {};
  const content: SectionContent = {};
  for (const f of SECTION_FIELDS) {
    const v = row[f];
    if (v) content[f] = v;
  }
  if (Array.isArray(row.items)) content.items = row.items as SectionItem[];
  return content;
};

const mergeContent = (def: SectionDefinition, locale: Locale, row?: WebsiteSection) => {
  const saved = rowToContent(row);
  const fallback = def.defaults[locale] ?? def.defaults.EN;
  const merged: SectionContent = {};

  for (const f of Object.keys(def.fields) as SectionField[]) {
    merged[f] = saved[f] ?? fallback[f] ?? "";
  }
  if (def.items) {
    merged.items = row && Array.isArray(row.items) ? saved.items : (fallback.items ?? []);
  }
  return merged;
};

// =====================================================================
// PUBLIC — everything the website needs in one call (cached)
// =====================================================================

const cache = new Map<Locale, { at: number; data: unknown }>();
const CACHE_MS = 60 * 1000;
const clearCache = () => cache.clear();

const publicSettings = (s: Awaited<ReturnType<typeof prisma.websiteSetting.findUnique>>) => ({
  siteName: s?.siteName ?? "Gilbrice Blocks",
  tagline: s?.tagline ?? null,
  logoUrl: s?.logoUrl ?? null,
  logoDarkUrl: s?.logoDarkUrl ?? null,
  faviconUrl: s?.faviconUrl ?? null,
  primaryColor: s?.primaryColor ?? null,
  secondaryColor: s?.secondaryColor ?? null,
  email: s?.email ?? null,
  phone: s?.phone ?? null,
  whatsapp: s?.whatsapp ?? null,
  address: s?.address ?? null,
  businessHours: s?.businessHours ?? null,
  mapEmbedUrl: s?.mapEmbedUrl ?? null,
  socialLinks: (s?.socialLinks as Record<string, string> | null) ?? {},
  seo: {
    title: s?.metaTitle ?? s?.siteName ?? "Gilbrice Blocks",
    description: s?.metaDescription ?? null,
    keywords: s?.metaKeywords ?? null,
    ogImageUrl: s?.ogImageUrl ?? null,
  },
  googleAnalyticsId: s?.googleAnalyticsId ?? null,
});

const getPublicContent = async (localeInput: unknown) => {
  const locale = toLocale(localeInput);
  const hit = cache.get(locale);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  const [settings, rows] = await Promise.all([
    prisma.websiteSetting.findUnique({ where: { id: SETTINGS_ID } }),
    prisma.websiteSection.findMany({ where: { locale: { in: [locale, Locale.EN] } } }),
  ]);

  const sections: Record<string, (SectionContent & { isVisible: true }) | { isVisible: false }> = {};

  for (const def of SECTION_DEFINITIONS) {
    const own = rows.find((r) => r.key === def.key && r.locale === locale);
    const visible = own ? own.isVisible : (rows.find((r) => r.key === def.key)?.isVisible ?? true);
    sections[def.key] = visible
      ? { ...mergeContent(def, locale, own), isVisible: true }
      : { isVisible: false };
  }

  const data = { locale, settings: publicSettings(settings), sections };
  cache.set(locale, { at: Date.now(), data });
  return data;
};

// =====================================================================
// STAFF — settings
// =====================================================================

const getSettings = async () => {
  const s = await prisma.websiteSetting.findUnique({ where: { id: SETTINGS_ID } });
  return s ?? { id: SETTINGS_ID };
};

const updateSettings = async (payload: Record<string, unknown>, actor: Actor) => {
  const data: Prisma.WebsiteSettingUncheckedCreateInput = { id: SETTINGS_ID };
  const has = (k: string) => Object.prototype.hasOwnProperty.call(payload, k);

  // only fields present in the body are changed
  if (has("siteName")) data.siteName = text(payload.siteName, 120, "Site name");
  if (has("tagline")) data.tagline = text(payload.tagline, 200, "Tagline");
  if (has("logoUrl")) data.logoUrl = imageLink(payload.logoUrl, "Logo");
  if (has("logoDarkUrl")) data.logoDarkUrl = imageLink(payload.logoDarkUrl, "Dark logo");
  if (has("faviconUrl")) data.faviconUrl = imageLink(payload.faviconUrl, "Favicon");
  if (has("primaryColor")) data.primaryColor = color(payload.primaryColor, "Primary colour");
  if (has("secondaryColor")) data.secondaryColor = color(payload.secondaryColor, "Secondary colour");
  if (has("email")) data.email = email(payload.email);
  if (has("phone")) data.phone = text(payload.phone, 40, "Phone");
  if (has("whatsapp")) data.whatsapp = text(payload.whatsapp, 40, "WhatsApp");
  if (has("address")) data.address = text(payload.address, 300, "Address");
  if (has("businessHours")) data.businessHours = text(payload.businessHours, 160, "Business hours");
  if (has("mapEmbedUrl")) data.mapEmbedUrl = mapEmbed(payload.mapEmbedUrl);
  if (has("socialLinks")) data.socialLinks = socialLinks(payload.socialLinks);
  if (has("metaTitle")) data.metaTitle = text(payload.metaTitle, 70, "Meta title");
  if (has("metaDescription")) data.metaDescription = text(payload.metaDescription, 170, "Meta description");
  if (has("metaKeywords")) data.metaKeywords = text(payload.metaKeywords, 300, "Meta keywords");
  if (has("ogImageUrl")) data.ogImageUrl = imageLink(payload.ogImageUrl, "Share picture");
  if (has("googleAnalyticsId")) data.googleAnalyticsId = analyticsId(payload.googleAnalyticsId);
  data.updatedBy = actor.id;

  const { id: _id, ...update } = data;

  const result = await prisma.$transaction(async (tx) => {
    const old = await tx.websiteSetting.findUnique({ where: { id: SETTINGS_ID } });
    const saved = await tx.websiteSetting.upsert({
      where: { id: SETTINGS_ID },
      create: data,
      update,
    });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "UPDATE_WEBSITE_SETTINGS",
        entity: "WebsiteSetting",
        entityId: SETTINGS_ID,
        oldData: old ? (JSON.parse(JSON.stringify(old)) as Prisma.InputJsonValue) : Prisma.DbNull,
        newData: JSON.parse(JSON.stringify(update)) as Prisma.InputJsonValue,
      },
    });
    return saved;
  });

  clearCache();
  return result;
};

// =====================================================================
// STAFF — sections
// =====================================================================

const definitionsForEditor = () => ({
  icons: ICON_OPTIONS,
  socialKeys: SOCIAL_KEYS,
  sections: SECTION_DEFINITIONS.map(({ defaults: _d, ...rest }) => rest),
});

const listSections = async (localeInput: unknown) => {
  const locale = toLocale(localeInput);
  const rows = await prisma.websiteSection.findMany({ where: { locale } });

  return SECTION_DEFINITIONS.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    return {
      key: def.key,
      page: def.page,
      label: def.label,
      description: def.description,
      locale,
      isCustomized: !!row,
      isVisible: row?.isVisible ?? true,
      updatedAt: row?.updatedAt ?? null,
      content: mergeContent(def, locale, row),
    };
  });
};

const getSection = async (key: string, localeInput: unknown) => {
  const def = getDefinition(key);
  if (!def) throw new ApiError(httpStatus.NOT_FOUND, "Unknown website section");
  const locale = toLocale(localeInput);
  const row = await prisma.websiteSection.findUnique({
    where: { key_locale: { key, locale } },
  });
  const { defaults: _d, ...definition } = def;
  return {
    definition,
    locale,
    isCustomized: !!row,
    isVisible: row?.isVisible ?? true,
    updatedAt: row?.updatedAt ?? null,
    content: mergeContent(def, locale, row ?? undefined),
    defaults: def.defaults[locale],
  };
};

const cleanItems = (def: SectionDefinition, raw: unknown): SectionItem[] => {
  if (!def.items) return [];
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ApiError(httpStatus.BAD_REQUEST, "items must be a list");

  const allowed = Object.keys(def.items.fields) as ItemField[];
  const items = raw
    .map((item, i) => {
      if (!item || typeof item !== "object") {
        throw new ApiError(httpStatus.BAD_REQUEST, `${def.items!.label} ${i + 1} is invalid`);
      }
      const src = item as Record<string, unknown>;
      const out: SectionItem = {};
      for (const f of allowed) {
        const label = `${def.items!.label} ${i + 1} ${def.items!.fields[f]}`;
        const v =
          f === "url"
            ? link(src[f], label)
            : f === "imageUrl"
              ? imageLink(src[f], label)
              : f === "icon"
                ? text(src[f], 40, label)
                : text(src[f], f === "text" ? LIMITS.itemText : LIMITS.short, label);
        if (f === "icon" && v && !(ICON_OPTIONS as readonly string[]).includes(v)) {
          throw new ApiError(httpStatus.BAD_REQUEST, `${label}: unknown icon "${v}"`);
        }
        if (v) out[f] = v;
      }
      return out;
    })
    // drop completely empty rows the editor may send
    .filter((item) => Object.keys(item).length > 0);

  if (items.length > def.items.max) {
    throw new ApiError(httpStatus.BAD_REQUEST, `Maximum ${def.items.max} × ${def.items.label}`);
  }
  if (def.items.min && items.length < def.items.min) {
    throw new ApiError(httpStatus.BAD_REQUEST, `At least ${def.items.min} × ${def.items.label}`);
  }
  return items;
};

const saveSection = async (
  key: string,
  localeInput: unknown,
  payload: Record<string, unknown>,
  actor: Actor,
) => {
  const def = getDefinition(key);
  if (!def) throw new ApiError(httpStatus.NOT_FOUND, "Unknown website section");
  const locale = toLocale(localeInput);

  const data: Record<string, unknown> = {};
  for (const f of SECTION_FIELDS) {
    if (!(f in def.fields)) continue; // ignore fields this section doesn't have
    if (!(f in payload)) continue; // not sent → keep what is saved
    const label = def.fields[f] ?? f;
    data[f] =
      f === "buttonUrl"
        ? link(payload[f], label)
        : f === "imageUrl"
          ? imageLink(payload[f], label)
          : text(
              payload[f],
              f === "body"
                ? LIMITS.body
                : f === "subtitle"
                  ? LIMITS.subtitle
                  : f === "title"
                    ? LIMITS.title
                    : LIMITS.short,
              label,
            );
  }
  // items not sent → keep the saved list; [] → explicitly empty
  const items = def.items && payload.items !== undefined ? cleanItems(def, payload.items) : undefined;
  const isVisible = typeof payload.isVisible === "boolean" ? payload.isVisible : undefined;

  const result = await prisma.$transaction(async (tx) => {
    const old = await tx.websiteSection.findUnique({ where: { key_locale: { key, locale } } });
    const saved = await tx.websiteSection.upsert({
      where: { key_locale: { key, locale } },
      create: {
        key,
        locale,
        ...data,
        ...(items !== undefined && { items: items as Prisma.InputJsonValue }),
        ...(isVisible !== undefined && { isVisible }),
        updatedBy: actor.id,
      },
      update: {
        ...data,
        ...(items !== undefined && { items: items as Prisma.InputJsonValue }),
        ...(isVisible !== undefined && { isVisible }),
        updatedBy: actor.id,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: old ? "UPDATE_WEBSITE_SECTION" : "CREATE_WEBSITE_SECTION",
        entity: "WebsiteSection",
        entityId: `${key}:${locale}`,
        oldData: old ? (JSON.parse(JSON.stringify(old)) as Prisma.InputJsonValue) : Prisma.DbNull,
        newData: JSON.parse(JSON.stringify({ ...data, items })) as Prisma.InputJsonValue,
      },
    });
    return saved;
  });

  clearCache();
  return getSection(result.key, result.locale);
};

/** Show / hide a section in every language at once */
const setVisibility = async (key: string, isVisible: unknown, actor: Actor) => {
  if (!getDefinition(key)) throw new ApiError(httpStatus.NOT_FOUND, "Unknown website section");
  if (typeof isVisible !== "boolean") {
    throw new ApiError(httpStatus.BAD_REQUEST, "isVisible must be true or false");
  }

  await prisma.$transaction(async (tx) => {
    for (const locale of LOCALES) {
      await tx.websiteSection.upsert({
        where: { key_locale: { key, locale } },
        create: { key, locale, isVisible, updatedBy: actor.id },
        update: { isVisible, updatedBy: actor.id },
      });
    }
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: isVisible ? "SHOW_WEBSITE_SECTION" : "HIDE_WEBSITE_SECTION",
        entity: "WebsiteSection",
        entityId: key,
      },
    });
  });

  clearCache();
  return { key, isVisible };
};

/** Back to the default text for one language */
const resetSection = async (key: string, localeInput: unknown, actor: Actor) => {
  if (!getDefinition(key)) throw new ApiError(httpStatus.NOT_FOUND, "Unknown website section");
  const locale = toLocale(localeInput);

  await prisma.$transaction(async (tx) => {
    const old = await tx.websiteSection.findUnique({ where: { key_locale: { key, locale } } });
    if (!old) return;
    // keep the visibility choice, drop the custom text
    await tx.websiteSection.update({
      where: { key_locale: { key, locale } },
      data: {
        eyebrow: null,
        title: null,
        subtitle: null,
        body: null,
        imageUrl: null,
        buttonText: null,
        buttonUrl: null,
        items: Prisma.DbNull,
        updatedBy: actor.id,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "RESET_WEBSITE_SECTION",
        entity: "WebsiteSection",
        entityId: `${key}:${locale}`,
        oldData: JSON.parse(JSON.stringify(old)) as Prisma.InputJsonValue,
      },
    });
  });

  clearCache();
  return getSection(key, locale);
};

// =====================================================================
// STAFF — media library
// =====================================================================

const uploadMedia = async (
  file: { buffer: Buffer; originalname: string; size: number } | undefined,
  alt: unknown,
  actor: Actor,
) => {
  if (!file) throw new ApiError(httpStatus.BAD_REQUEST, "Choose a picture to upload");
  if (file.size > MEDIA.maxBytes) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Picture is too big (max 5 MB)");
  }

  const kind = sniffImage(file.buffer);
  if (!kind || !MEDIA.mimeTypes.includes(kind.mime)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Only JPG, PNG, WEBP, GIF or ICO pictures are allowed");
  }

  const stored = await WebsiteStorage.save(file.buffer, kind.ext, kind.mime);

  try {
    return await prisma.websiteMedia.create({
      data: {
        url: stored.url,
        storageKey: stored.storageKey,
        fileName: file.originalname.replace(/[^\w.\- ]+/g, "_").slice(0, 150),
        mimeType: kind.mime,
        size: file.size,
        width: stored.width ?? kind.width ?? null,
        height: stored.height ?? kind.height ?? null,
        alt: text(alt, 200, "Alt text"),
        uploadedBy: actor.id,
      },
    });
  } catch (error) {
    await WebsiteStorage.remove(stored.storageKey); // don't leave orphan files
    throw error;
  }
};

const listMedia = async (query: { page?: unknown; limit?: unknown; searchTerm?: unknown }) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(60, Math.max(1, Number(query.limit) || 24));
  const search = text(query.searchTerm, 100, "Search");

  const where: Prisma.WebsiteMediaWhereInput = search
    ? {
        OR: [
          { fileName: { contains: search, mode: "insensitive" } },
          { alt: { contains: search, mode: "insensitive" } },
        ],
      }
    : {};

  const [data, total] = await Promise.all([
    prisma.websiteMedia.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.websiteMedia.count({ where }),
  ]);
  return { meta: { page, limit, total, totalPage: Math.max(1, Math.ceil(total / limit)) }, data };
};

const updateMedia = async (id: string, payload: { alt?: unknown }) => {
  const exists = await prisma.websiteMedia.findUnique({ where: { id } });
  if (!exists) throw new ApiError(httpStatus.NOT_FOUND, "Picture not found");
  return prisma.websiteMedia.update({
    where: { id },
    data: { alt: text(payload.alt, 200, "Alt text") },
  });
};

/** Where is this picture used? (settings + any section, any language) */
const findUsage = async (url: string) => {
  const [settings, sections] = await Promise.all([
    prisma.websiteSetting.findUnique({ where: { id: SETTINGS_ID } }),
    prisma.websiteSection.findMany(),
  ]);
  const used: string[] = [];
  if (settings) {
    for (const f of ["logoUrl", "logoDarkUrl", "faviconUrl", "ogImageUrl"] as const) {
      if (settings[f] === url) used.push(`Settings → ${f}`);
    }
  }
  for (const s of sections) {
    if (s.imageUrl === url || JSON.stringify(s.items ?? []).includes(JSON.stringify(url))) {
      used.push(`${getDefinition(s.key)?.label ?? s.key} (${s.locale})`);
    }
  }
  return used;
};

const deleteMedia = async (id: string, force: boolean, actor: Actor) => {
  const media = await prisma.websiteMedia.findUnique({ where: { id } });
  if (!media) throw new ApiError(httpStatus.NOT_FOUND, "Picture not found");

  const usedIn = await findUsage(media.url);
  if (usedIn.length && !force) {
    throw new ApiError(
      httpStatus.CONFLICT,
      `This picture is used in: ${usedIn.join(", ")}. Replace it there first.`,
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.websiteMedia.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "DELETE_WEBSITE_MEDIA",
        entity: "WebsiteMedia",
        entityId: id,
        oldData: JSON.parse(JSON.stringify(media)) as Prisma.InputJsonValue,
      },
    });
  });
  await WebsiteStorage.remove(media.storageKey);
  return { id, deleted: true };
};

// =====================================================================

export const WebsiteServices = {
  getPublicContent,
  getSettings,
  updateSettings,
  definitionsForEditor,
  listSections,
  getSection,
  saveSection,
  setVisibility,
  resetSection,
  uploadMedia,
  listMedia,
  updateMedia,
  deleteMedia,
  /** exposed for tests */
  _clearCache: clearCache,
};
