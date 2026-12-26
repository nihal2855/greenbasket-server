import crypto from "crypto";
import express from "express";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
import { Store, User } from "../models/index.js";
import { setAuthCookie, signToken, verifyJWT } from "../middleware/auth.js";

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

function isStrongPassword(password = "") {
    return (
        typeof password === "string" &&
        password.length >= 6 &&
        /[A-Z]/.test(password) &&
        /[a-z]/.test(password)
    );
}

function sanitizeUser(user) {
    return {
        _id: user._id,
        name: user.name,
        email: user.email,
        photoURL: user.photoURL,
        role: user.role,
        isActive: user.isActive,
        authProvider: user.authProvider,
        assignedStore: user.assignedStore,
        phone: user.phone,
        address: user.address,
        createdAt: user.createdAt,
    };
}

function normalizeRegistrationRole(rawRole) {
    if (rawRole === "manager" || rawRole === "Store Manager") return "manager";
    return "customer";
}

function slugify(value = "store") {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "store";
}

async function createDefaultStoreForManager(user) {
    const suffix = crypto.randomBytes(2).toString("hex");
    const storeName = `${user.name}'s Grocery Store`;
    const store = await Store.create({
        name: storeName,
        slug: `${slugify(user.name)}-${suffix}`,
        description: "Fresh daily groceries delivered to your doorstep.",
        address: "Dhaka, Bangladesh",
        logo: user.photoURL || "",
        manager: user._id,
        isActive: true,
    });
    user.assignedStore = store._id;
    await user.save();
    return store;
}

async function sendEmail({ to, subject, html, text = "" }) {
    if (process.env.GMAIL_SCRIPT_URL && process.env.GMAIL_SCRIPT_SECRET) {
        const response = await fetch(process.env.GMAIL_SCRIPT_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                secret: process.env.GMAIL_SCRIPT_SECRET,
                to,
                subject,
                html,
                text,
            }),
            signal: AbortSignal.timeout(15000),
        });

        const raw = await response.text();
        let result;
        try {
            result = JSON.parse(raw);
        } catch {
            throw new Error("Invalid response from Gmail script URL (check Who has access = Anyone)");
        }

        if (!response.ok || !result?.ok) {
            throw new Error(result?.message || "Gmail Apps Script failed to send email");
        }
        return true;
    }

    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
        const smtpPort = Number(process.env.SMTP_PORT || 587);
        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
            },
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 10000,
        });

        await transporter.sendMail({
            from: `"GreenBasket" <${process.env.SMTP_USER}>`,
            to,
            subject,
            text,
            html,
        });
        return true;
    }

    return false;
}

router.post("/register", async (req, res, next) => {
    try {
        const { name, email, photoURL = "", password, role } = req.body;
        if (!name?.trim() || !email?.trim() || !password) {
            return res.status(400).json({ message: "Name, email, and password are required" });
        }
        if (!isStrongPassword(password)) {
            return res.status(400).json({
                message: "Password must be at least 6 characters with uppercase and lowercase letters",
            });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const existing = await User.findOne({ email: normalizedEmail });
        if (existing) {
            return res.status(409).json({ message: "An account with this email already exists" });
        }

        const hashedPassword = await bcrypt.hash(password, 12);
        const assignedRole = normalizeRegistrationRole(role);

        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            photoURL: photoURL.trim(),
            password: hashedPassword,
            role: assignedRole,
            authProvider: "local",
            isActive: true,
        });

        if (assignedRole === "manager") {
            await createDefaultStoreForManager(user);
        }

        const populated = await User.findById(user._id).populate(
            "assignedStore",
            "name slug address logo description"
        );

        res.status(201).json({
            message: "Registration successful. Please log in.",
            user: sanitizeUser(populated),
        });
    } catch (err) {
        next(err);
    }
});

router.post("/login", async (req, res, next) => {
    try {
        const { email, password } = req.body;
        if (!email?.trim() || !password) {
            return res.status(400).json({ message: "Email and password are required" });
        }

        const user = await User.findOne({ email: email.trim().toLowerCase() })
            .select("+password")
            .populate("assignedStore", "name slug address logo description");

        if (!user || !user.password) {
            return res.status(401).json({ message: "Invalid email or password" });
        }

        const matches = await bcrypt.compare(password, user.password);
        if (!matches) {
            return res.status(401).json({ message: "Invalid email or password" });
        }

        if (!user.isActive) {
            return res.status(403).json({ message: "Your account has been deactivated" });
        }

        const token = signToken(user._id.toString(), user.role);
        setAuthCookie(res, token);

        res.json({
            token,
            user: sanitizeUser(user),
        });
    } catch (err) {
        next(err);
    }
});

router.post("/google", async (req, res, next) => {
    try {
        const { credential, role } = req.body;
        if (!credential) {
            return res.status(400).json({ message: "Google credential token is required" });
        }
        if (!process.env.GOOGLE_CLIENT_ID) {
            return res.status(503).json({ message: "Google OAuth is not configured on the server" });
        }

        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: process.env.GOOGLE_CLIENT_ID,
        });
        const payload = ticket.getPayload();
        if (!payload?.email) {
            return res.status(401).json({ message: "Unable to verify Google account" });
        }

        const normalizedEmail = payload.email.toLowerCase();
        let user = await User.findOne({ email: normalizedEmail });

        if (!user) {
            const assignedRole = normalizeRegistrationRole(role);
            user = await User.create({
                name: payload.name || normalizedEmail.split("@")[0],
                email: normalizedEmail,
                photoURL: payload.picture || "",
                role: assignedRole,
                authProvider: "google",
                isActive: true,
            });
            if (assignedRole === "manager") {
                await createDefaultStoreForManager(user);
            }
        } else if (!user.isActive) {
            return res.status(403).json({ message: "Your account has been deactivated" });
        }

        const populated = await User.findById(user._id).populate(
            "assignedStore",
            "name slug address logo description"
        );

        const token = signToken(populated._id.toString(), populated.role);
        setAuthCookie(res, token);

        res.json({
            token,
            user: sanitizeUser(populated),
        });
    } catch (err) {
        next(err);
    }
});

router.post("/logout", (req, res) => {
    const isProd = process.env.NODE_ENV === "production";
    res.clearCookie("gb_token", {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? "none" : "lax",
        path: "/",
    });
    res.json({ message: "Logged out successfully" });
});

router.get("/me", verifyJWT, async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id).populate(
            "assignedStore",
            "name slug address logo description"
        );
        res.json({ user: sanitizeUser(user) });
    } catch (err) {
        next(err);
    }
});

router.patch("/profile", verifyJWT, async (req, res, next) => {
    try {
        const { name, photoURL, phone, address } = req.body;
        const updates = {};
        if (typeof name === "string" && name.trim()) updates.name = name.trim();
        if (typeof photoURL === "string") updates.photoURL = photoURL.trim();
        if (typeof phone === "string") updates.phone = phone.trim();
        if (typeof address === "string") updates.address = address.trim();

        const user = await User.findByIdAndUpdate(
            req.user._id,
            { $set: updates },
            { new: true, runValidators: true }
        ).populate("assignedStore", "name slug address logo description");

        res.json({
            message: "Profile updated successfully",
            user: sanitizeUser(user),
        });
    } catch (err) {
        next(err);
    }
});

router.post("/forgot-password", async (req, res, next) => {
    try {
        const { email } = req.body;
        if (!email?.trim()) {
            return res.status(400).json({ message: "Email is required" });
        }

        const user = await User.findOne({ email: email.trim().toLowerCase() });
        if (!user) {
            return res.json({ message: "If that email exists, a reset link has been sent." });
        }

        const rawToken = crypto.randomBytes(32).toString("hex");
        const hashedToken = crypto.createHash("sha256").update(rawToken).digest("hex");

        user.resetPasswordToken = hashedToken;
        user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
        await user.save();

        const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000")
            .split(",")[0]
            .trim()
            .replace(/\/+$/, "");
        const resetUrl = `${clientUrl}/forgot-password?token=${rawToken}`;

        try {
            await sendEmail({
                to: user.email,
                subject: "Reset your GreenBasket password",
                text: `Click the link below to reset your password (expires in 15 minutes): ${resetUrl}`,
                html: `<p>Click the link below to reset your password (expires in 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
            });
        } catch (mailErr) {
            console.error("Reset email send error:", mailErr.message);
            user.resetPasswordToken = undefined;
            user.resetPasswordExpires = undefined;
            await user.save();
            return res.status(503).json({
                message: "Unable to send reset email right now. Please try again later.",
            });
        }

        res.json({
            message: "If that email exists, a reset link has been sent.",
            ...(process.env.NODE_ENV !== "production" ? { resetUrl } : {}),
        });
    } catch (err) {
        next(err);
    }
});

router.post("/reset-password", async (req, res, next) => {
    try {
        const { token, password } = req.body;
        if (!token || !password) {
            return res.status(400).json({ message: "Token and new password are required" });
        }
        if (!isStrongPassword(password)) {
            return res.status(400).json({
                message: "Password must be at least 6 characters with uppercase and lowercase letters",
            });
        }

        const hashedToken = crypto.createHash("sha256").update(token).digest("hex");
        const user = await User.findOne({
            resetPasswordToken: hashedToken,
            resetPasswordExpires: { $gt: new Date() },
        }).select("+resetPasswordToken +resetPasswordExpires");

        if (!user) {
            return res.status(400).json({ message: "Reset link is invalid or has expired" });
        }

        user.password = await bcrypt.hash(password, 12);
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        await user.save();

        res.json({ message: "Password reset successful. Please log in." });
    } catch (err) {
        next(err);
    }
});

export default router;
