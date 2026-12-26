import jwt from "jsonwebtoken";
import { User } from "../models/index.js";

export function signToken(userId, role) {
    return jwt.sign({ sub: userId, role }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    });
}

export function setAuthCookie(res, token) {
    const isProd = process.env.NODE_ENV === "production";
    res.cookie("gb_token", token, {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? "none" : "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: "/",
    });
}

export async function verifyJWT(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        const token =
            req.cookies?.gb_token ||
            (authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null);

        if (!token) {
            return res.status(401).json({ message: "Authentication required" });
        }

        const payload = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(payload.sub).select("-password");

        if (!user) {
            return res.status(401).json({ message: "User account no longer exists" });
        }
        if (!user.isActive) {
            return res.status(403).json({ message: "Your account has been deactivated" });
        }

        req.user = user;
        next();
    } catch {
        return res.status(401).json({ message: "Invalid or expired session" });
    }
}

export const requireRole =
    (...allowedRoles) =>
        (req, res, next) => {
            if (!req.user || !allowedRoles.includes(req.user.role)) {
                return res.status(403).json({ message: "Access denied for your role" });
            }
            next();
        };
