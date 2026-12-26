import express from "express";
import { Store } from "../models/index.js";
import { requireRole, verifyJWT } from "../middleware/auth.js";

const router = express.Router();

router.get("/", async (req, res, next) => {
    try {
        const stores = await Store.find({ isActive: true })
            .select("name slug description address logo")
            .sort({ name: 1 })
            .lean();

        res.json({ stores });
    } catch (err) {
        next(err);
    }
});

router.get("/mine", verifyJWT, requireRole("manager"), async (req, res, next) => {
    try {
        if (!req.user.assignedStore) {
            return res.status(404).json({ message: "No store assigned" });
        }
        const store = await Store.findById(req.user.assignedStore).lean();
        if (!store) {
            return res.status(404).json({ message: "Store not found" });
        }
        res.json({ store });
    } catch (err) {
        next(err);
    }
});

router.patch("/mine", verifyJWT, requireRole("manager"), async (req, res, next) => {
    try {
        if (!req.user.assignedStore) {
            return res.status(404).json({ message: "No store assigned" });
        }
        const { name, description, address, logo } = req.body;
        const updates = {};
        if (typeof name === "string" && name.trim()) updates.name = name.trim();
        if (typeof description === "string") updates.description = description.trim();
        if (typeof address === "string") updates.address = address.trim();
        if (typeof logo === "string") updates.logo = logo.trim();

        const store = await Store.findByIdAndUpdate(
            req.user.assignedStore,
            { $set: updates },
            { new: true, runValidators: true }
        );

        res.json({ message: "Store updated successfully", store });
    } catch (err) {
        next(err);
    }
});

export default router;
