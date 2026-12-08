"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requestReset = requestReset;
exports.resetPassword = resetPassword;
const bcrypt_1 = __importDefault(require("bcrypt"));
const uuid_1 = require("uuid");
const prisma_1 = __importDefault(require("@/utils/prisma"));
const emailService_1 = require("@/services/emailService");
async function requestReset(req, res) {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email)
        return res.status(400).json({ message: "Email is required" });
    const generic = { message: "If an account exists for that email, a reset link will be sent" };
    try {
        const user = await prisma_1.default.user.findUnique({ where: { email } });
        if (!user)
            return res.status(202).json(generic);
        const token = (0, uuid_1.v4)();
        await prisma_1.default.user.update({
            where: { id: user.id },
            data: {
                resetToken: token,
                resetTokenExpiry: new Date(Date.now() + 60 * 60 * 1000),
            },
        });
        await (0, emailService_1.sendPasswordReset)(email, token);
        return res.status(202).json(generic);
    }
    catch (error) {
        console.error("Password reset request failed:", error);
        return res.status(503).json({ message: "Unable to process password reset right now" });
    }
}
async function resetPassword(req, res) {
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (!token || newPassword.length < 6) {
        return res.status(400).json({ message: "A valid token and password of at least 6 characters are required" });
    }
    try {
        const user = await prisma_1.default.user.findFirst({
            where: { resetToken: token, resetTokenExpiry: { gt: new Date() } },
            select: { id: true },
        });
        if (!user)
            return res.status(400).json({ message: "Invalid or expired reset token" });
        const password = await bcrypt_1.default.hash(newPassword, 12);
        await prisma_1.default.$transaction([
            prisma_1.default.user.update({
                where: { id: user.id },
                data: { password, resetToken: null, resetTokenExpiry: null },
            }),
            prisma_1.default.refreshToken.deleteMany({ where: { userId: user.id } }),
            prisma_1.default.profile.update({
                where: { userId: user.id },
                data: { accessToken: null },
            }),
        ]);
        return res.json({ message: "Password updated successfully" });
    }
    catch (error) {
        console.error("Password reset failed:", error);
        return res.status(500).json({ message: "Unable to reset password" });
    }
}
