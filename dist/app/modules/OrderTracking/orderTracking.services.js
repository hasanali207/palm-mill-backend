"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderTrackingService = void 0;
const client_1 = require("@prisma/client");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const getOrderTracking = async (orderNumber) => {
    const normalizedOrderNumber = orderNumber?.trim();
    if (!normalizedOrderNumber) {
        throw new ApiErrors_1.default(400, "Order number is required");
    }
    const order = await prisma_1.default.order.findUnique({
        where: {
            orderNumber: normalizedOrderNumber,
        },
        select: {
            orderNumber: true,
            orderDate: true,
            status: true,
            promisedDeliveryDate: true,
            plannedStartDate: true,
            plannedCompletionDate: true,
            deliveredAt: true,
            deliveryAddress: true,
            createdAt: true,
            updatedAt: true,
            cancellationReason: true,
            client: {
                select: {
                    name: true,
                    city: true,
                },
            },
            items: {
                select: {
                    quantity: true,
                    blockType: {
                        select: {
                            name: true,
                            size: true,
                        },
                    },
                },
            },
            scheduleItems: {
                select: {
                    plannedDate: true,
                    plannedQty: true,
                    blockType: {
                        select: {
                            name: true,
                            size: true,
                        },
                    },
                },
                orderBy: {
                    plannedDate: "asc",
                },
            },
            allocations: {
                select: {
                    quantity: true,
                    deliveredQty: true,
                    releasedQty: true,
                    blockType: {
                        select: {
                            name: true,
                            size: true,
                        },
                    },
                },
            },
            deliveries: {
                select: {
                    deliveryNumber: true,
                    status: true,
                    plannedDate: true,
                    actualDate: true,
                    destination: true,
                    items: {
                        select: {
                            quantity: true,
                            allocation: {
                                select: {
                                    blockType: {
                                        select: {
                                            name: true,
                                            size: true,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                orderBy: {
                    createdAt: "asc",
                },
            },
        },
    });
    if (!order) {
        throw new ApiErrors_1.default(404, "Order not found. Please check your order number.");
    }
    // --------------------------------------------------
    // 1. Aggregate ordered quantities by block type + size
    // --------------------------------------------------
    const orderedQuantities = new Map();
    for (const item of order.items) {
        const key = `${item.blockType.name}::${item.blockType.size}`;
        const existing = orderedQuantities.get(key);
        if (existing) {
            existing.ordered += item.quantity;
        }
        else {
            orderedQuantities.set(key, {
                blockType: item.blockType.name,
                size: item.blockType.size,
                ordered: item.quantity,
            });
        }
    }
    // --------------------------------------------------
    // 2. Item-wise progress
    // --------------------------------------------------
    const itemProgress = Array.from(orderedQuantities.values()).map((item) => {
        const relatedAllocations = order.allocations.filter((allocation) => allocation.blockType.name === item.blockType &&
            allocation.blockType.size === item.size);
        const allocated = relatedAllocations.reduce((total, allocation) => total + allocation.quantity, 0);
        const delivered = relatedAllocations.reduce((total, allocation) => total + allocation.deliveredQty, 0);
        const released = relatedAllocations.reduce((total, allocation) => total + allocation.releasedQty, 0);
        return {
            blockType: item.blockType,
            size: item.size,
            ordered: item.ordered,
            allocated,
            delivered,
            remaining: Math.max(item.ordered - delivered, 0),
            released,
        };
    });
    // --------------------------------------------------
    // 3. Order summary
    // --------------------------------------------------
    const totalOrdered = order.items.reduce((total, item) => total + item.quantity, 0);
    const totalAllocated = itemProgress.reduce((total, item) => total + item.allocated, 0);
    const totalDelivered = itemProgress.reduce((total, item) => total + item.delivered, 0);
    const totalScheduled = order.scheduleItems.reduce((total, item) => total + item.plannedQty, 0);
    const totalRemaining = Math.max(totalOrdered - totalDelivered, 0);
    const deliveryProgress = totalOrdered > 0
        ? Math.min(Math.round((totalDelivered / totalOrdered) * 100), 100)
        : 0;
    // --------------------------------------------------
    // 6. Delivery tracking flags
    // --------------------------------------------------
    const hasDeliveryInTransit = order.deliveries.some((delivery) => delivery.status === "IN_TRANSIT");
    const deliveredByDelivery = order.deliveries.reduce((total, delivery) => total +
        (delivery.status === "DELIVERED"
            ? delivery.items.reduce((sum, item) => sum + item.quantity, 0)
            : 0), 0);
    // --------------------------------------------------
    // 7. Status helpers
    // --------------------------------------------------
    const scheduledStatuses = [
        client_1.OrderStatus.SCHEDULED,
        client_1.OrderStatus.IN_PRODUCTION,
        client_1.OrderStatus.CURING,
        client_1.OrderStatus.READY_FOR_DELIVERY,
        client_1.OrderStatus.PARTIALLY_DELIVERED,
        client_1.OrderStatus.DELIVERED,
    ];
    const productionStatuses = [
        client_1.OrderStatus.IN_PRODUCTION,
        client_1.OrderStatus.CURING,
        client_1.OrderStatus.READY_FOR_DELIVERY,
        client_1.OrderStatus.PARTIALLY_DELIVERED,
        client_1.OrderStatus.DELIVERED,
    ];
    const curingCompletedStatuses = [
        client_1.OrderStatus.READY_FOR_DELIVERY,
        client_1.OrderStatus.PARTIALLY_DELIVERED,
        client_1.OrderStatus.DELIVERED,
    ];
    const deliveryReadyStatuses = [
        client_1.OrderStatus.READY_FOR_DELIVERY,
        client_1.OrderStatus.PARTIALLY_DELIVERED,
        client_1.OrderStatus.DELIVERED,
    ];
    const isCancelled = order.status === client_1.OrderStatus.CANCELLED;
    // --------------------------------------------------
    // 8. Timeline
    // --------------------------------------------------
    const timeline = [
        {
            key: "CONFIRMED",
            label: "Order confirmed",
            completed: true,
            date: order.orderDate,
        },
        {
            key: "SCHEDULED",
            label: "Production scheduled",
            completed: !isCancelled && scheduledStatuses.includes(order.status),
            date: order.scheduleItems[0]?.plannedDate ?? null,
        },
        {
            key: "READY_FOR_DELIVERY",
            label: "Ready for delivery",
            completed: !isCancelled && deliveryReadyStatuses.includes(order.status),
            date: order.plannedCompletionDate,
        },
        {
            key: "DELIVERED",
            label: "Order delivered",
            completed: !isCancelled && order.status === client_1.OrderStatus.DELIVERED,
            date: order.deliveredAt,
        },
    ];
    // --------------------------------------------------
    // 9. Return tracking response
    // --------------------------------------------------
    return {
        orderNumber: order.orderNumber,
        status: order.status,
        orderDate: order.orderDate,
        createdAt: order.createdAt,
        lastUpdated: order.updatedAt,
        promisedDeliveryDate: order.promisedDeliveryDate,
        plannedStartDate: order.plannedStartDate,
        plannedCompletionDate: order.plannedCompletionDate,
        deliveredAt: order.deliveredAt,
        deliveryAddress: order.deliveryAddress,
        client: {
            name: order.client.name,
            city: order.client.city,
        },
        summary: {
            totalOrdered,
            totalAllocated,
            totalScheduled,
            totalDelivered,
            totalRemaining,
            deliveryProgress,
        },
        items: itemProgress,
        timeline,
        deliveries: order.deliveries.map((delivery) => ({
            deliveryNumber: delivery.deliveryNumber,
            status: delivery.status,
            plannedDate: delivery.plannedDate,
            actualDate: delivery.actualDate,
            destination: delivery.destination,
            items: delivery.items.map((item) => ({
                quantity: item.quantity,
                blockType: item.allocation.blockType.name,
                size: item.allocation.blockType.size,
            })),
        })),
        cancellation: isCancelled
            ? {
                reason: order.cancellationReason,
            }
            : null,
        trackingFlags: {
            hasDeliveryInTransit,
            deliveredByDelivery,
        },
    };
};
exports.OrderTrackingService = {
    getOrderTracking,
};
