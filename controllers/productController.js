import mongoose from "mongoose";
import { Product } from "../models/index.js";

const escapeRegex = (str = "") => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function getProducts(req, res, next) {
    try {
        const {
            search = "",
            category = "",
            store = "",
            minPrice,
            maxPrice,
            inStock,
            discountOnly,
            featured,
            sort = "newest",
            page = 1,
            limit = 12,
        } = req.query;

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.min(48, Math.max(1, parseInt(limit, 10) || 12));

        const matchStage = { isActive: true };

        if (search.trim()) {
            const rx = new RegExp(escapeRegex(search.trim()), "i");
            matchStage.$or = [{ name: rx }, { category: rx }, { description: rx }];
        }
        if (category && category !== "All") {
            matchStage.category = new RegExp(`^${escapeRegex(category.trim())}$`, "i");
        }
        if (store && mongoose.Types.ObjectId.isValid(store)) {
            matchStage.store = new mongoose.Types.ObjectId(store);
        }
        if (inStock === "true") {
            matchStage.stock = { $gt: 0 };
        }
        if (featured === "true") {
            matchStage.isFeatured = true;
        }

        const sortMap = {
            price_asc: { effectivePrice: 1, createdAt: -1 },
            price_desc: { effectivePrice: -1, createdAt: -1 },
            discount: { discountPercent: -1, createdAt: -1 },
            newest: { createdAt: -1 },
        };

        const postPriceMatch = {};
        if (minPrice !== undefined && minPrice !== "") {
            postPriceMatch.effectivePrice = {
                ...postPriceMatch.effectivePrice,
                $gte: Number(minPrice),
            };
        }
        if (maxPrice !== undefined && maxPrice !== "") {
            postPriceMatch.effectivePrice = {
                ...postPriceMatch.effectivePrice,
                $lte: Number(maxPrice),
            };
        }
        if (discountOnly === "true") {
            postPriceMatch.hasDiscount = true;
        }

        const pipeline = [
            { $match: matchStage },
            {
                $addFields: {
                    hasDiscount: {
                        $and: [
                            { $gt: ["$discountedPrice", 0] },
                            { $lt: ["$discountedPrice", "$price"] },
                        ],
                    },
                    effectivePrice: {
                        $cond: [
                            {
                                $and: [
                                    { $gt: ["$discountedPrice", 0] },
                                    { $lt: ["$discountedPrice", "$price"] },
                                ],
                            },
                            "$discountedPrice",
                            "$price",
                        ],
                    },
                },
            },
            {
                $addFields: {
                    discountPercent: {
                        $cond: [
                            { $and: ["$hasDiscount", { $gt: ["$price", 0] }] },
                            {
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
                            0,
                        ],
                    },
                },
            },
            ...(Object.keys(postPriceMatch).length ? [{ $match: postPriceMatch }] : []),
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
                    effectivePrice: 1,
                    hasDiscount: 1,
                    discountPercent: 1,
                    stock: 1,
                    image: 1,
                    isFeatured: 1,
                    createdAt: 1,
                    store: {
                        _id: "$storeInfo._id",
                        name: "$storeInfo.name",
                        address: "$storeInfo.address",
                    },
                },
            },
            { $sort: sortMap[sort] || sortMap.newest },
            {
                $facet: {
                    items: [{ $skip: (pageNum - 1) * limitNum }, { $limit: limitNum }],
                    meta: [{ $count: "total" }],
                },
            },
        ];

        const [result] = await Product.aggregate(pipeline);
        const total = result?.meta?.[0]?.total || 0;

        res.json({
            items: result?.items || [],
            pagination: {
                total,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(total / limitNum) || 1,
            },
        });
    } catch (err) {
        next(err);
    }
}
