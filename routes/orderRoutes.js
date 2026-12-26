import express from "express";
import mongoose from "mongoose";
import { Order, Product, Transaction } from "../models/index.js";
import { requireRole, verifyJWT } from "../middleware/auth.js";

const router = express.Router();

const MANAGER_ALLOWED_STATUSES = [
    "Pending",
    "Confirmed",
    "Processing",
    "Ready for Delivery",
    "Out for Delivery",
    "Delivered",
    "Cancelled",
];

async function restoreOrderStock(order) {
    for (const item of order.items) {
        await Product.updateOne(
            { _id: item.product },
            { $inc: { stock: item.quantity } }
        );
    }
}

router.use(verifyJWT);

router.get("/my", async (req, res, next) => {
    try {
        const orders = await Order.find({ customer: req.user._id })
            .populate("store", "name address")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ orders });
    } catch (err) {
        next(err);
    }
});

router.patch("/:id/cancel", async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid order ID" });
        }

        const order = await Order.findOne({
            _id: req.params.id,
            customer: req.user._id,
        });

        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }
        if (!["Pending", "Confirmed"].includes(order.orderStatus)) {
            return res.status(400).json({
                message: "Only pending or confirmed orders can be cancelled",
            });
        }

        const shouldRestoreStock =
            order.paymentMethod === "COD" || order.paymentStatus === "Paid";

        order.orderStatus = "Cancelled";
        if (order.paymentStatus === "Unpaid") {
            order.paymentStatus = "Cancelled";
        }
        await order.save();

        if (shouldRestoreStock) {
            await restoreOrderStock(order);
        }

        res.json({ message: "Order cancelled successfully", order });
    } catch (err) {
        next(err);
    }
});

router.get("/manager", requireRole("manager"), async (req, res, next) => {
    try {
        if (!req.user.assignedStore) {
            return res.json({ orders: [] });
        }

        const orders = await Order.find({ store: req.user.assignedStore })
            .populate("customer", "name email phone")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ orders });
    } catch (err) {
        next(err);
    }
});

router.patch("/:id/status", requireRole("manager"), async (req, res, next) => {
    try {
        const { orderStatus } = req.body;
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid order ID" });
        }
        if (!MANAGER_ALLOWED_STATUSES.includes(orderStatus)) {
            return res.status(400).json({ message: "Invalid order status" });
        }

        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }
        if (!req.user.assignedStore || order.store.toString() !== req.user.assignedStore.toString()) {
            return res.status(403).json({ message: "You can only update orders for your assigned store" });
        }

        const prevStatus = order.orderStatus;
        if (prevStatus === "Cancelled" && orderStatus !== "Cancelled") {
            return res.status(400).json({ message: "Cancelled orders cannot be reopened" });
        }

        order.orderStatus = orderStatus;

        if (orderStatus === "Cancelled" && prevStatus !== "Cancelled") {
            const shouldRestoreStock =
                order.paymentMethod === "COD" || order.paymentStatus === "Paid";
            if (shouldRestoreStock) {
                await restoreOrderStock(order);
            }
            if (order.paymentStatus === "Unpaid") {
                order.paymentStatus = "Cancelled";
            }
        }

        if (orderStatus === "Delivered" && order.paymentMethod === "COD") {
            order.paymentStatus = "Paid";
            const allGroupOrders = await Order.find({ paymentGroupId: order.paymentGroupId });
            const allSettled = allGroupOrders.every((o) =>
                o._id.equals(order._id) ? true : o.paymentStatus === "Paid" || o.orderStatus === "Cancelled"
            );
            if (allSettled) {
                await Transaction.updateOne(
                    { transactionId: order.transactionId },
                    { $set: { status: "Paid", paidAt: new Date() } }
                );
            }
        }

        await order.save();
        res.json({ message: "Order status updated", order });
    } catch (err) {
        next(err);
    }
});

export default router;
