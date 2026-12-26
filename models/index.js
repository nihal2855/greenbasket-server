import mongoose from "mongoose";

const { Schema, model, models } = mongoose;

const userSchema = new Schema(
    {
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        password: { type: String, select: false },
        photoURL: { type: String, default: "" },
        role: { type: String, enum: ["customer", "manager", "admin"], default: "customer" },
        isActive: { type: Boolean, default: true },
        authProvider: { type: String, enum: ["local", "google"], default: "local" },
        assignedStore: { type: Schema.Types.ObjectId, ref: "Store", default: null },
        phone: { type: String, default: "" },
        address: { type: String, default: "" },
        resetPasswordToken: { type: String, select: false },
        resetPasswordExpires: { type: Date, select: false },
    },
    { timestamps: true }
);

const storeSchema = new Schema(
    {
        name: { type: String, required: true, trim: true },
        slug: { type: String, required: true, unique: true, lowercase: true },
        description: { type: String, default: "" },
        address: { type: String, default: "" },
        logo: { type: String, default: "" },
        manager: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
);

const productSchema = new Schema(
    {
        name: { type: String, required: true, trim: true },
        description: { type: String, required: true, trim: true },
        category: { type: String, required: true, trim: true, index: true },
        unit: { type: String, required: true, trim: true }, // e.g., "1 kg", "500 g", "1 L"
        price: { type: Number, required: true, min: 0 },
        discountedPrice: { type: Number, default: 0, min: 0 },
        stock: { type: Number, required: true, min: 0, default: 0 },
        image: { type: String, required: true },
        store: { type: Schema.Types.ObjectId, ref: "Store", required: true, index: true },
        manager: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        isFeatured: { type: Boolean, default: false },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
);

productSchema.index({ name: "text", category: "text", description: "text" });
productSchema.index({ category: 1, isActive: 1, price: 1 });

const cartSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        items: [
            {
                product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
                store: { type: Schema.Types.ObjectId, ref: "Store", required: true },
                quantity: { type: Number, required: true, min: 1, default: 1 },
            },
        ],
    },
    { timestamps: true }
);

const orderSchema = new Schema(
    {
        orderNumber: { type: String, required: true, unique: true },
        paymentGroupId: { type: String, required: true, index: true },
        customer: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        store: { type: Schema.Types.ObjectId, ref: "Store", required: true, index: true },
        manager: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        items: [
            {
                product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
                name: String,
                image: String,
                unit: String,
                price: Number,
                discountedPrice: Number,
                quantity: Number,
            },
        ],
        deliveryInfo: {
            customerName: { type: String, required: true },
            contactNumber: { type: String, required: true },
            deliveryAddress: { type: String, required: true },
        },
        subtotal: { type: Number, required: true },
        discount: { type: Number, required: true, default: 0 },
        deliveryCharge: { type: Number, required: true, default: 0 },
        totalAmount: { type: Number, required: true },
        paymentMethod: { type: String, enum: ["SSLCommerz", "COD"], required: true },
        paymentStatus: {
            type: String,
            enum: ["Unpaid", "Paid", "Failed", "Cancelled"],
            default: "Unpaid",
        },
        orderStatus: {
            type: String,
            enum: [
                "Pending",
                "Confirmed",
                "Processing",
                "Ready for Delivery",
                "Out for Delivery",
                "Delivered",
                "Cancelled",
            ],
            default: "Pending",
        },
        transactionId: { type: String, required: true },
    },
    { timestamps: true }
);

const transactionSchema = new Schema(
    {
        transactionId: { type: String, required: true, unique: true },
        valId: { type: String, default: "" },
        paymentGroupId: { type: String, required: true },
        orderNumbers: [{ type: String }],
        orders: [{ type: Schema.Types.ObjectId, ref: "Order" }],
        customer: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        amount: { type: Number, required: true },
        currency: { type: String, default: "BDT" },
        method: { type: String, enum: ["SSLCommerz", "COD"], required: true },
        status: {
            type: String,
            enum: ["Pending", "Paid", "Failed", "Cancelled"],
            default: "Pending",
        },
        paidAt: { type: Date, default: null },
        gatewayResponse: { type: Schema.Types.Mixed, default: {} },
    },
    { timestamps: true }
);

export const User = models.User || model("User", userSchema);
export const Store = models.Store || model("Store", storeSchema);
export const Product = models.Product || model("Product", productSchema);
export const Cart = models.Cart || model("Cart", cartSchema);
export const Order = models.Order || model("Order", orderSchema);
export const Transaction = models.Transaction || model("Transaction", transactionSchema);
