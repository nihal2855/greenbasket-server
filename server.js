import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import storeRoutes from "./routes/storeRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";

dotenv.config();
const app = express();

app.set("trust proxy", 1);

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

const corsMiddleware = cors({
    origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
        return cb(new Error("CORS origin blocked"));
    },
    credentials: true,
});

const sslCallbackPaths = new Set([
    "/api/payment/success",
    "/api/payment/fail",
    "/api/payment/cancel",
    "/api/payment/ipn",
]);

app.use((req, res, next) => {
    const cleanPath = req.path.replace(/\/+$/, "");
    if (sslCallbackPaths.has(cleanPath)) {
        return next();
    }
    return corsMiddleware(req, res, next);
});

app.use(express.json({ limit: "2mb" }));
// Required for SSLCommerz form-urlencoded POST callbacks
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Ensure DB connection before handling API requests (prevents cold-start 504s)
app.use(async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (err) {
        res.status(503).json({ message: "Database connection unavailable" });
    }
});

app.get("/", (req, res) => {
    res.json({ status: "ok", app: "GreenBasket API", health: "/api/health" });
});

app.get("/api/health", (req, res) => res.json({ status: "ok", app: "GreenBasket API" }));

app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/stores", storeRoutes);
app.use("/api/ai", aiRoutes);

app.use((req, res) => {
    res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
    console.error(err);
    const status = err.status || 500;
    res.status(status).json({ message: err.message || "Internal server error" });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`GreenBasket server running on port ${PORT}`));
