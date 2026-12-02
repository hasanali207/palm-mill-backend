import { IntakeStatus, MillBatchStatus } from "@prisma/client";
import { getMillSettings } from "../../../helpers/millHelpers";
import prisma from "../../../shared/prisma";
import { MachineServices } from "../machine/machine.service";
import { StorageAreaServices } from "../storageArea/storageArea.service";

// ===============================
// BOOTSTRAP — everything the phone needs to keep working offline.
// The app calls this whenever it is online and saves it on the phone.
// ?since=ISO  → only farmers changed after that time (smaller download)
// ===============================

const getBootstrap = async (since?: string, userId?: string) => {
  const sinceDate = since && !Number.isNaN(new Date(since).getTime()) ? new Date(since) : null;

  const now = new Date();
  const [farmers, storageAreas, machines, openBatches, waitingIntakes, stages, grades, prices, settings, me] = await Promise.all([
    prisma.farmer.findMany({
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
    StorageAreaServices.getStorageAreas(),
    MachineServices.getMachines(),
    prisma.millBatch.findMany({
      where: { status: MillBatchStatus.IN_PROGRESS },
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
    prisma.palmIntake.findMany({
      where: { status: { in: [IntakeStatus.STORED, IntakeStatus.PARTLY_USED] } },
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
    prisma.processStage.findMany({ where: { isActive: true }, orderBy: [{ line: "asc" }, { sortOrder: "asc" }] }),
    prisma.ffbGrade.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }] }),
    // prices in force now (the server prices tickets again when they sync)
    prisma.priceRule.findMany({
      where: { isActive: true, effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
      orderBy: { effectiveFrom: "desc" },
      select: { id: true, gradeId: true, pricePerKg: true, effectiveFrom: true },
    }),
    getMillSettings(),
    userId
      ? prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, role: true, preferredLocale: true } })
      : null,
  ]);

  // small profile picture for the farmer list
  const photos = farmers.length
    ? await prisma.millPhoto.findMany({
        where: { entityType: "FARMER", entityId: { in: farmers.map((f) => f.id) } },
        orderBy: { takenAt: "desc" },
        select: { entityId: true, url: true },
      })
    : [];
  const photoOf = new Map<string, string>();
  for (const p of photos) if (p.entityId && !photoOf.has(p.entityId)) photoOf.set(p.entityId, p.url);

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

export const MillSyncServices = { getBootstrap };
