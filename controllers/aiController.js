import { Product } from "../models/index.js";

export async function chatWithGroceryAI(req, res) {
    try {
        const { message, history = [] } = req.body;
        if (!message || typeof message !== "string" || !message.trim()) {
            return res.status(400).json({ message: "Please enter a grocery question." });
        }
        if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) {
            return res.status(503).json({
                message: "AI Assistant is not configured on the server yet.",
            });
        }

        const userMsg = message.trim().slice(0, 800);

        // Fetch live catalogue so Gemini recommends real products and in-stock alternatives
        const catalogue = await Product.find({ isActive: true })
            .populate("store", "name")
            .select("name category unit price discountedPrice stock store")
            .limit(80)
            .lean();

        const catalogueLines = catalogue
            .map((p) => {
                const effPrice =
                    p.discountedPrice > 0 && p.discountedPrice < p.price
                        ? `${p.discountedPrice} BDT (regular ${p.price} BDT)`
                        : `${p.price} BDT`;
                const availability = p.stock > 0 ? `In stock (${p.stock})` : "OUT OF STOCK";
                return `- ${p.name} | ${p.category} | ${p.unit} | ${effPrice} | ${availability} | Store: ${p.store?.name || "GreenBasket"}`;
            })
            .join("\n");

        const systemPrompt = `You are GreenBasket's helpful AI Grocery Shopping Assistant.
Rules:
1. Answer grocery, meal-planning, weekly shopping list, cooking quantity, and unit conversion questions clearly and concisely.
2. When recommending products, strictly reference items from the LIVE PRODUCT CATALOGUE below—include name, unit, price, and store.
3. If the customer asks for an item marked OUT OF STOCK or not in the catalogue, politely say so and recommend the closest IN STOCK alternative from the catalogue.
4. Never invent prices, discounts, or products outside the catalogue.
5. Stay focused on groceries and shopping.

LIVE PRODUCT CATALOGUE:
${catalogueLines || "No products currently loaded."}`;

        const recentHistory = Array.isArray(history)
            ? history
                .slice(-6)
                .filter((h) => ["user", "model"].includes(h?.role) && typeof h?.text === "string")
                .map((h) => ({
                    role: h.role,
                    parts: [{ text: h.text.slice(0, 800) }],
                }))
            : [];

        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent`;

        const response = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": process.env.GEMINI_API_KEY,
            },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [...recentHistory, { role: "user", parts: [{ text: userMsg }] }],
                generationConfig: {
                    temperature: 0.5,
                    maxOutputTokens: 700,
                },
            }),
        });

        if (response.status === 429) {
            return res.status(429).json({
                message: "AI assistant reached its temporary usage limit. Please retry shortly.",
            });
        }
        if (!response.ok) {
            return res.status(502).json({
                message: "Unable to get a response from the AI assistant right now.",
            });
        }

        const data = await response.json();
        const reply =
            data?.candidates?.[0]?.content?.parts?.[0]?.text ||
            "Sorry, I couldn't generate a suggestion. Try asking again.";

        return res.json({ reply });
    } catch {
        return res.status(500).json({
            message: "An unexpected error occurred while contacting the AI assistant.",
        });
    }
}
