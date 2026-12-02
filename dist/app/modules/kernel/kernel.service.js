"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KernelServices = void 0;
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
const SORTABLE_FIELDS = ["recordDate", "createdAt", "kernelKg"];
// ===============================
// CREATE
// body: { id?, recordDate?, batchId?, nutInputKg?, kernelKg, shellKg?, crackedKg?, kernelOilL?, bagsPacked?, notes? }
// kernel recovery % = kernelKg ÷ nutInputKg × 100, only when both were measured
// ===============================
const createKernelRecord = async (data, actor) => {
    const id = (0, millHelpers_1.clientId)(data.id);
    if (id) {
        const existing = await prisma_1.default.kernelRecord.findUnique({ where: { id } });
        if (existing)
            return existing;
    }
    const kernelKg = (0, millHelpers_1.positiveNumber)(data.kernelKg, "kernelKg", true);
    const recordDate = (0, millHelpers_1.parseDateOr)(data.recordDate, new Date(), "recordDate");
    return prisma_1.default.$transaction(async (tx) => {
        if (data.batchId) {
            const batch = await tx.millBatch.findUnique({ where: { id: String(data.batchId) } });
            if (!batch)
                throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
        }
        const record = await tx.kernelRecord.create({
            data: {
                ...(id ? { id } : {}),
                recordDate,
                batchId: data.batchId ? String(data.batchId) : null,
                kernelKg,
                nutInputKg: (0, millHelpers_1.optionalNumber)(data.nutInputKg, "nutInputKg"),
                shellKg: (0, millHelpers_1.optionalNumber)(data.shellKg, "shellKg"),
                crackedKg: (0, millHelpers_1.optionalNumber)(data.crackedKg, "crackedKg"),
                kernelOilL: (0, millHelpers_1.optionalNumber)(data.kernelOilL, "kernelOilL"),
                bagsPacked: (0, millHelpers_1.optionalInt)(data.bagsPacked, "bagsPacked"),
                notes: (0, millText_1.cleanText)(data.notes, 1000),
                recordedById: actor.id,
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CREATE",
                entity: "KernelRecord",
                entityId: record.id,
                newData: { kernelKg, batchId: record.batchId },
            },
        });
        return record;
    });
};
// ===============================
// GET ALL
// ===============================
const getKernelRecords = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    let recordDate;
    if (params.date) {
        const r = (0, millHelpers_1.millDayRange)(params.date);
        recordDate = { gte: r.start, lte: r.end };
    }
    else if (params.from || params.to) {
        recordDate = {
            ...(params.from && { gte: (0, millHelpers_1.millDayRange)(params.from).start }),
            ...(params.to && { lte: (0, millHelpers_1.millDayRange)(params.to).end }),
        };
    }
    const where = {
        ...(recordDate && { recordDate }),
        ...(params.batchId && { batchId: params.batchId }),
    };
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { recordDate: "desc" };
    const [items, total, sum, measured] = await Promise.all([
        prisma_1.default.kernelRecord.findMany({
            where,
            skip,
            take: limit,
            orderBy,
            include: {
                batch: { select: { id: true, batchNumber: true } },
                recordedBy: { select: { id: true, name: true } },
            },
        }),
        prisma_1.default.kernelRecord.count({ where }),
        prisma_1.default.kernelRecord.aggregate({
            where,
            _sum: { kernelKg: true, shellKg: true, crackedKg: true, kernelOilL: true, bagsPacked: true },
        }),
        // only rows where the nut input was weighed count for the recovery rate
        prisma_1.default.kernelRecord.aggregate({
            where: { ...where, nutInputKg: { not: null } },
            _sum: { nutInputKg: true, kernelKg: true },
        }),
    ]);
    const nutKg = (0, millHelpers_1.toNum)(measured._sum.nutInputKg);
    return {
        meta: { page, limit, total },
        data: {
            items,
            totals: {
                kernelKg: (0, millHelpers_1.toNum)(sum._sum.kernelKg),
                shellKg: (0, millHelpers_1.toNum)(sum._sum.shellKg),
                nutInputKg: nutKg,
                kernelRecoveryPct: (0, millHelpers_1.pct)(nutKg ? (0, millHelpers_1.toNum)(measured._sum.kernelKg) : null, nutKg),
                crackedKg: (0, millHelpers_1.toNum)(sum._sum.crackedKg),
                kernelOilL: (0, millHelpers_1.toNum)(sum._sum.kernelOilL),
                bagsPacked: sum._sum.bagsPacked || 0,
            },
        },
    };
};
// ===============================
// UPDATE
// ===============================
const updateKernelRecord = async (id, payload, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.kernelRecord.findUnique({ where: { id } });
        if (!old)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Kernel record not found");
        const data = {};
        if (payload.kernelKg !== undefined)
            data.kernelKg = (0, millHelpers_1.positiveNumber)(payload.kernelKg, "kernelKg", true);
        if (payload.nutInputKg !== undefined)
            data.nutInputKg = (0, millHelpers_1.optionalNumber)(payload.nutInputKg, "nutInputKg");
        if (payload.shellKg !== undefined)
            data.shellKg = (0, millHelpers_1.optionalNumber)(payload.shellKg, "shellKg");
        if (payload.crackedKg !== undefined)
            data.crackedKg = (0, millHelpers_1.optionalNumber)(payload.crackedKg, "crackedKg");
        if (payload.kernelOilL !== undefined)
            data.kernelOilL = (0, millHelpers_1.optionalNumber)(payload.kernelOilL, "kernelOilL");
        if (payload.bagsPacked !== undefined)
            data.bagsPacked = (0, millHelpers_1.optionalInt)(payload.bagsPacked, "bagsPacked");
        if (payload.notes !== undefined)
            data.notes = (0, millText_1.cleanText)(payload.notes, 1000);
        const updated = await tx.kernelRecord.update({ where: { id }, data });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "UPDATE",
                entity: "KernelRecord",
                entityId: id,
                oldData: {
                    kernelKg: (0, millHelpers_1.toNum)(old.kernelKg),
                    crackedKg: (0, millHelpers_1.toNum)(old.crackedKg),
                    kernelOilL: (0, millHelpers_1.toNum)(old.kernelOilL),
                    bagsPacked: old.bagsPacked,
                },
                newData: data,
            },
        });
        return updated;
    });
};
exports.KernelServices = {
    createKernelRecord,
    getKernelRecords,
    updateKernelRecord,
};
