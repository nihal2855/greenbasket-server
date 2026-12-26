import express from "express";
import { chatWithGroceryAI } from "../controllers/aiController.js";

const router = express.Router();
const requestBuckets = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 15;

function rateLimitAI(req, res, next) {
    const key = req.ip || "anonymous";
    const now = Date.now();
    const entry = requestBuckets.get(key);

    if (!entry || now - entry.start > WINDOW_MS) {
        requestBuckets.set(key, { start: now, count: 1 });
        return next();
    }

    if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
        return res.status(429).json({
            message: "Too many AI requests. Please wait a minute and try again.",
        });
    }

    entry.count += 1;
    next();
}

router.post("/chat", rateLimitAI, chatWithGroceryAI);

export default router;
