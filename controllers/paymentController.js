import crypto from "crypto";
import { Cart, Order, Product, Transaction } from "../models/index.js";

const DELIVERY_FEE_PER_STORE = 60;

export async function initCheckout(req, res, next) {
    try {
        const { customerName, contactNumber, deliveryAddress, paymentMethod } = req.body;
        if (!customerName?.trim() || !contactNumber?.trim() || !deliveryAddress?.trim()) {
            return res.status(400).json({ message: "Complete delivery address details are required" });
        }
        if (!["SSLCommerz", "COD"].includes(paymentMethod)) {
            return res.status(400).json({ message: "Select Cash on Delivery or SSLCommerz" });
        }

        const cart = await Cart.findOne({ user: req.user._id }).populate({
            path: "items.product",
            populate: { path: "store", select: "name manager" },
        });

        if (!cart || cart.items.length === 0) {
            return res.status(400).json({ message: "Your cart is empty" });
        }

        // Group items by store so each Store Manager sees only their store's orders
        const storeGroups = new Map();
        for (const item of cart.items) {
            const p = item.product;
            if (!p || !p.isActive) {
                return res.status(400).json({ message: "One or more cart items are unavailable" });
            }
            if (p.stock < item.quantity) {
                return res.status(400).json({ message: `Insufficient stock for ${p.name}` });
            }
            const key = String(p.store._id);
            if (!storeGroups.has(key)) {
                storeGroups.set(key, { store: p.store, items: [] });
            }
            storeGroups.get(key).items.push({ p, quantity: item.quantity });
        }

        const tranId = `GB-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
        const createdOrders = [];
        let grandTotal = 0;

        for (const { store, items } of storeGroups.values()) {
            let subtotal = 0;
            let discount = 0;
            const orderItems = items.map(({ p, quantity }) => {
                const hasDiscount = p.discountedPrice > 0 && p.discountedPrice < p.price;
                const unitEffective = hasDiscount ? p.discountedPrice : p.price;
                subtotal += p.price * quantity;
                discount += (p.price - unitEffective) * quantity;
                return {
                    product: p._id,
                    name: p.name,
                    image: p.image,
                    unit: p.unit,
                    price: p.price,
                    discountedPrice: hasDiscount ? p.discountedPrice : 0,
                    quantity,
                };
            });

            const totalAmount = subtotal - discount + DELIVERY_FEE_PER_STORE;
            grandTotal += totalAmount;

            const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${crypto
                .randomBytes(2)
                .toString("hex")
                .toUpperCase()}`;

            const order = await Order.create({
                orderNumber,
                paymentGroupId: tranId,
                customer: req.user._id,
                store: store._id,
                manager: store.manager,
                items: orderItems,
                deliveryInfo: { customerName, contactNumber, deliveryAddress },
                subtotal,
                discount,
                deliveryCharge: DELIVERY_FEE_PER_STORE,
                totalAmount,
                paymentMethod,
                paymentStatus: "Unpaid",
                orderStatus: "Pending",
                transactionId: tranId,
            });
            createdOrders.push(order);
        }

        await Transaction.create({
            transactionId: tranId,
            paymentGroupId: tranId,
            orderNumbers: createdOrders.map((o) => o.orderNumber),
            orders: createdOrders.map((o) => o._id),
            customer: req.user._id,
            amount: grandTotal,
            currency: "BDT",
            method: paymentMethod,
            status: "Pending",
        });

        // Cash on Delivery path
        if (paymentMethod === "COD") {
            for (const order of createdOrders) {
                for (const item of order.items) {
                    await Product.updateOne(
                        { _id: item.product, stock: { $gte: item.quantity } },
                        { $inc: { stock: -item.quantity } }
                    );
                }
            }
            await Cart.updateOne({ user: req.user._id }, { $set: { items: [] } });
            return res.status(201).json({
                mode: "COD",
                transactionId: tranId,
                orders: createdOrders,
            });
        }

        // SSLCommerz path
        const serverUrl = process.env.SERVER_URL;
        const form = new URLSearchParams({
            store_id: process.env.SSLCOMMERZ_STORE_ID,
            store_passwd: process.env.SSLCOMMERZ_STORE_PASSWD,
            total_amount: String(grandTotal),
            currency: "BDT",
            tran_id: tranId,
            success_url: `${serverUrl}/api/payment/success`,
            fail_url: `${serverUrl}/api/payment/fail`,
            cancel_url: `${serverUrl}/api/payment/cancel`,
            ipn_url: `${serverUrl}/api/payment/ipn`,
            shipping_method: "Courier",
            product_name: "GreenBasket Groceries",
            product_category: "Grocery",
            product_profile: "general",
            cus_name: customerName,
            cus_email: req.user.email,
            cus_add1: deliveryAddress,
            cus_city: "Dhaka",
            cus_country: "Bangladesh",
            cus_phone: contactNumber,
            ship_name: customerName,
            ship_add1: deliveryAddress,
            ship_city: "Dhaka",
            ship_country: "Bangladesh",
            ship_postcode: "1207",
        });

        const sslRes = await fetch(process.env.SSLCOMMERZ_INIT_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form.toString(),
        });
        const sslData = await sslRes.json();

        if (!sslData?.GatewayPageURL) {
            return res.status(502).json({
                message: sslData?.failedreason || "Unable to initiate SSLCommerz session",
            });
        }

        res.json({
            mode: "SSLCommerz",
            transactionId: tranId,
            gatewayUrl: sslData.GatewayPageURL,
        });
    } catch (err) {
        next(err);
    }
}

export async function handleSSLSuccess(req, res) {
    const clientUrl = process.env.CLIENT_URL;
    const { tran_id: tranId, val_id: valId } = req.body;

    try {
        if (!tranId || !valId) {
            return res.redirect(`${clientUrl}/payment/fail?reason=missing_params`);
        }

        const tx = await Transaction.findOne({ transactionId: tranId });
        if (!tx) return res.redirect(`${clientUrl}/payment/fail?reason=tx_not_found`);
        if (tx.status === "Paid") {
            return res.redirect(`${clientUrl}/payment/success?tran_id=${tranId}`);
        }

        // Validate with SSLCommerz server-side before trusting POST payload
        const verifyParams = new URLSearchParams({
            val_id: valId,
            store_id: process.env.SSLCOMMERZ_STORE_ID,
            store_passwd: process.env.SSLCOMMERZ_STORE_PASSWD,
            format: "json",
        });
        const verifyRes = await fetch(
            `${process.env.SSLCOMMERZ_VALIDATION_URL}?${verifyParams.toString()}`
        );
        const verifyData = await verifyRes.json();

        const validStatus = ["VALID", "VALIDATED"].includes(verifyData?.status);
        const amountMatches = Math.abs(Number(verifyData?.amount) - tx.amount) < 1;

        if (!validStatus || !amountMatches) {
            tx.status = "Failed";
            tx.gatewayResponse = verifyData;
            await tx.save();
            await Order.updateMany(
                { paymentGroupId: tranId },
                { $set: { paymentStatus: "Failed" } }
            );
            return res.redirect(`${clientUrl}/payment/fail?tran_id=${tranId}`);
        }

        tx.status = "Paid";
        tx.valId = valId;
        tx.paidAt = new Date();
        tx.gatewayResponse = verifyData;
        await tx.save();

        const orders = await Order.find({ paymentGroupId: tranId });
        for (const order of orders) {
            order.paymentStatus = "Paid";
            await order.save();
            for (const item of order.items) {
                await Product.updateOne(
                    { _id: item.product, stock: { $gte: item.quantity } },
                    { $inc: { stock: -item.quantity } }
                );
            }
        }

        await Cart.updateOne({ user: tx.customer }, { $set: { items: [] } });
        return res.redirect(`${clientUrl}/payment/success?tran_id=${tranId}`);
    } catch {
        return res.redirect(`${clientUrl}/payment/fail?tran_id=${tranId || ""}`);
    }
}

export async function handleSSLFailOrCancel(status) {
    return async (req, res) => {
        const tranId = req.body?.tran_id;
        if (tranId) {
            await Transaction.updateOne(
                { transactionId: tranId, status: { $ne: "Paid" } },
                { $set: { status, gatewayResponse: req.body } }
            );
            await Order.updateMany(
                { paymentGroupId: tranId, paymentStatus: { $ne: "Paid" } },
                { $set: { paymentStatus: status, orderStatus: "Cancelled" } }
            );
        }
        const route = status === "Cancelled" ? "cancel" : "fail";
        return res.redirect(`${process.env.CLIENT_URL}/payment/${route}?tran_id=${tranId || ""}`);
    };
}
