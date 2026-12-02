"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebsiteServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const website_constant_1 = require("./website.constant");
const website_storage_1 = require("./website.storage");
const LOCALES = [client_1.Locale.EN, client_1.Locale.FR];
const SECTION_FIELDS = [
    "eyebrow",
    "title",
    "subtitle",
    "body",
    "imageUrl",
    "buttonText",
    "buttonUrl",
];
const toLocale = (value) => String(value ?? "").toUpperCase() === "FR" ? client_1.Locale.FR : client_1.Locale.EN;
// =====================================================================
// Validation helpers
// =====================================================================
const text = (value, max, label) => {
    if (value === undefined || value === null)
        return null;
    const s = String(value).replace(/\r\n/g, "\n").trim();
    if (!s)
        return null;
    if (s.length > max) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label} is too long (max ${max} characters)`);
    }
    return s;
};
/** links: #anchor, /page, https://…, mailto:, tel:. Never javascript: */
const link = (value, label) => {
    const s = text(value, website_constant_1.LIMITS.url, label);
    if (!s)
        return null;
    if (/^(#|\/(?!\/))/.test(s))
        return s;
    if (/^(mailto:|tel:)/i.test(s))
        return s;
    try {
        const u = new URL(s);
        if (u.protocol === "https:" || u.protocol === "http:")
            return u.toString();
    }
    catch {
        /* fall through */
    }
    throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label} must be a web link (https://…), a page (/contact) or an anchor (#quote)`);
};
/** pictures: https://… or a local upload path (/uploads/…) */
const imageLink = (value, label) => {
    const s = text(value, website_constant_1.LIMITS.url, label);
    if (!s)
        return null;
    if (/^\/uploads\//.test(s))
        return s;
    try {
        const u = new URL(s);
        if (u.protocol === "https:" || u.protocol === "http:")
            return u.toString();
    }
    catch {
        /* fall through */
    }
    throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label} must be an image link`);
};
const color = (value, label) => {
    const s = text(value, 9, label);
    if (!s)
        return null;
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label} must be a hex colour like #f26b1d`);
    }
    return s.toLowerCase();
};
const email = (value) => {
    const s = text(value, 254, "Email");
    if (!s)
        return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Enter a valid email");
    }
    return s.toLowerCase();
};
/** accepts the embed URL or the whole <iframe …> code copied from Google Maps */
const mapEmbed = (value) => {
    let s = text(value, 3000, "Map");
    if (!s)
        return null;
    const fromIframe = s.match(/src=["']([^"']+)["']/i);
    if (fromIframe)
        s = fromIframe[1];
    if (!/^https:\/\/(www\.)?google\.[a-z.]+\/maps\/embed\?/i.test(s)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Paste the Google Maps embed link (Share → Embed a map → copy HTML)");
    }
    return s;
};
const analyticsId = (value) => {
    const s = text(value, 40, "Google Analytics ID");
    if (!s)
        return null;
    if (!/^(G|GT|UA|AW)-[A-Z0-9-]+$/i.test(s)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Google Analytics ID looks like G-XXXXXXXXXX");
    }
    return s.toUpperCase();
};
const socialLinks = (value) => {
    if (value === null || value === undefined || value === "")
        return client_1.Prisma.DbNull;
    if (typeof value !== "object" || Array.isArray(value)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "socialLinks must be an object");
    }
    const out = {};
    for (const key of website_constant_1.SOCIAL_KEYS) {
        const v = link(value[key], `${key} link`);
        if (v) {
            if (!/^https?:\/\//.test(v)) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${key} link must start with https://`);
            }
            out[key] = v;
        }
    }
    return Object.keys(out).length ? out : client_1.Prisma.DbNull;
};
// =====================================================================
// Content merge: saved row → (field empty) → default for that language
// =====================================================================
const rowToContent = (row) => {
    if (!row)
        return {};
    const content = {};
    for (const f of SECTION_FIELDS) {
        const v = row[f];
        if (v)
            content[f] = v;
    }
    if (Array.isArray(row.items))
        content.items = row.items;
    return content;
};
const mergeContent = (def, locale, row) => {
    const saved = rowToContent(row);
    const fallback = def.defaults[locale] ?? def.defaults.EN;
    const merged = {};
    for (const f of Object.keys(def.fields)) {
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
const cache = new Map();
const CACHE_MS = 60 * 1000;
const clearCache = () => cache.clear();
const publicSettings = (s) => ({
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
    socialLinks: s?.socialLinks ?? {},
    seo: {
        title: s?.metaTitle ?? s?.siteName ?? "Gilbrice Blocks",
        description: s?.metaDescription ?? null,
        keywords: s?.metaKeywords ?? null,
        ogImageUrl: s?.ogImageUrl ?? null,
    },
    googleAnalyticsId: s?.googleAnalyticsId ?? null,
});
const getPublicContent = async (localeInput) => {
    const locale = toLocale(localeInput);
    const hit = cache.get(locale);
    if (hit && Date.now() - hit.at < CACHE_MS)
        return hit.data;
    const [settings, rows] = await Promise.all([
        prisma_1.default.websiteSetting.findUnique({ where: { id: website_constant_1.SETTINGS_ID } }),
        prisma_1.default.websiteSection.findMany({ where: { locale: { in: [locale, client_1.Locale.EN] } } }),
    ]);
    const sections = {};
    for (const def of website_constant_1.SECTION_DEFINITIONS) {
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
    const s = await prisma_1.default.websiteSetting.findUnique({ where: { id: website_constant_1.SETTINGS_ID } });
    return s ?? { id: website_constant_1.SETTINGS_ID };
};
const updateSettings = async (payload, actor) => {
    const data = { id: website_constant_1.SETTINGS_ID };
    const has = (k) => Object.prototype.hasOwnProperty.call(payload, k);
    // only fields present in the body are changed
    if (has("siteName"))
        data.siteName = text(payload.siteName, 120, "Site name");
    if (has("tagline"))
        data.tagline = text(payload.tagline, 200, "Tagline");
    if (has("logoUrl"))
        data.logoUrl = imageLink(payload.logoUrl, "Logo");
    if (has("logoDarkUrl"))
        data.logoDarkUrl = imageLink(payload.logoDarkUrl, "Dark logo");
    if (has("faviconUrl"))
        data.faviconUrl = imageLink(payload.faviconUrl, "Favicon");
    if (has("primaryColor"))
        data.primaryColor = color(payload.primaryColor, "Primary colour");
    if (has("secondaryColor"))
        data.secondaryColor = color(payload.secondaryColor, "Secondary colour");
    if (has("email"))
        data.email = email(payload.email);
    if (has("phone"))
        data.phone = text(payload.phone, 40, "Phone");
    if (has("whatsapp"))
        data.whatsapp = text(payload.whatsapp, 40, "WhatsApp");
    if (has("address"))
        data.address = text(payload.address, 300, "Address");
    if (has("businessHours"))
        data.businessHours = text(payload.businessHours, 160, "Business hours");
    if (has("mapEmbedUrl"))
        data.mapEmbedUrl = mapEmbed(payload.mapEmbedUrl);
    if (has("socialLinks"))
        data.socialLinks = socialLinks(payload.socialLinks);
    if (has("metaTitle"))
        data.metaTitle = text(payload.metaTitle, 70, "Meta title");
    if (has("metaDescription"))
        data.metaDescription = text(payload.metaDescription, 170, "Meta description");
    if (has("metaKeywords"))
        data.metaKeywords = text(payload.metaKeywords, 300, "Meta keywords");
    if (has("ogImageUrl"))
        data.ogImageUrl = imageLink(payload.ogImageUrl, "Share picture");
    if (has("googleAnalyticsId"))
        data.googleAnalyticsId = analyticsId(payload.googleAnalyticsId);
    data.updatedBy = actor.id;
    const { id: _id, ...update } = data;
    const result = await prisma_1.default.$transaction(async (tx) => {
        const old = await tx.websiteSetting.findUnique({ where: { id: website_constant_1.SETTINGS_ID } });
        const saved = await tx.websiteSetting.upsert({
            where: { id: website_constant_1.SETTINGS_ID },
            create: data,
            update,
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "UPDATE_WEBSITE_SETTINGS",
                entity: "WebsiteSetting",
                entityId: website_constant_1.SETTINGS_ID,
                oldData: old ? JSON.parse(JSON.stringify(old)) : client_1.Prisma.DbNull,
                newData: JSON.parse(JSON.stringify(update)),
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
    icons: website_constant_1.ICON_OPTIONS,
    socialKeys: website_constant_1.SOCIAL_KEYS,
    sections: website_constant_1.SECTION_DEFINITIONS.map(({ defaults: _d, ...rest }) => rest),
});
const listSections = async (localeInput) => {
    const locale = toLocale(localeInput);
    const rows = await prisma_1.default.websiteSection.findMany({ where: { locale } });
    return website_constant_1.SECTION_DEFINITIONS.map((def) => {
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
const getSection = async (key, localeInput) => {
    const def = (0, website_constant_1.getDefinition)(key);
    if (!def)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Unknown website section");
    const locale = toLocale(localeInput);
    const row = await prisma_1.default.websiteSection.findUnique({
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
const cleanItems = (def, raw) => {
    if (!def.items)
        return [];
    if (raw === undefined || raw === null)
        return [];
    if (!Array.isArray(raw))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "items must be a list");
    const allowed = Object.keys(def.items.fields);
    const items = raw
        .map((item, i) => {
        if (!item || typeof item !== "object") {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${def.items.label} ${i + 1} is invalid`);
        }
        const src = item;
        const out = {};
        for (const f of allowed) {
            const label = `${def.items.label} ${i + 1} ${def.items.fields[f]}`;
            const v = f === "url"
                ? link(src[f], label)
                : f === "imageUrl"
                    ? imageLink(src[f], label)
                    : f === "icon"
                        ? text(src[f], 40, label)
                        : text(src[f], f === "text" ? website_constant_1.LIMITS.itemText : website_constant_1.LIMITS.short, label);
            if (f === "icon" && v && !website_constant_1.ICON_OPTIONS.includes(v)) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label}: unknown icon "${v}"`);
            }
            if (v)
                out[f] = v;
        }
        return out;
    })
        // drop completely empty rows the editor may send
        .filter((item) => Object.keys(item).length > 0);
    if (items.length > def.items.max) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Maximum ${def.items.max} × ${def.items.label}`);
    }
    if (def.items.min && items.length < def.items.min) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `At least ${def.items.min} × ${def.items.label}`);
    }
    return items;
};
const saveSection = async (key, localeInput, payload, actor) => {
    const def = (0, website_constant_1.getDefinition)(key);
    if (!def)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Unknown website section");
    const locale = toLocale(localeInput);
    const data = {};
    for (const f of SECTION_FIELDS) {
        if (!(f in def.fields))
            continue; // ignore fields this section doesn't have
        if (!(f in payload))
            continue; // not sent → keep what is saved
        const label = def.fields[f] ?? f;
        data[f] =
            f === "buttonUrl"
                ? link(payload[f], label)
                : f === "imageUrl"
                    ? imageLink(payload[f], label)
                    : text(payload[f], f === "body"
                        ? website_constant_1.LIMITS.body
                        : f === "subtitle"
                            ? website_constant_1.LIMITS.subtitle
                            : f === "title"
                                ? website_constant_1.LIMITS.title
                                : website_constant_1.LIMITS.short, label);
    }
    // items not sent → keep the saved list; [] → explicitly empty
    const items = def.items && payload.items !== undefined ? cleanItems(def, payload.items) : undefined;
    const isVisible = typeof payload.isVisible === "boolean" ? payload.isVisible : undefined;
    const result = await prisma_1.default.$transaction(async (tx) => {
        const old = await tx.websiteSection.findUnique({ where: { key_locale: { key, locale } } });
        const saved = await tx.websiteSection.upsert({
            where: { key_locale: { key, locale } },
            create: {
                key,
                locale,
                ...data,
                ...(items !== undefined && { items: items }),
                ...(isVisible !== undefined && { isVisible }),
                updatedBy: actor.id,
            },
            update: {
                ...data,
                ...(items !== undefined && { items: items }),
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
                oldData: old ? JSON.parse(JSON.stringify(old)) : client_1.Prisma.DbNull,
                newData: JSON.parse(JSON.stringify({ ...data, items })),
            },
        });
        return saved;
    });
    clearCache();
    return getSection(result.key, result.locale);
};
/** Show / hide a section in every language at once */
const setVisibility = async (key, isVisible, actor) => {
    if (!(0, website_constant_1.getDefinition)(key))
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Unknown website section");
    if (typeof isVisible !== "boolean") {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "isVisible must be true or false");
    }
    await prisma_1.default.$transaction(async (tx) => {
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
const resetSection = async (key, localeInput, actor) => {
    if (!(0, website_constant_1.getDefinition)(key))
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Unknown website section");
    const locale = toLocale(localeInput);
    await prisma_1.default.$transaction(async (tx) => {
        const old = await tx.websiteSection.findUnique({ where: { key_locale: { key, locale } } });
        if (!old)
            return;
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
                items: client_1.Prisma.DbNull,
                updatedBy: actor.id,
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "RESET_WEBSITE_SECTION",
                entity: "WebsiteSection",
                entityId: `${key}:${locale}`,
                oldData: JSON.parse(JSON.stringify(old)),
            },
        });
    });
    clearCache();
    return getSection(key, locale);
};
// =====================================================================
// STAFF — media library
// =====================================================================
const uploadMedia = async (file, alt, actor) => {
    if (!file)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Choose a picture to upload");
    if (file.size > website_constant_1.MEDIA.maxBytes) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Picture is too big (max 5 MB)");
    }
    const kind = (0, website_storage_1.sniffImage)(file.buffer);
    if (!kind || !website_constant_1.MEDIA.mimeTypes.includes(kind.mime)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Only JPG, PNG, WEBP, GIF or ICO pictures are allowed");
    }
    const stored = await website_storage_1.WebsiteStorage.save(file.buffer, kind.ext, kind.mime);
    try {
        return await prisma_1.default.websiteMedia.create({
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
    }
    catch (error) {
        await website_storage_1.WebsiteStorage.remove(stored.storageKey); // don't leave orphan files
        throw error;
    }
};
const listMedia = async (query) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(60, Math.max(1, Number(query.limit) || 24));
    const search = text(query.searchTerm, 100, "Search");
    const where = search
        ? {
            OR: [
                { fileName: { contains: search, mode: "insensitive" } },
                { alt: { contains: search, mode: "insensitive" } },
            ],
        }
        : {};
    const [data, total] = await Promise.all([
        prisma_1.default.websiteMedia.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma_1.default.websiteMedia.count({ where }),
    ]);
    return { meta: { page, limit, total, totalPage: Math.max(1, Math.ceil(total / limit)) }, data };
};
const updateMedia = async (id, payload) => {
    const exists = await prisma_1.default.websiteMedia.findUnique({ where: { id } });
    if (!exists)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Picture not found");
    return prisma_1.default.websiteMedia.update({
        where: { id },
        data: { alt: text(payload.alt, 200, "Alt text") },
    });
};
/** Where is this picture used? (settings + any section, any language) */
const findUsage = async (url) => {
    const [settings, sections] = await Promise.all([
        prisma_1.default.websiteSetting.findUnique({ where: { id: website_constant_1.SETTINGS_ID } }),
        prisma_1.default.websiteSection.findMany(),
    ]);
    const used = [];
    if (settings) {
        for (const f of ["logoUrl", "logoDarkUrl", "faviconUrl", "ogImageUrl"]) {
            if (settings[f] === url)
                used.push(`Settings → ${f}`);
        }
    }
    for (const s of sections) {
        if (s.imageUrl === url || JSON.stringify(s.items ?? []).includes(JSON.stringify(url))) {
            used.push(`${(0, website_constant_1.getDefinition)(s.key)?.label ?? s.key} (${s.locale})`);
        }
    }
    return used;
};
const deleteMedia = async (id, force, actor) => {
    const media = await prisma_1.default.websiteMedia.findUnique({ where: { id } });
    if (!media)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Picture not found");
    const usedIn = await findUsage(media.url);
    if (usedIn.length && !force) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `This picture is used in: ${usedIn.join(", ")}. Replace it there first.`);
    }
    await prisma_1.default.$transaction(async (tx) => {
        await tx.websiteMedia.delete({ where: { id } });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "DELETE_WEBSITE_MEDIA",
                entity: "WebsiteMedia",
                entityId: id,
                oldData: JSON.parse(JSON.stringify(media)),
            },
        });
    });
    await website_storage_1.WebsiteStorage.remove(media.storageKey);
    return { id, deleted: true };
};
// =====================================================================
exports.WebsiteServices = {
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
