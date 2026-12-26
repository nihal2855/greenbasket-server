import express from "express";
import mongoose from "mongoose";
import { Cart, Product } from "../models/index.js";
import { verifyJWT } from "../middleware/auth.js";

const router = express.Router();
const DELIVERY_FEE_PER_STORE = 60;

async function buildCartResponse(userId) {
    const cart = await Cart.findOne({ user: userId }).populate({
        path: "items.product",
        match: { isActive: true },
        populate: { path: "store", select: "name address" },
    });

    if (!cart) {
        return {
            items: [],
            summary: {
                totalQuantity: 0,
                subtotal: 0,
                discount: 0,
                deliveryCharge: 0,
                totalAmount: 0,
            },
        };
    }

    const validItems = cart.items.filter((item) => item.product);
    if (validItems.length !== cart.items.length) {
        cart.items = validItems.map((item) => ({
            product: item.product._id,
            store: item.product.store._id,
            quantity: item.quantity,
        }));
        await cart.save();
    }

    const storeIds = new Set();
    let totalQuantity = 0;
    let subtotal = 0;
    let discount = 0;

    const formattedItems = validItems.map((item) => {
        const p = item.product;
        const hasDiscount = p.discountedPrice > 0 && p.discountedPrice < p.price;
        const effectivePrice = hasDiscount ? p.discountedPrice : p.price;
        storeIds.add(String(p.store?._id || item.store));
        totalQuantity += item.quantity;
        subtotal += p.price * item.quantity;
        discount += (p.price - effectivePrice) * item.quantity;

        return {
            productId: p._id,
            name: p.name,
            image: p.image,
            category: p.category,
            unit: p.unit,
            price: p.price,
            discountedPrice: hasDiscount ? p.discountedPrice : 0,
            effectivePrice,
            stock: p.stock,
            quantity: item.quantity,
            lineTotal: effectivePrice * item.quantity,
            store: p.store,
        };
    });

    const deliveryCharge = storeIds.size * DELIVERY_FEE_PER_STORE;
    const totalAmount = subtotal - discount + deliveryCharge;

    return {
        items: formattedItems,
        summary: {
            totalQuantity,
            subtotal,
            discount,
            deliveryCharge,
            totalAmount,
        },
    };
}

router.use(verifyJWT);

router.get("/", async (req, res, next) => {
    try {
        const data = await buildCartResponse(req.user._id);
        res.json(data);
    } catch (err) {
        next(err);
    }
});

router.post("/items", async (req, res, next) => {
    try {
        const { productId, quantity = 1 } = req.body;
        const qty = Math.max(1, parseInt(quantity, 10) || 1);

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({ message: "Invalid product ID" });
        }

        const product = await Product.findOne({ _id: productId, isActive: true });
        if (!product) {
            return res.status(404).json({ message: "Product not found" });
        }
        if (product.stock < 1) {
            return res.status(400).json({ message: "This product is currently out of stock" });
        }

        let cart = await Cart.findOne({ user: req.user._id });
        if (!cart) {
            cart = await Cart.create({ user: req.user._id, items: [] });
        }

        const existing = cart.items.find((i) => i.product.toString() === productId);
        const nextQty = existing ? existing.quantity + qty : qty;

        if (nextQty > product.stock) {
            return res.status(400).json({ message: `Only ${product.stock} left in stock` });
        }

        if (existing) {
            existing.quantity = nextQty;
        } else {
            cart.items.push({
                product: product._id,
                store: product.store,
                quantity: qty,
            });
        }

        await cart.save();
        const data = await buildCartResponse(req.user._id);
        res.status(200).json({ message: "Added to cart", ...data });
    } catch (err) {
        next(err);
    }
});

router.patch("/items/:productId", async (req, res, next) => {
    try {
        const { productId } = req.params;
        const qty = parseInt(req.body.quantity, 10);

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({ message: "Invalid product ID" });
        }
        if (Number.isNaN(qty) || qty < 1) {
            return res.status(400).json({ message: "Quantity must be at least 1" });
        }

        const product = await Product.findOne({ _id: productId, isActive: true });
        if (!product) {
            return res.status(404).json({ message: "Product not found" });
        }
        if (qty > product.stock) {
            return res.status(400).json({ message: `Only ${product.stock} left in stock` });
        }

        const cart = await Cart.findOne({ user: req.user._id });
        if (!cart) {
            return res.status(404).json({ message: "Cart not found" });
        }

        const item = cart.items.find((i) => i.product.toString() === productId);
        if (!item) {
            return res.status(404).json({ message: "Item not found in cart" });
        }

        item.quantity = qty;
        await cart.save();
        const data = await buildCartResponse(req.user._id);
        res.json(data);
    } catch (err) {
        next(err);
    }
});

router.delete("/items/:productId", async (req, res, next) => {
    try {
        const { productId } = req.params;
        await Cart.updateOne(
            { user: req.user._id },
            { $pull: { items: { product: productId } } }
        );
        const data = await buildCartResponse(req.user._id);
        res.json({ message: "Item removed from cart", ...data });
    } catch (err) {
        next(err);
    }
});

router.delete("/", async (req, res, next) => {
    try {
        await Cart.updateOne({ user: req.user._id }, { $set: { items: [] } });
        const data = await buildCartResponse(req.user._id);
        res.json({ message: "Cart cleared", ...data });
    } catch (err) {
        next(err);
    }
});

export default router;
