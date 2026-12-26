import express from "express";
import { Order, Transaction } from "../models/index.js";
import {
    handleSSLFailOrCancel,
    handleSSLSuccess,
    initCheckout,
} from "../controllers/paymentController.js";
import { verifyJWT } from "../middleware/auth.js";

const router = express.Router();

const resolveFailOrCancel = (status) => (req, res, next) =>
    handleSSLFailOrCancel(status)
        .then((handler) => handler(req, res, next))
        .catch(next);

router.post("/checkout", verifyJWT, initCheckout);
router.post("/success", handleSSLSuccess);
router.post("/fail", resolveFailOrCancel("Failed"));
router.post("/cancel", resolveFailOrCancel("Cancelled"));
router.post("/ipn", (req, res) => {
    res.status(200).json({ received: true });
});

router.get("/status/:tranId", verifyJWT, async (req, res, next) => {
    try {
        const query = { transactionId: req.params.tranId };
        if (req.user.role !== "admin") {
            query.customer = req.user._id;
        }

        const transaction = await Transaction.findOne(query).lean();
        if (!transaction) {
            return res.status(404).json({ message: "Transaction not found" });
        }

        const orders = await Order.find({ paymentGroupId: transaction.paymentGroupId })
            .populate("store", "name address")
            .lean();

        res.json({ transaction, orders });
    } catch (err) {
        next(err);
    }
});

export default router;
