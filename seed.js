import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "./config/db.js";
import { Product, Store, User } from "./models/index.js";

dotenv.config();

async function upsertUser({ name, email, password, role, photoURL = "", phone = "", address = "" }) {
    const existing = await User.findOne({ email });
    if (existing) return existing;
    const hashedPassword = await bcrypt.hash(password, 12);
    return User.create({
        name,
        email,
        password: hashedPassword,
        role,
        photoURL,
        phone,
        address,
        authProvider: "local",
        isActive: true,
    });
}

async function upsertStore({ name, slug, description, address, manager }) {
    let store = await Store.findOne({ slug });
    if (!store) {
        store = await Store.create({
            name,
            slug,
            description,
            address,
            logo: `https://placehold.co/200x200/15803d/ffffff.png?text=${encodeURIComponent(name.split(" ")[0])}`,
            manager: manager._id,
            isActive: true,
        });
    }
    if (!manager.assignedStore) {
        manager.assignedStore = store._id;
        await manager.save();
    }
    return store;
}

async function runSeed() {
    await connectDB();

    await upsertUser({
        name: "GreenBasket Admin",
        email: process.env.SEED_ADMIN_EMAIL || "admin@greenbasket.com",
        password: process.env.SEED_ADMIN_PASSWORD || "Admin@123",
        role: "admin",
        phone: "+8801700000001",
        address: "Gulshan 2, Dhaka",
    });

    const managerOne = await upsertUser({
        name: "Rafiq Hasan",
        email: process.env.SEED_MANAGER_EMAIL || "manager@greenbasket.com",
        password: process.env.SEED_MANAGER_PASSWORD || "Manager@123",
        role: "manager",
        phone: "+8801700000002",
        address: "Dhanmondi 27, Dhaka",
    });

    const managerTwo = await upsertUser({
        name: "Nusrat Jahan",
        email: "freshhub@greenbasket.com",
        password: process.env.SEED_MANAGER_PASSWORD || "Manager@123",
        role: "manager",
        phone: "+8801700000003",
        address: "Uttara Sector 7, Dhaka",
    });

    await upsertUser({
        name: "Tanvir Ahmed",
        email: "customer@greenbasket.com",
        password: process.env.SEED_CUSTOMER_PASSWORD || "Customer@123",
        role: "customer",
        phone: "+8801700000004",
        address: "Mirpur 10, Dhaka",
    });

    const greenLeaf = await upsertStore({
        name: "GreenLeaf Mart",
        slug: "greenleaf-mart",
        description: "Farm-fresh vegetables, fruits, dairy, and household essentials.",
        address: "House 14, Road 27, Dhanmondi, Dhaka",
        manager: managerOne,
    });

    const freshHub = await upsertStore({
        name: "FreshHub Organics",
        slug: "freshhub-organics",
        description: "Certified organic pantry staples, cold-pressed oils, and natural snacks.",
        address: "Plot 8, Sector 7, Uttara, Dhaka",
        manager: managerTwo,
    });

    const sampleProducts = [
        {
            name: "Fresh Red Tomatoes",
            description: "Vine-ripened local red tomatoes picked daily for curries, salads, and sauces.",
            category: "Fresh Produce",
            unit: "1 kg",
            price: 90,
            discountedPrice: 72,
            stock: 60,
            image: "https://placehold.co/600x600/e8f5e9/15803d.png?text=Red+Tomatoes",
            store: greenLeaf._id,
            manager: managerOne._id,
            isFeatured: true,
        },
        {
            name: "Deshi Red Potatoes",
            description: "Clean, firm local potatoes ideal for bhaji, roast, and everyday cooking.",
            category: "Fresh Produce",
            unit: "1 kg",
            price: 65,
            discountedPrice: 0,
            stock: 120,
            image: "https://placehold.co/600x600/e8f5e9/15803d.png?text=Red+Potatoes",
            store: greenLeaf._id,
            manager: managerOne._id,
            isFeatured: true,
        },
        {
            name: "Organic Baby Spinach",
            description: "Tender pesticide-free spinach leaves washed and packed fresh.",
            category: "Fresh Produce",
            unit: "250 g",
            price: 55,
            discountedPrice: 45,
            stock: 8,
            image: "https://placehold.co/600x600/e8f5e9/15803d.png?text=Baby+Spinach",
            store: freshHub._id,
            manager: managerTwo._id,
            isFeatured: false,
        },
        {
            name: "Ripe Sagar Bananas",
            description: "Naturally sweet energy-packed bananas sourced from local orchards.",
            category: "Fresh Produce",
            unit: "1 dozen",
            price: 110,
            discountedPrice: 0,
            stock: 0,
            image: "https://placehold.co/600x600/fef9c3/15803d.png?text=Sagar+Bananas",
            store: greenLeaf._id,
            manager: managerOne._id,
            isFeatured: false,
        },
        {
            name: "Pasteurized Full Cream Milk",
            description: "Chilled farm-fresh full cream milk rich in calcium and protein.",
            category: "Dairy & Eggs",
            unit: "1 L",
            price: 110,
            discountedPrice: 98,
            stock: 40,
            image: "https://placehold.co/600x600/f0fdf4/166534.png?text=Fresh+Milk",
            store: greenLeaf._id,
            manager: managerOne._id,
            isFeatured: true,
        },
        {
            name: "Free-Range Brown Eggs",
            description: "Farm-collected brown eggs graded for size and freshness.",
            category: "Dairy & Eggs",
            unit: "12 pcs",
            price: 165,
            discountedPrice: 0,
            stock: 50,
            image: "https://placehold.co/600x600/f0fdf4/166534.png?text=Brown+Eggs",
            store: greenLeaf._id,
            manager: managerOne._id,
            isFeatured: true,
        },
        {
            name: "Premium Miniket Rice",
            description: "Fine long-grain aromatic rice milled clean for everyday steamed rice.",
            category: "Pantry Staples",
            unit: "5 kg",
            price: 420,
            discountedPrice: 385,
            stock: 35,
            image: "https://placehold.co/600x600/ecfdf5/15803d.png?text=Miniket+Rice",
            store: freshHub._id,
            manager: managerTwo._id,
            isFeatured: true,
        },
        {
            name: "Red Masoor Dal",
            description: "Split red lentils high in plant protein, quick cooking for daily dal.",
            category: "Pantry Staples",
            unit: "1 kg",
            price: 145,
            discountedPrice: 129,
            stock: 7,
            image: "https://placehold.co/600x600/ecfdf5/15803d.png?text=Masoor+Dal",
            store: freshHub._id,
            manager: managerTwo._id,
            isFeatured: false,
        },
        {
            name: "Cold-Pressed Mustard Oil",
            description: "Pure wood-pressed mustard oil with authentic pungent aroma.",
            category: "Pantry Staples",
            unit: "1 L",
            price: 310,
            discountedPrice: 0,
            stock: 28,
            image: "https://placehold.co/600x600/ecfdf5/15803d.png?text=Mustard+Oil",
            store: freshHub._id,
            manager: managerTwo._id,
            isFeatured: true,
        },
        {
            name: "Whole Wheat Sandwich Bread",
            description: "Soft baked whole wheat loaf with zero artificial preservatives.",
            category: "Bakery",
            unit: "400 g",
            price: 85,
            discountedPrice: 0,
            stock: 25,
            image: "https://placehold.co/600x600/f7fee7/166534.png?text=Wheat+Bread",
            store: greenLeaf._id,
            manager: managerOne._id,
            isFeatured: false,
        },
        {
            name: "Sylhet Classic Black Tea",
            description: "Single-estate loose leaf black tea for a rich morning brew.",
            category: "Beverages",
            unit: "400 g",
            price: 260,
            discountedPrice: 225,
            stock: 42,
            image: "https://placehold.co/600x600/dcfce7/166534.png?text=Black+Tea",
            store: freshHub._id,
            manager: managerTwo._id,
            isFeatured: true,
        },
        {
            name: "Sparkling Natural Mineral Water",
            description: "Crisp lightly carbonated mineral water in chilled bottles.",
            category: "Beverages",
            unit: "6 x 500 ml",
            price: 180,
            discountedPrice: 0,
            stock: 0,
            image: "https://placehold.co/600x600/dcfce7/166534.png?text=Mineral+Water",
            store: freshHub._id,
            manager: managerTwo._id,
            isFeatured: false,
        },
        {
            name: "Skinless Broiler Chicken Breast",
            description: "Chilled hygienic boneless chicken breast trimmed and ready to cook.",
            category: "Meat & Fish",
            unit: "1 kg",
            price: 380,
            discountedPrice: 345,
            stock: 18,
            image: "https://placehold.co/600x600/f0fdf4/14532d.png?text=Chicken+Breast",
            store: greenLeaf._id,
            manager: managerOne._id,
            isFeatured: true,
        },
        {
            name: "Roasted Unsalted Almonds",
            description: "Crunchy lightly roasted almonds packed in a resealable pouch.",
            category: "Snacks",
            unit: "250 g",
            price: 360,
            discountedPrice: 320,
            stock: 5,
            image: "https://placehold.co/600x600/ecfdf5/14532d.png?text=Roasted+Almonds",
            store: freshHub._id,
            manager: managerTwo._id,
            isFeatured: false,
        },
    ];

    for (const item of sampleProducts) {
        await Product.updateOne(
            { name: item.name, store: item.store },
            { $setOnInsert: item },
            { upsert: true }
        );
    }

    console.log("Seed completed successfully.");
    await mongoose.disconnect();
}

runSeed().catch(async (err) => {
    console.error("Seed failed:", err);
    await mongoose.disconnect();
    process.exit(1);
});
