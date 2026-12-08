"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.coinPackages = void 0;
exports.getCoinPackages = getCoinPackages;
exports.createCoinCheckout = createCoinCheckout;
exports.confirmCoinCheckout = confirmCoinCheckout;
exports.coinPaymentWebhook = coinPaymentWebhook;
exports.claimDailyCoins = claimDailyCoins;
const stripe_1 = __importDefault(require("stripe"));
const prisma_1 = __importDefault(require("@/utils/prisma"));
const events_1 = require("@/realtime/events");
const origins_1 = require("@/config/origins");
exports.coinPackages = {
    basic: { name: "Basic", priceBaht: 39, coins: 100, bonus: 0 },
    popular: { name: "Popular", priceBaht: 99, coins: 300, bonus: 50 },
    premium: { name: "Premium", priceBaht: 189, coins: 600, bonus: 150 },
    ultimate: { name: "Ultimate", priceBaht: 349, coins: 1200, bonus: 400 },
};
function stripeClient() {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    return key ? new stripe_1.default(key) : null;
}
function clientOrigin(req) {
    const requestOrigin = req.get("origin");
    if (requestOrigin && (0, origins_1.isAllowedOrigin)(requestOrigin))
        return requestOrigin;
    const configured = process.env.CLIENT_URL?.split(",")[0]?.trim();
    if (!configured)
        return null;
    try {
        return new URL(configured).origin;
    }
    catch {
        return null;
    }
}
async function creditPaidSession(req, session) {
    if (session.payment_status !== "paid")
        return null;
    const userId = session.metadata?.userId;
    const packageIdValue = session.metadata?.packageId || "";
    if (!userId || !Object.prototype.hasOwnProperty.call(exports.coinPackages, packageIdValue)) {
        throw new Error("Payment metadata is invalid");
    }
    const packageId = packageIdValue;
    const coinPackage = exports.coinPackages[packageId];
    const coins = coinPackage.coins + coinPackage.bonus;
    try {
        const profile = await prisma_1.default.$transaction(async (tx) => {
            const alreadyCredited = await tx.coinTransaction.findUnique({
                where: { externalReference: session.id },
                select: { profileId: true },
            });
            if (alreadyCredited) {
                return tx.profile.findUnique({ where: { id: alreadyCredited.profileId }, select: { id: true, userId: true, coins: true } });
            }
            const updated = await tx.profile.update({
                where: { userId },
                data: { coins: { increment: coins } },
                select: { id: true, userId: true, coins: true },
            });
            await tx.coinTransaction.create({
                data: {
                    profileId: updated.id,
                    amount: coins,
                    transactionType: "topup",
                    description: `${coinPackage.name} coin package`,
                    externalReference: session.id,
                },
            });
            return updated;
        });
        if (profile)
            (0, events_1.emitToUser)(req, userId, "wallet:updated", { balance: profile.coins, transactionType: "topup" });
        return profile;
    }
    catch (error) {
        if (error?.code === "P2002") {
            const profile = await prisma_1.default.profile.findUnique({ where: { userId }, select: { id: true, userId: true, coins: true } });
            if (profile)
                (0, events_1.emitToUser)(req, userId, "wallet:updated", { balance: profile.coins, transactionType: "topup" });
            return profile;
        }
        throw error;
    }
}
function getCoinPackages(_req, res) {
    const data = Object.entries(exports.coinPackages).map(([id, value]) => ({ id, ...value, totalCoins: value.coins + value.bonus }));
    return res.json({ data, paymentsConfigured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET) });
}
async function createCoinCheckout(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const stripe = stripeClient();
    if (!stripe)
        return res.status(503).json({ message: "Coin payments are not configured yet" });
    const requestedPackageId = typeof req.body?.packageId === "string" ? req.body.packageId : "";
    if (!Object.prototype.hasOwnProperty.call(exports.coinPackages, requestedPackageId)) {
        return res.status(400).json({ message: "Invalid coin package" });
    }
    const packageId = requestedPackageId;
    const coinPackage = exports.coinPackages[packageId];
    const origin = clientOrigin(req);
    if (!origin)
        return res.status(503).json({ message: "CLIENT_URL must be configured for payment redirects" });
    try {
        const user = await prisma_1.default.user.findUnique({ where: { id: req.auth.userId }, select: { email: true } });
        if (!user)
            return res.status(404).json({ message: "User not found" });
        const session = await stripe.checkout.sessions.create({
            mode: "payment",
            customer_email: user.email,
            line_items: [{
                    quantity: 1,
                    price_data: {
                        currency: "thb",
                        unit_amount: coinPackage.priceBaht * 100,
                        product_data: {
                            name: `Comic Nova ${coinPackage.name} Coins`,
                            description: `${coinPackage.coins + coinPackage.bonus} coins`,
                        },
                    },
                }],
            metadata: { userId: req.auth.userId, packageId },
            success_url: `${origin}/coins?payment=success&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${origin}/coins?payment=cancelled`,
        });
        return res.status(201).json({ data: { sessionId: session.id, checkoutUrl: session.url } });
    }
    catch (error) {
        console.error("Create coin checkout failed:", error);
        return res.status(502).json({ message: "Unable to start coin checkout" });
    }
}
async function confirmCoinCheckout(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const sessionId = typeof req.params.sessionId === "string" ? req.params.sessionId : "";
    if (!sessionId)
        return res.status(400).json({ message: "sessionId is required" });
    const stripe = stripeClient();
    if (!stripe)
        return res.status(503).json({ message: "Coin payments are not configured yet" });
    try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (session.metadata?.userId !== req.auth.userId)
            return res.status(404).json({ message: "Checkout session not found" });
        if (session.payment_status !== "paid") {
            return res.json({ data: { paid: false, paymentStatus: session.payment_status } });
        }
        const profile = await creditPaidSession(req, session);
        if (!profile)
            return res.status(404).json({ message: "Wallet profile not found" });
        return res.json({ data: { paid: true, balance: profile.coins } });
    }
    catch (error) {
        console.error("Confirm coin checkout failed:", error);
        return res.status(502).json({ message: "Unable to confirm coin checkout" });
    }
}
async function coinPaymentWebhook(req, res) {
    const stripe = stripeClient();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    const signature = req.get("stripe-signature");
    if (!stripe || !webhookSecret)
        return res.status(503).json({ message: "Payment webhook is not configured" });
    if (!signature || !Buffer.isBuffer(req.body))
        return res.status(400).json({ message: "Invalid webhook request" });
    let event;
    try {
        event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
    }
    catch {
        return res.status(400).json({ message: "Invalid webhook signature" });
    }
    try {
        if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
            await creditPaidSession(req, event.data.object);
        }
        return res.json({ received: true });
    }
    catch (error) {
        console.error("Handle coin payment webhook failed:", error);
        return res.status(500).json({ message: "Unable to process payment webhook" });
    }
}
async function claimDailyCoins(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const now = new Date();
    const eligibleBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    try {
        const result = await prisma_1.default.$transaction(async (tx) => {
            const updated = await tx.profile.updateMany({
                where: { userId: req.auth.userId, OR: [{ dailyBonusAt: null }, { dailyBonusAt: { lte: eligibleBefore } }] },
                data: { coins: { increment: 50 }, dailyBonusAt: now },
            });
            if (!updated.count) {
                const profile = await tx.profile.findUnique({ where: { userId: req.auth.userId }, select: { coins: true, dailyBonusAt: true } });
                return { claimed: false, balance: profile?.coins ?? 0, retryAt: profile?.dailyBonusAt ? new Date(profile.dailyBonusAt.getTime() + 24 * 60 * 60 * 1000) : null };
            }
            const profile = await tx.profile.findUnique({ where: { userId: req.auth.userId }, select: { id: true, userId: true, coins: true, dailyBonusAt: true } });
            if (!profile)
                throw new Error("Wallet profile not found");
            await tx.coinTransaction.create({
                data: { profileId: profile.id, amount: 50, transactionType: "daily_bonus", description: "Daily reading bonus" },
            });
            return { claimed: true, balance: profile.coins, retryAt: null, userId: profile.userId };
        });
        if (result.claimed)
            (0, events_1.emitToUser)(req, req.auth.userId, "wallet:updated", { balance: result.balance, transactionType: "daily_bonus" });
        if (!result.claimed)
            return res.status(409).json({ message: "Daily bonus already claimed", ...result });
        return res.json({ message: "Daily bonus claimed", ...result });
    }
    catch (error) {
        console.error("Claim daily bonus failed:", error);
        return res.status(500).json({ message: "Unable to claim daily bonus" });
    }
}
