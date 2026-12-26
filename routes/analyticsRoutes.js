import express from "express";
import {
    getAdminAnalytics,
    getCustomerAnalytics,
    getManagerAnalytics,
} from "../controllers/analyticsController.js";
import { requireRole, verifyJWT } from "../middleware/auth.js";

const router = express.Router();

router.use(verifyJWT);

router.get("/admin", requireRole("admin"), getAdminAnalytics);
router.get("/manager", requireRole("manager"), getManagerAnalytics);
router.get("/customer", requireRole("customer"), getCustomerAnalytics);

export default router;
