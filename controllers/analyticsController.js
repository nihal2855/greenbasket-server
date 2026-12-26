import mongoose from "mongoose";
import { Order, Product, Store, Transaction, User } from "../models/index.js";

export async function getAdminAnalytics(req, res, next) {
    try {
        const [userFacet, totalStores, totalProducts, orderFacet, txFacet] =
            await Promise.all([
                User.aggregate([
                    { $group: { _id: "$role", count: { $sum: 1 } } },
                ]),
                Store.countDocuments(),
                Product.countDocuments({ isActive: true }),
                Order.aggregate([
                    {
                        $facet: {
                            totals: [
                                {
                                    $group: {
                                        _id: null,
                                        totalOrders: { $sum: 1 },
                                        pendingOrders: {
                                            $sum: { $cond: [{ $eq: ["$orderStatus", "Pending"] }, 1, 0] },
                                        },
                                        deliveredOrders: {
                                            $sum: { $cond: [{ $eq: ["$orderStatus", "Delivered"] }, 1, 0] },
                                        },
                                    },
                                },
                            ],
                            byStatus: [{ $group: { _id: "$orderStatus", count: { $sum: 1 } } }],
                        },
                    },
                ]),
                Transaction.aggregate([
                    { $match: { status: "Paid" } },
                    {
                        $facet: {
                            revenue: [{ $group: { _id: null, total: { $sum: "$amount" } } }],
                            monthly: [
                                {
                                    $group: {
                                        _id: {
                                            year: { $year: "$paidAt" },
                                            month: { $month: "$paidAt" },
                                        },
                                        revenue: { $sum: "$amount" },
                                        transactions: { $sum: 1 },
                                    },
                                },
                                { $sort: { "_id.year": 1, "_id.month": 1 } },
                                { $limit: 12 },
                            ],
                        },
                    },
                ]),
            ]);

        const roleMap = Object.fromEntries(userFacet.map((r) => [r._id, r.count]));
        const orderTotals = orderFacet[0]?.totals?.[0] || {};

        res.json({
            totalCustomers: roleMap.customer || 0,
            totalStoreManagers: roleMap.manager || 0,
            totalStores,
            totalProducts,
            totalOrders: orderTotals.totalOrders || 0,
            pendingOrders: orderTotals.pendingOrders || 0,
            deliveredOrders: orderTotals.deliveredOrders || 0,
            totalRevenue: txFacet[0]?.revenue?.[0]?.total || 0,
            ordersByStatus: (orderFacet[0]?.byStatus || []).map((s) => ({
                status: s._id,
                count: s.count,
            })),
            monthlyRevenue: (txFacet[0]?.monthly || []).map((m) => ({
                period: `${m._id.year}-${String(m._id.month).padStart(2, "0")}`,
                revenue: m.revenue,
                transactions: m.transactions,
            })),
        });
    } catch (err) {
        next(err);
    }
}

export async function getManagerAnalytics(req, res, next) {
    try {
        if (!req.user.assignedStore) {
            return res.status(400).json({ message: "No store assigned to this manager yet" });
        }
        const storeId = new mongoose.Types.ObjectId(req.user.assignedStore);

        const [productStats, orderFacet] = await Promise.all([
            Product.aggregate([
                { $match: { store: storeId, isActive: true } },
                {
                    $group: {
                        _id: null,
                        totalProducts: { $sum: 1 },
                        availableProducts: {
                            $sum: { $cond: [{ $gt: ["$stock", 0] }, 1, 0] },
                        },
                        lowStockProducts: {
                            $sum: {
                                $cond: [
                                    { $and: [{ $gt: ["$stock", 0] }, { $lte: ["$stock", 10] }] },
                                    1,
                                    0,
                                ],
                            },
                        },
                        outOfStockProducts: {
                            $sum: { $cond: [{ $eq: ["$stock", 0] }, 1, 0] },
                        },
                    },
                },
            ]),
            Order.aggregate([
                { $match: { store: storeId } },
                {
                    $facet: {
                        totals: [
                            {
                                $group: {
                                    _id: null,
                                    totalOrders: { $sum: 1 },
                                    pendingOrders: {
                                        $sum: { $cond: [{ $eq: ["$orderStatus", "Pending"] }, 1, 0] },
                                    },
                                    completedOrders: {
                                        $sum: { $cond: [{ $eq: ["$orderStatus", "Delivered"] }, 1, 0] },
                                    },
                                    totalSales: {
                                        $sum: {
                                            $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0],
                                        },
                                    },
                                },
                            },
                        ],
                        byStatus: [{ $group: { _id: "$orderStatus", count: { $sum: 1 } } }],
                    },
                },
            ]),
        ]);

        const p = productStats[0] || {};
        const o = orderFacet[0]?.totals?.[0] || {};

        res.json({
            totalProducts: p.totalProducts || 0,
            availableProducts: p.availableProducts || 0,
            lowStockProducts: p.lowStockProducts || 0,
            outOfStockProducts: p.outOfStockProducts || 0,
            totalOrders: o.totalOrders || 0,
            pendingOrders: o.pendingOrders || 0,
            completedOrders: o.completedOrders || 0,
            totalSales: o.totalSales || 0,
            ordersByStatus: (orderFacet[0]?.byStatus || []).map((s) => ({
                status: s._id,
                count: s.count,
            })),
        });
    } catch (err) {
        next(err);
    }
}

export async function getCustomerAnalytics(req, res, next) {
    try {
        const customerId = new mongoose.Types.ObjectId(req.user._id);

        const [facet] = await Order.aggregate([
            { $match: { customer: customerId } },
            {
                $facet: {
                    totals: [
                        {
                            $group: {
                                _id: null,
                                totalOrders: { $sum: 1 },
                                pendingOrders: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $in: [
                                                    "$orderStatus",
                                                    [
                                                        "Pending",
                                                        "Confirmed",
                                                        "Processing",
                                                        "Ready for Delivery",
                                                        "Out for Delivery",
                                                    ],
                                                ],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                completedOrders: {
                                    $sum: { $cond: [{ $eq: ["$orderStatus", "Delivered"] }, 1, 0] },
                                },
                                cancelledOrders: {
                                    $sum: { $cond: [{ $eq: ["$orderStatus", "Cancelled"] }, 1, 0] },
                                },
                            },
                        },
                    ],
                    recentOrders: [
                        { $sort: { createdAt: -1 } },
                        { $limit: 5 },
                        {
                            $lookup: {
                                from: "stores",
                                localField: "store",
                                foreignField: "_id",
                                as: "storeInfo",
                            },
                        },
                        { $unwind: { path: "$storeInfo", preserveNullAndEmptyArrays: true } },
                        {
                            $project: {
                                orderNumber: 1,
                                totalAmount: 1,
                                paymentStatus: 1,
                                orderStatus: 1,
                                createdAt: 1,
                                storeName: "$storeInfo.name",
                            },
                        },
                    ],
                },
            },
        ]);

        const t = facet?.totals?.[0] || {};
        res.json({
            totalOrders: t.totalOrders || 0,
            pendingOrders: t.pendingOrders || 0,
            completedOrders: t.completedOrders || 0,
            cancelledOrders: t.cancelledOrders || 0,
            recentOrders: facet?.recentOrders || [],
        });
    } catch (err) {
        next(err);
    }
}
