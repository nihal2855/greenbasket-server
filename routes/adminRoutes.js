import express from "express";
import mongoose from "mongoose";
import { Order, Store, Transaction, User } from "../models/index.js";
import { requireRole, verifyJWT } from "../middleware/auth.js";

const router = express.Router();

router.use(verifyJWT, requireRole("admin"));

router.get("/managers", async (req, res, next) => {
    try {
        const managers = await User.find({ role: "manager" })
            .select("-password")
            .populate("assignedStore", "name slug address isActive")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ managers });
    } catch (err) {
        next(err);
    }
});

router.patch("/managers/:id/status", async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid manager ID" });
        }

        const manager = await User.findOne({
            _id: req.params.id,
            role: "manager",
        }).select("-password");

        if (!manager) {
            return res.status(404).json({ message: "Store manager not found" });
        }

        const nextStatus =
            typeof req.body.isActive === "boolean" ? req.body.isActive : !manager.isActive;

        manager.isActive = nextStatus;
        await manager.save();

        if (manager.assignedStore) {
            await Store.updateOne(
                { _id: manager.assignedStore },
                { $set: { isActive: nextStatus } }
            );
        }

        const populated = await User.findById(manager._id)
            .select("-password")
            .populate("assignedStore", "name slug address isActive");

        res.json({
            message: `Manager account ${nextStatus ? "activated" : "deactivated"}`,
            manager: populated,
        });
    } catch (err) {
        next(err);
    }
});

router.get("/transactions", async (req, res, next) => {
    try {
        const { status } = req.query;
        const filter = {};
        if (status && status !== "All") {
            filter.status = status;
        }

        const transactions = await Transaction.find(filter)
            .populate("customer", "name email phone")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ transactions });
    } catch (err) {
        next(err);
    }
});

router.get("/stores", async (req, res, next) => {
    try {
        const stores = await Store.find()
            .populate("manager", "name email isActive")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ stores });
    } catch (err) {
        next(err);
    }
});

router.get("/customers", async (req, res, next) => {
    try {
        const customers = await User.find({ role: "customer" })
            .select("-password")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ customers });
    } catch (err) {
        next(err);
    }
});

router.get("/orders", async (req, res, next) => {
    try {
        const orders = await Order.find()
            .populate("customer", "name email")
            .populate("store", "name")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ orders });
    } catch (err) {
        next(err);
    }
});

export default router;
