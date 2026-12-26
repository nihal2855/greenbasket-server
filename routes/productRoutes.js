import express from "express";
import mongoose from "mongoose";
import { Product } from "../models/index.js";
import { getProducts } from "../controllers/productController.js";
import { requireRole, verifyJWT } from "../middleware/auth.js";

const router = express.Router();

router.get("/", getProducts);

router.get("/categories", async (req, res, next) => {
    try {
        const categories = await Product.distinct("category", { isActive: true });
        res.json({ categories: categories.sort((a, b) => a.localeCompare(b)) });
    } catch (err) {
        next(err);
    }
});

router.get("/featured", async (req, res, next) => {
    try {
        const limit = Math.min(12, Math.max(1, parseInt(req.query.limit, 10) || 8));
        let items = await Product.find({ isActive: true, isFeatured: true })
            .populate("store", "name address")
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();

        if (!items.length) {
            items = await Product.find({ isActive: true })
                .populate("store", "name address")
                .sort({ createdAt: -1 })
                .limit(limit)
                .lean();
        }

        res.json({ items });
    } catch (err) {
        next(err);
    }
});

router.get("/offers", async (req, res, next) => {
    try {
        const limit = Math.min(12, Math.max(1, parseInt(req.query.limit, 10) || 8));
        const items = await Product.aggregate([
            {
                $match: {
                    isActive: true,
                    discountedPrice: { $gt: 0 },
                    $expr: { $lt: ["$discountedPrice", "$price"] },
                },
            },
            {
                $addFields: {
                    discountPercent: {
                        $round: [
                            {
                                $multiply: [
                                    { $divide: [{ $subtract: ["$price", "$discountedPrice"] }, "$price"] },
                                    100,
                                ],
                            },
                            0,
                        ],
                    },
                },
            },
            {
                $lookup: {
                    from: "stores",
                    localField: "store",
                    foreignField: "_id",
                    as: "storeInfo",
                },
            },
            { $unwind: { path: "$storeInfo", preserveNullAndEmptyArrays: true } },
            {
                $project: {
                    name: 1,
                    description: 1,
                    category: 1,
                    unit: 1,
                    price: 1,
                    discountedPrice: 1,
                    discountPercent: 1,
                    stock: 1,
                    image: 1,
                    store: {
                        _id: "$storeInfo._id",
                        name: "$storeInfo.name",
                        address: "$storeInfo.address",
                    },
                },
            },
            { $sort: { discountPercent: -1 } },
            { $limit: limit },
        ]);

        res.json({ items });
    } catch (err) {
        next(err);
    }
});

router.get("/manager/mine", verifyJWT, requireRole("manager"), async (req, res, next) => {
    try {
        if (!req.user.assignedStore) {
            return res.json({ items: [] });
        }
        const items = await Product.find({
            store: req.user.assignedStore,
            isActive: true,
        })
            .populate("store", "name address")
            .sort({ createdAt: -1 })
            .lean();

        res.json({ items });
    } catch (err) {
        next(err);
    }
});

router.get("/:id", async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid product ID" });
        }
        const product = await Product.findOne({
            _id: req.params.id,
            isActive: true,
        })
            .populate("store", "name address logo description")
            .lean();

        if (!product) {
            return res.status(404).json({ message: "Product not found" });
        }
        res.json({ product });
    } catch (err) {
        next(err);
    }
});

router.post("/", verifyJWT, requireRole("manager"), async (req, res, next) => {
    try {
        if (!req.user.assignedStore) {
            return res.status(400).json({ message: "No store assigned to your account" });
        }

        const {
            name,
            description,
            category,
            unit,
            price,
            discountedPrice = 0,
            stock,
            image,
            isFeatured = false,
        } = req.body;

        if (!name?.trim() || !description?.trim() || !category?.trim() || !unit?.trim() || !image?.trim()) {
            return res.status(400).json({ message: "All required product fields must be provided" });
        }

        const numericPrice = Number(price);
        const numericDiscount = Number(discountedPrice) || 0;
        const numericStock = Number(stock);

        if (Number.isNaN(numericPrice) || numericPrice <= 0) {
            return res.status(400).json({ message: "Price must be greater than zero" });
        }
        if (numericDiscount < 0 || (numericDiscount > 0 && numericDiscount >= numericPrice)) {
            return res.status(400).json({ message: "Discounted price must be lower than regular price" });
        }
        if (Number.isNaN(numericStock) || numericStock < 0) {
            return res.status(400).json({ message: "Stock quantity cannot be negative" });
        }

        const product = await Product.create({
            name: name.trim(),
            description: description.trim(),
            category: category.trim(),
            unit: unit.trim(),
            price: numericPrice,
            discountedPrice: numericDiscount,
            stock: numericStock,
            image: image.trim(),
            store: req.user.assignedStore,
            manager: req.user._id,
            isFeatured: Boolean(isFeatured),
            isActive: true,
        });

        const populated = await product.populate("store", "name address");
        res.status(201).json({ message: "Product added successfully", product: populated });
    } catch (err) {
        next(err);
    }
});

router.patch("/:id", verifyJWT, requireRole("manager"), async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid product ID" });
        }

        const product = await Product.findOne({ _id: req.params.id, isActive: true });
        if (!product) {
            return res.status(404).json({ message: "Product not found" });
        }
        if (!req.user.assignedStore || product.store.toString() !== req.user.assignedStore.toString()) {
            return res.status(403).json({ message: "You can only manage products from your assigned store" });
        }

        const allowedFields = [
            "name",
            "description",
            "category",
            "unit",
            "price",
            "discountedPrice",
            "stock",
            "image",
            "isFeatured",
        ];

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                product[field] =
                    typeof req.body[field] === "string" ? req.body[field].trim() : req.body[field];
            }
        }

        product.price = Number(product.price);
        product.discountedPrice = Number(product.discountedPrice) || 0;
        product.stock = Number(product.stock);

        if (product.price <= 0) {
            return res.status(400).json({ message: "Price must be greater than zero" });
        }
        if (product.discountedPrice < 0 || (product.discountedPrice > 0 && product.discountedPrice >= product.price)) {
            return res.status(400).json({ message: "Discounted price must be lower than regular price" });
        }
        if (product.stock < 0) {
            return res.status(400).json({ message: "Stock quantity cannot be negative" });
        }

        await product.save();
        const populated = await product.populate("store", "name address");
        res.json({ message: "Product updated successfully", product: populated });
    } catch (err) {
        next(err);
    }
});

router.delete("/:id", verifyJWT, requireRole("manager"), async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid product ID" });
        }

        const product = await Product.findOne({ _id: req.params.id, isActive: true });
        if (!product) {
            return res.status(404).json({ message: "Product not found" });
        }
        if (!req.user.assignedStore || product.store.toString() !== req.user.assignedStore.toString()) {
            return res.status(403).json({ message: "You can only delete products from your assigned store" });
        }

        product.isActive = false;
        await product.save();
        res.json({ message: "Product deleted successfully" });
    } catch (err) {
        next(err);
    }
});

export default router;
