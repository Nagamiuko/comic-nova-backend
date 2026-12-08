"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyEmail = verifyEmail;
const prisma_1 = __importDefault(require("@/utils/prisma"));
async function verifyEmail(req, res) {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    if (!token)
        return res.status(400).json({ message: "Verification token is required" });
    try {
        const user = await prisma_1.default.user.findFirst({
            where: { verificationToken: token },
            select: { id: true, isVerified: true },
        });
        if (!user)
            return res.status(400).json({ message: "Invalid or expired verification token" });
        if (user.isVerified)
            return res.json({ message: "Email already verified" });
        await prisma_1.default.user.update({
            where: { id: user.id },
            data: { isVerified: true, verificationToken: null },
        });
        return res.json({ message: "Email verified successfully" });
    }
    catch (error) {
        console.error("Email verification failed:", error);
        return res.status(500).json({ message: "Unable to verify email" });
    }
}
