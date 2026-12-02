"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MachineServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
const asType = (value) => {
    const t = String(value || "").toUpperCase();
    if (!(t in client_1.MachineEventType)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "type must be RUNNING or DOWN");
    }
    return t;
};
const asUnit = (value) => {
    if (value === undefined || value === null || value === "")
        return null;
    const u = String(value).toUpperCase();
    if (!(u in client_1.MillUnit))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid unit");
    return u;
};
// ===============================
// MACHINES
// ===============================
const getMachines = async (includeInactive = false) => {
    const machines = await prisma_1.default.machine.findMany({
        where: includeInactive ? {} : { isActive: true },
        orderBy: { code: "asc" },
        include: {
            // open event = what the machine is doing right now
            events: {
                where: { endedAt: null },
                orderBy: { startedAt: "desc" },
                take: 1,
            },
        },
    });
    return machines.map(({ events, ...m }) => ({
        ...m,
        currentEvent: events[0] || null,
        currentStatus: events[0]?.type || "IDLE",
    }));
};
const createMachine = async (data, actor) => {
    const code = (0, millText_1.cleanText)(data.code, 30)?.toUpperCase();
    const name = (0, millText_1.cleanText)(data.name, 80);
    if (!code || !name)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "code and name are required");
    const exists = await prisma_1.default.machine.findUnique({ where: { code } });
    if (exists)
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `Machine ${code} already exists`);
    return prisma_1.default.$transaction(async (tx) => {
        const machine = await tx.machine.create({
            data: {
                code,
                name,
                capacityPerHr: (0, millHelpers_1.optionalNumber)(data.capacityPerHr, "capacityPerHr"),
                capacityUnit: asUnit(data.capacityUnit) || client_1.MillUnit.KG,
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CREATE",
                entity: "Machine",
                entityId: machine.id,
                newData: { code, name },
            },
        });
        return machine;
    });
};
const updateMachine = async (id, payload, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.machine.findUnique({ where: { id } });
        if (!old)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Machine not found");
        const data = {};
        if (payload.name !== undefined) {
            const name = (0, millText_1.cleanText)(payload.name, 80);
            if (!name)
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Name cannot be empty");
            data.name = name;
        }
        if (payload.capacityPerHr !== undefined)
            data.capacityPerHr = (0, millHelpers_1.optionalNumber)(payload.capacityPerHr, "capacityPerHr");
        if (payload.capacityUnit !== undefined)
            data.capacityUnit = asUnit(payload.capacityUnit) || old.capacityUnit;
        if (payload.isActive !== undefined)
            data.isActive = Boolean(payload.isActive);
        const updated = await tx.machine.update({ where: { id }, data });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "UPDATE",
                entity: "Machine",
                entityId: id,
                oldData: { name: old.name, capacityPerHr: (0, millHelpers_1.toNum)(old.capacityPerHr), isActive: old.isActive },
                newData: data,
            },
        });
        return updated;
    });
};
// ===============================
// EVENTS — "machine started" / "machine went down"
// A new event closes the machine's open one at the new start time,
// so the manager only taps START or DOWN.
// body: { id?, machineId, type, startedAt?, endedAt?, outputQty?, outputUnit?, reason?, batchId? }
// ===============================
const createEvent = async (data, actor) => {
    const id = (0, millHelpers_1.clientId)(data.id);
    if (id) {
        const existing = await prisma_1.default.machineEvent.findUnique({ where: { id } });
        if (existing)
            return existing;
    }
    if (!data.machineId)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "machineId is required");
    const type = asType(data.type);
    const startedAt = (0, millHelpers_1.parseDateOr)(data.startedAt, new Date(), "startedAt");
    const endedAt = data.endedAt ? (0, millHelpers_1.parseDateOr)(data.endedAt, new Date(), "endedAt") : null;
    if (endedAt && endedAt < startedAt) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "endedAt is before startedAt");
    }
    const reason = (0, millText_1.cleanText)(data.reason, 500);
    if (type === client_1.MachineEventType.DOWN && !reason) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Write why the machine is down (reason)");
    }
    return prisma_1.default.$transaction(async (tx) => {
        const machine = await tx.machine.findUnique({ where: { id: String(data.machineId) } });
        if (!machine || !machine.isActive) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Active machine not found");
        }
        if (data.batchId) {
            const batch = await tx.millBatch.findUnique({ where: { id: String(data.batchId) } });
            if (!batch)
                throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
        }
        // close what was open before this event
        await tx.machineEvent.updateMany({
            where: { machineId: machine.id, endedAt: null, startedAt: { lte: startedAt } },
            data: { endedAt: startedAt },
        });
        return tx.machineEvent.create({
            data: {
                ...(id ? { id } : {}),
                machineId: machine.id,
                type,
                startedAt,
                endedAt,
                outputQty: (0, millHelpers_1.optionalNumber)(data.outputQty, "outputQty"),
                outputUnit: asUnit(data.outputUnit) || (data.outputQty ? machine.capacityUnit : null),
                reason,
                batchId: data.batchId ? String(data.batchId) : null,
                recordedById: actor.id,
            },
            include: { machine: { select: { id: true, code: true, name: true } } },
        });
    });
};
/** close an event: STOP button, or add output */
const updateEvent = async (eventId, data, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.machineEvent.findUnique({ where: { id: eventId } });
        if (!old)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Machine event not found");
        const update = {};
        if (data.endedAt !== undefined) {
            const endedAt = data.endedAt ? (0, millHelpers_1.parseDateOr)(data.endedAt, new Date(), "endedAt") : null;
            if (endedAt && endedAt < old.startedAt) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "endedAt is before startedAt");
            }
            update.endedAt = endedAt;
        }
        if (data.outputQty !== undefined)
            update.outputQty = (0, millHelpers_1.optionalNumber)(data.outputQty, "outputQty");
        if (data.outputUnit !== undefined)
            update.outputUnit = asUnit(data.outputUnit);
        if (data.reason !== undefined)
            update.reason = (0, millText_1.cleanText)(data.reason, 500);
        const updated = await tx.machineEvent.update({ where: { id: eventId }, data: update });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "UPDATE",
                entity: "MachineEvent",
                entityId: eventId,
                oldData: { endedAt: old.endedAt, outputQty: (0, millHelpers_1.toNum)(old.outputQty), reason: old.reason },
                newData: update,
            },
        });
        return updated;
    });
};
const getEvents = async (params) => {
    const r = (0, millHelpers_1.millDayRange)(params.date);
    return prisma_1.default.machineEvent.findMany({
        where: {
            ...(params.machineId && { machineId: params.machineId }),
            // anything that touched this day
            startedAt: { lte: r.end },
            OR: [{ endedAt: null }, { endedAt: { gte: r.start } }],
        },
        orderBy: { startedAt: "asc" },
        include: {
            machine: { select: { id: true, code: true, name: true } },
            batch: { select: { id: true, batchNumber: true } },
            recordedBy: { select: { id: true, name: true } },
        },
    });
};
// ===============================
// DAILY SUMMARY — uptime / downtime per machine
// ===============================
const minutesInside = (start, end, from, to) => {
    const realEnd = end || new Date(Math.min(Date.now(), to.getTime()));
    const a = Math.max(start.getTime(), from.getTime());
    const b = Math.min(realEnd.getTime(), to.getTime());
    return b > a ? Math.round((b - a) / 60_000) : 0;
};
const getDailySummary = async (date) => {
    const r = (0, millHelpers_1.millDayRange)(date);
    const [machines, events] = await Promise.all([
        prisma_1.default.machine.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
        prisma_1.default.machineEvent.findMany({
            where: {
                startedAt: { lte: r.end },
                OR: [{ endedAt: null }, { endedAt: { gte: r.start } }],
            },
            orderBy: { startedAt: "asc" },
        }),
    ]);
    const rows = machines.map((m) => {
        const mine = events.filter((e) => e.machineId === m.id);
        const runs = mine.filter((e) => e.type === client_1.MachineEventType.RUNNING);
        const downs = mine.filter((e) => e.type === client_1.MachineEventType.DOWN);
        const runMinutes = runs.reduce((s, e) => s + minutesInside(e.startedAt, e.endedAt, r.start, r.end), 0);
        const downMinutes = downs.reduce((s, e) => s + minutesInside(e.startedAt, e.endedAt, r.start, r.end), 0);
        const output = runs.reduce((s, e) => s + (0, millHelpers_1.toNum)(e.outputQty), 0);
        const tracked = runMinutes + downMinutes;
        return {
            machine: { id: m.id, code: m.code, name: m.name, capacityPerHr: (0, millHelpers_1.toNum)(m.capacityPerHr), capacityUnit: m.capacityUnit },
            runCount: runs.length,
            downCount: downs.length,
            runMinutes,
            downMinutes,
            uptimePercent: tracked ? Math.round((runMinutes / tracked) * 100) : null,
            output,
            outputUnit: m.capacityUnit,
            // what it could have done in the hours it ran
            possibleOutput: m.capacityPerHr ? Math.round(((0, millHelpers_1.toNum)(m.capacityPerHr) * runMinutes) / 60) : null,
            downReasons: downs.map((d) => ({
                startedAt: d.startedAt,
                endedAt: d.endedAt,
                minutes: minutesInside(d.startedAt, d.endedAt, r.start, r.end),
                reason: d.reason,
            })),
            firstStart: runs[0]?.startedAt || null,
            lastStop: runs.length ? runs[runs.length - 1].endedAt : null,
        };
    });
    const totals = rows.reduce((t, x) => ({
        runMinutes: t.runMinutes + x.runMinutes,
        downMinutes: t.downMinutes + x.downMinutes,
        downCount: t.downCount + x.downCount,
    }), { runMinutes: 0, downMinutes: 0, downCount: 0 });
    return { day: r.day, machines: rows, totals };
};
exports.MachineServices = {
    getMachines,
    createMachine,
    updateMachine,
    createEvent,
    updateEvent,
    getEvents,
    getDailySummary,
};
