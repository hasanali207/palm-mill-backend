"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakeServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
const supplierPayment_service_1 = require("../supplierPayment/supplierPayment.service");
const SORTABLE_FIELDS = ["receivedAt", "createdAt", "acceptedKg", "netKg", "intakeNumber"];
const MILL_NAME = () => process.env.MILL_NAME || "Palm Oil Mill";
const computeWeights = (gross, tare, rejected, maxGrossKg) => {
    if (gross > maxGrossKg) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Gross ${gross} kg is above the limit (${maxGrossKg} kg). Check the scale.`);
    }
    if (tare >= gross) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Tare must be less than gross weight");
    }
    const net = (0, millHelpers_1.round)(gross - tare);
    if (rejected > net + 1e-6) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Rejected (${rejected} kg) is more than net (${net} kg)`);
    }
    const accepted = (0, millHelpers_1.round)(net - rejected);
    const decision = accepted <= 0 ? client_1.IntakeDecision.REJECTED : rejected > 0 ? client_1.IntakeDecision.PARTLY_REJECTED : client_1.IntakeDecision.ACCEPTED;
    return { grossKg: gross, tareKg: tare, netKg: net, rejectedKg: rejected, acceptedKg: Math.max(0, accepted), decision };
};
const priceFor = async (tx, gradeId, at, acceptedKg) => {
    const rule = await (0, millHelpers_1.findPriceRule)(tx, gradeId, at);
    if (!rule)
        return { priceRuleId: null, unitPrice: null, amountDue: 0 };
    const unit = (0, millHelpers_1.toNum)(rule.pricePerKg);
    return { priceRuleId: rule.id, unitPrice: unit, amountDue: Math.round(acceptedKg * unit) };
};
// ===============================
// CREATE — a truck / farmer arrives
// body: { id?, farmerId, storageAreaId?, grossKg, tareKg?, rejectedKg?, rejectReason?,
//         gradeId?, vehicleNumber?, driverName?, bags?, notes?, receivedAt?, manualWeight? }
// (v1 body with only quantityKg still works: gross = quantityKg, tare = 0)
// ===============================
const createIntake = async (data, actor) => {
    const id = (0, millHelpers_1.clientId)(data.id);
    if (id) {
        const existing = await prisma_1.default.palmIntake.findUnique({ where: { id } });
        if (existing)
            return existing; // already synced
    }
    if (!data.farmerId) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "farmerId is required");
    }
    const settings = await (0, millHelpers_1.getMillSettings)();
    const gross = (0, millHelpers_1.positiveNumber)(data.grossKg ?? data.quantityKg, "grossKg");
    const tare = (0, millHelpers_1.optionalNumber)(data.tareKg, "tareKg") ?? 0;
    const rejected = (0, millHelpers_1.optionalNumber)(data.rejectedKg, "rejectedKg") ?? 0;
    const w = computeWeights(gross, tare, rejected, settings.maxGrossKg);
    const rejectReason = (0, millText_1.cleanText)(data.rejectReason, 500);
    if (w.rejectedKg > 0 && !rejectReason) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Write why fruit was rejected (rejectReason)");
    }
    const receivedAt = (0, millHelpers_1.parseDateOr)(data.receivedAt, new Date(), "receivedAt");
    return prisma_1.default.$transaction(async (tx) => {
        const farmer = await tx.farmer.findUnique({ where: { id: String(data.farmerId) } });
        if (!farmer)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Farmer not found");
        if (!farmer.isActive)
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Farmer is inactive");
        let storageAreaId = null;
        if (w.acceptedKg > 0) {
            if (!data.storageAreaId)
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Choose where the accepted fruit is stored");
            const area = await tx.storageArea.findUnique({ where: { id: String(data.storageAreaId) } });
            if (!area || !area.isActive)
                throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Active storage area not found");
            storageAreaId = area.id;
        }
        let gradeId = null;
        if (data.gradeId) {
            const g = await tx.ffbGrade.findUnique({ where: { id: String(data.gradeId) } });
            if (!g || !g.isActive)
                throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Grade not found");
            gradeId = g.id;
        }
        const price = await priceFor(tx, gradeId, receivedAt, w.acceptedKg);
        const intake = await tx.palmIntake.create({
            data: {
                ...(id ? { id } : {}),
                intakeNumber: await (0, millHelpers_1.nextMillNumber)(tx, "intake", "INT"),
                farmerId: farmer.id,
                storageAreaId,
                receivedAt,
                vehicleNumber: (0, millText_1.cleanText)(data.vehicleNumber, 30)?.toUpperCase() || null,
                driverName: (0, millText_1.cleanText)(data.driverName, 80),
                ...w,
                remainingKg: w.acceptedKg,
                rejectReason,
                manualWeight: data.manualWeight === undefined ? true : Boolean(data.manualWeight),
                gradeId,
                ...price,
                bags: (0, millHelpers_1.optionalInt)(data.bags, "bags"),
                notes: (0, millText_1.cleanText)(data.notes, 1000),
                status: w.acceptedKg > 0 ? client_1.IntakeStatus.STORED : client_1.IntakeStatus.USED,
                recordedById: actor.id,
            },
            include: {
                farmer: { select: { id: true, name: true, farmerNumber: true, phone: true, whatsapp: true, language: true } },
                storageArea: { select: { id: true, code: true, name: true } },
                grade: { select: { id: true, code: true, nameEn: true, nameFr: true } },
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CREATE",
                entity: "PalmIntake",
                entityId: intake.id,
                newData: {
                    farmer: farmer.name,
                    grossKg: w.grossKg,
                    tareKg: w.tareKg,
                    rejectedKg: w.rejectedKg,
                    acceptedKg: w.acceptedKg,
                    unitPrice: price.unitPrice,
                    amountDue: price.amountDue,
                    manualWeight: intake.manualWeight,
                },
            },
        });
        return { ...intake, priceMissing: price.unitPrice === null && w.acceptedKg > 0 };
    });
};
// ===============================
// GET ALL (daily reception register)
// ===============================
const getIntakes = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    let receivedAt;
    if (params.date) {
        const r = (0, millHelpers_1.millDayRange)(params.date);
        receivedAt = { gte: r.start, lte: r.end };
    }
    else if (params.from || params.to) {
        receivedAt = {
            ...(params.from && { gte: (0, millHelpers_1.millDayRange)(params.from).start }),
            ...(params.to && { lte: (0, millHelpers_1.millDayRange)(params.to).end }),
        };
    }
    if (params.status && !(params.status in client_1.IntakeStatus)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid status");
    }
    if (params.decision && !(params.decision in client_1.IntakeDecision)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid decision");
    }
    const where = {
        ...(params.searchTerm && {
            OR: [
                { intakeNumber: { contains: params.searchTerm, mode: "insensitive" } },
                { vehicleNumber: { contains: params.searchTerm, mode: "insensitive" } },
                { farmer: { name: { contains: params.searchTerm, mode: "insensitive" } } },
                { farmer: { phone: { contains: params.searchTerm } } },
            ],
        }),
        ...(params.farmerId && { farmerId: params.farmerId }),
        ...(params.storageAreaId && { storageAreaId: params.storageAreaId }),
        ...(params.status && { status: params.status }),
        ...(params.decision && { decision: params.decision }),
        ...(params.waitingOnly && {
            status: { in: [client_1.IntakeStatus.STORED, client_1.IntakeStatus.PARTLY_USED] },
        }),
        ...(receivedAt && { receivedAt }),
    };
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { receivedAt: "desc" };
    const [data, total, sum] = await Promise.all([
        prisma_1.default.palmIntake.findMany({
            where,
            skip,
            take: limit,
            orderBy,
            include: {
                farmer: { select: { id: true, name: true, farmerNumber: true, phone: true } },
                storageArea: { select: { id: true, code: true, name: true } },
                grade: { select: { id: true, code: true, nameEn: true, nameFr: true } },
                recordedBy: { select: { id: true, name: true } },
            },
        }),
        prisma_1.default.palmIntake.count({ where }),
        prisma_1.default.palmIntake.aggregate({
            where,
            _sum: { grossKg: true, netKg: true, rejectedKg: true, acceptedKg: true, remainingKg: true, amountDue: true },
        }),
    ]);
    const photoCounts = data.length
        ? await prisma_1.default.millPhoto.groupBy({
            by: ["entityId"],
            where: { entityType: "INTAKE", entityId: { in: data.map((d) => d.id) } },
            _count: { _all: true },
        })
        : [];
    const countOf = new Map(photoCounts.map((p) => [p.entityId, p._count._all]));
    const netKg = (0, millHelpers_1.toNum)(sum._sum.netKg);
    const rejectedKg = (0, millHelpers_1.toNum)(sum._sum.rejectedKg);
    return {
        meta: { page, limit, total },
        data: {
            items: data.map((d) => ({ ...d, photoCount: countOf.get(d.id) || 0 })),
            totals: {
                grossKg: (0, millHelpers_1.toNum)(sum._sum.grossKg),
                netKg,
                rejectedKg,
                acceptedKg: (0, millHelpers_1.toNum)(sum._sum.acceptedKg),
                remainingKg: (0, millHelpers_1.toNum)(sum._sum.remainingKg),
                amountDue: (0, millHelpers_1.toNum)(sum._sum.amountDue),
                rejectedPct: netKg ? (0, millHelpers_1.round)((rejectedKg / netKg) * 100, 1) : null,
                quantityKg: (0, millHelpers_1.toNum)(sum._sum.acceptedKg), // v1 name
            },
        },
    };
};
// ===============================
// GET BY ID
// ===============================
const getIntakeById = async (id) => {
    const intake = await prisma_1.default.palmIntake.findUnique({
        where: { id },
        include: {
            farmer: true,
            storageArea: true,
            grade: true,
            priceRule: { select: { id: true, pricePerKg: true, effectiveFrom: true } },
            recordedBy: { select: { id: true, name: true } },
            batchLinks: {
                include: {
                    batch: { select: { id: true, batchNumber: true, status: true } },
                },
            },
        },
    });
    if (!intake)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Intake not found");
    const [photos, history] = await Promise.all([
        prisma_1.default.millPhoto.findMany({
            where: { entityType: "INTAKE", entityId: id },
            orderBy: { takenAt: "asc" },
        }),
        // every correction, with the original values
        prisma_1.default.auditLog.findMany({
            where: { entity: "PalmIntake", entityId: id },
            orderBy: { createdAt: "asc" },
            select: { id: true, action: true, oldData: true, newData: true, reason: true, createdAt: true, userId: true },
        }),
    ]);
    return { ...intake, photos, history };
};
// ===============================
// UPDATE
// - storage / bags / notes / vehicle: reception
// - weights or grade (money changes): OWNER / ADMIN only, reason required,
//   and only while the fruit is untouched in storage
// ===============================
const WEIGHT_FIELDS = ["grossKg", "tareKg", "rejectedKg", "gradeId"];
const updateIntake = async (id, payload, actor) => {
    const touchesMoney = WEIGHT_FIELDS.some((f) => payload[f] !== undefined);
    if (touchesMoney && !(0, millHelpers_1.isMillAdmin)(actor.role)) {
        throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "Only the owner/admin can correct weights or grade");
    }
    const reason = touchesMoney ? (0, millHelpers_1.requireReason)(payload.reason, "a weight correction") : (0, millText_1.cleanText)(payload.reason, 500);
    const settings = touchesMoney ? await (0, millHelpers_1.getMillSettings)() : null;
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.palmIntake.findUnique({ where: { id } });
        if (!old)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Intake not found");
        const data = {};
        if (payload.storageAreaId !== undefined) {
            const area = await tx.storageArea.findUnique({ where: { id: String(payload.storageAreaId) } });
            if (!area || !area.isActive)
                throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Active storage area not found");
            data.storageAreaId = area.id;
        }
        if (touchesMoney) {
            if (old.status !== client_1.IntakeStatus.STORED || (0, millHelpers_1.toNum)(old.remainingKg) !== (0, millHelpers_1.toNum)(old.acceptedKg)) {
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "This fruit is already in processing — weights can no longer change");
            }
            const w = computeWeights(payload.grossKg !== undefined ? (0, millHelpers_1.positiveNumber)(payload.grossKg, "grossKg") : (0, millHelpers_1.toNum)(old.grossKg), payload.tareKg !== undefined ? (0, millHelpers_1.optionalNumber)(payload.tareKg, "tareKg") ?? 0 : (0, millHelpers_1.toNum)(old.tareKg), payload.rejectedKg !== undefined ? (0, millHelpers_1.optionalNumber)(payload.rejectedKg, "rejectedKg") ?? 0 : (0, millHelpers_1.toNum)(old.rejectedKg), settings.maxGrossKg);
            let gradeId = old.gradeId;
            if (payload.gradeId !== undefined) {
                gradeId = payload.gradeId ? String(payload.gradeId) : null;
                if (gradeId && !(await tx.ffbGrade.findUnique({ where: { id: gradeId } })))
                    throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Grade not found");
            }
            const price = await priceFor(tx, gradeId, old.receivedAt, w.acceptedKg);
            Object.assign(data, w, { remainingKg: w.acceptedKg, gradeId, ...price, manualWeight: true });
            if (w.acceptedKg <= 0)
                data.status = client_1.IntakeStatus.USED;
            if (payload.rejectReason !== undefined)
                data.rejectReason = (0, millText_1.cleanText)(payload.rejectReason, 500);
            if (w.rejectedKg > 0 && !(data.rejectReason ?? old.rejectReason)) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Write why fruit was rejected (rejectReason)");
            }
        }
        else if (payload.rejectReason !== undefined) {
            data.rejectReason = (0, millText_1.cleanText)(payload.rejectReason, 500);
        }
        if (payload.vehicleNumber !== undefined)
            data.vehicleNumber = (0, millText_1.cleanText)(payload.vehicleNumber, 30)?.toUpperCase() || null;
        if (payload.driverName !== undefined)
            data.driverName = (0, millText_1.cleanText)(payload.driverName, 80);
        if (payload.bags !== undefined)
            data.bags = (0, millHelpers_1.optionalInt)(payload.bags, "bags");
        if (payload.notes !== undefined)
            data.notes = (0, millText_1.cleanText)(payload.notes, 1000);
        const updated = await tx.palmIntake.update({ where: { id }, data });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: touchesMoney ? "CORRECT_WEIGHT" : "UPDATE",
                entity: "PalmIntake",
                entityId: id,
                oldData: {
                    storageAreaId: old.storageAreaId,
                    grossKg: (0, millHelpers_1.toNum)(old.grossKg),
                    tareKg: (0, millHelpers_1.toNum)(old.tareKg),
                    rejectedKg: (0, millHelpers_1.toNum)(old.rejectedKg),
                    acceptedKg: (0, millHelpers_1.toNum)(old.acceptedKg),
                    gradeId: old.gradeId,
                    unitPrice: old.unitPrice === null ? null : (0, millHelpers_1.toNum)(old.unitPrice),
                    amountDue: (0, millHelpers_1.toNum)(old.amountDue),
                },
                newData: data,
                reason,
            },
        });
        return updated;
    });
};
// ===============================
// RECEIPT — in the farmer's language, for WhatsApp / SMS / print
// ===============================
const getIntakeReceipt = async (id, langOverride) => {
    const intake = await prisma_1.default.palmIntake.findUnique({
        where: { id },
        include: { farmer: true, storageArea: true, grade: true },
    });
    if (!intake)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Intake not found");
    const lang = langOverride || intake.farmer.language;
    const kg = (v) => `${(0, millHelpers_1.qty)((0, millHelpers_1.toNum)(v), lang, 1)} kg`;
    const bal = await (0, supplierPayment_service_1.farmerBalance)(intake.farmerId);
    const text = [
        `*${MILL_NAME()}*`,
        `${(0, millHelpers_1.tr)("receipt", lang)} · ${(0, millHelpers_1.tr)("ticket", lang)} ${intake.intakeNumber}`,
        `${(0, millHelpers_1.tr)("farmer", lang)}: ${intake.farmer.name} (${intake.farmer.farmerNumber})`,
        `${(0, millHelpers_1.tr)("date", lang)}: ${(0, millHelpers_1.dateText)(intake.receivedAt, lang)}`,
        ...(intake.vehicleNumber ? [`${(0, millHelpers_1.tr)("vehicle", lang)}: ${intake.vehicleNumber}`] : []),
        `${(0, millHelpers_1.tr)("gross", lang)}: ${kg(intake.grossKg)} · ${(0, millHelpers_1.tr)("tare", lang)}: ${kg(intake.tareKg)}`,
        `${(0, millHelpers_1.tr)("net", lang)}: ${kg(intake.netKg)}`,
        ...((0, millHelpers_1.toNum)(intake.rejectedKg) > 0
            ? [`${(0, millHelpers_1.tr)("rejected", lang)}: ${kg(intake.rejectedKg)}${intake.rejectReason ? ` (${intake.rejectReason})` : ""}`]
            : []),
        `*${(0, millHelpers_1.tr)("accepted", lang)}: ${kg(intake.acceptedKg)}*`,
        ...(intake.grade ? [`${(0, millHelpers_1.tr)("grade", lang)}: ${lang === client_1.Locale.FR ? intake.grade.nameFr : intake.grade.nameEn}`] : []),
        ...(intake.unitPrice
            ? [
                `${(0, millHelpers_1.tr)("price", lang)}: ${(0, millHelpers_1.money)((0, millHelpers_1.toNum)(intake.unitPrice), lang)}/kg`,
                `*${(0, millHelpers_1.tr)("amountDue", lang)}: ${(0, millHelpers_1.money)((0, millHelpers_1.toNum)(intake.amountDue), lang)}*`,
            ]
            : []),
        ...(intake.storageArea ? [`${(0, millHelpers_1.tr)("storedIn", lang)}: ${intake.storageArea.code} – ${intake.storageArea.name}`] : []),
        `${(0, millHelpers_1.tr)("balance", lang)}: ${(0, millHelpers_1.money)(bal.balance, lang)}`,
        (0, millHelpers_1.tr)("thanks", lang),
    ].join("\n");
    const target = intake.farmer.whatsapp || intake.farmer.phone;
    return {
        lang,
        text,
        whatsappUrl: (0, millHelpers_1.whatsappLink)(target, text),
        smsUrl: (0, millHelpers_1.smsLink)(intake.farmer.phone, text.replace(/\*/g, "")),
        // structured copy for the printable receipt screen
        ticket: {
            intakeNumber: intake.intakeNumber,
            receivedAt: intake.receivedAt,
            farmer: { name: intake.farmer.name, farmerNumber: intake.farmer.farmerNumber, phone: intake.farmer.phone },
            vehicleNumber: intake.vehicleNumber,
            grossKg: (0, millHelpers_1.toNum)(intake.grossKg),
            tareKg: (0, millHelpers_1.toNum)(intake.tareKg),
            netKg: (0, millHelpers_1.toNum)(intake.netKg),
            rejectedKg: (0, millHelpers_1.toNum)(intake.rejectedKg),
            rejectReason: intake.rejectReason,
            acceptedKg: (0, millHelpers_1.toNum)(intake.acceptedKg),
            manualWeight: intake.manualWeight,
            grade: intake.grade ? { code: intake.grade.code, nameEn: intake.grade.nameEn, nameFr: intake.grade.nameFr } : null,
            unitPrice: intake.unitPrice === null ? null : (0, millHelpers_1.toNum)(intake.unitPrice),
            amountDue: (0, millHelpers_1.toNum)(intake.amountDue),
            storage: intake.storageArea ? `${intake.storageArea.code} – ${intake.storageArea.name}` : null,
            balance: bal.balance,
            millName: MILL_NAME(),
        },
    };
};
exports.IntakeServices = {
    createIntake,
    getIntakes,
    getIntakeById,
    updateIntake,
    getIntakeReceipt,
};
