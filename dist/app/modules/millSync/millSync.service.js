"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillSyncServices = void 0;
const client_1 = require("@prisma/client");
const millHelpers_1 = require("../../../helpers/millHelpers");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const machine_service_1 = require("../machine/machine.service");
const storageArea_service_1 = require("../storageArea/storageArea.service");
// ===============================
// BOOTSTRAP — everything the phone needs to keep working offline.
// The app calls this whenever it is online and saves it on the phone.
// ?since=ISO  → only farmers changed after that time (smaller download)
// ===============================
const getBootstrap = async (since, userId) => {
    const sinceDate = since && !Number.isNaN(new Date(since).getTime()) ? new Date(since) : null;
    const now = new Date();
    const [farmers, storageAreas, machines, openBatches, waitingIntakes, stages, grades, prices, settings, me] = await Promise.all([
        prisma_1.default.farmer.findMany({
            where: { isActive: true, ...(sinceDate && { updatedAt: { gt: sinceDate } }) },
            orderBy: { name: "asc" },
            select: {
                id: true,
                farmerNumber: true,
                name: true,
                phone: true,
                whatsapp: true,
                village: true,
                language: true,
                paymentMethod: true,
                mobileMoneyNumber: true,
                updatedAt: true,
            },
        }),
        storageArea_service_1.StorageAreaServices.getStorageAreas(),
        machine_service_1.MachineServices.getMachines(),
        prisma_1.default.millBatch.findMany({
            where: { status: client_1.MillBatchStatus.IN_PROGRESS },
            orderBy: { startedAt: "desc" },
            select: {
                id: true,
                batchNumber: true,
                startedAt: true,
                shift: true,
                currentStageId: true,
                inputKg: true,
            },
        }),
        prisma_1.default.palmIntake.findMany({
            where: { status: { in: [client_1.IntakeStatus.STORED, client_1.IntakeStatus.PARTLY_USED] } },
            orderBy: { receivedAt: "asc" },
            select: {
                id: true,
                intakeNumber: true,
                receivedAt: true,
                acceptedKg: true,
                remainingKg: true,
                storageAreaId: true,
                farmer: { select: { id: true, name: true } },
            },
        }),
        prisma_1.default.processStage.findMany({ where: { isActive: true }, orderBy: [{ line: "asc" }, { sortOrder: "asc" }] }),
        prisma_1.default.ffbGrade.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }] }),
        // prices in force now (the server prices tickets again when they sync)
        prisma_1.default.priceRule.findMany({
            where: { isActive: true, effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
            orderBy: { effectiveFrom: "desc" },
            select: { id: true, gradeId: true, pricePerKg: true, effectiveFrom: true },
        }),
        (0, millHelpers_1.getMillSettings)(),
        userId
            ? prisma_1.default.user.findUnique({ where: { id: userId }, select: { id: true, name: true, role: true, preferredLocale: true } })
            : null,
    ]);
    // small profile picture for the farmer list
    const photos = farmers.length
        ? await prisma_1.default.millPhoto.findMany({
            where: { entityType: "FARMER", entityId: { in: farmers.map((f) => f.id) } },
            orderBy: { takenAt: "desc" },
            select: { entityId: true, url: true },
        })
        : [];
    const photoOf = new Map();
    for (const p of photos)
        if (p.entityId && !photoOf.has(p.entityId))
            photoOf.set(p.entityId, p.url);
    return {
        serverTime: new Date().toISOString(),
        fullFarmerList: !sinceDate,
        farmers: farmers.map((f) => ({ ...f, photoUrl: photoOf.get(f.id) || null })),
        storageAreas,
        machines,
        openBatches,
        // v1 screens read quantityKg
        waitingIntakes: waitingIntakes.map((i) => ({ ...i, quantityKg: i.acceptedKg })),
        stages,
        grades,
        prices,
        settings,
        me,
    };
};
exports.MillSyncServices = { getBootstrap };
