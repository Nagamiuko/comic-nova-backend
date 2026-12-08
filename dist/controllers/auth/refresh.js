"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refresh = refresh;
exports.logout = logout;
const prisma_1 = __importDefault(require("@/utils/prisma"));
const token_1 = require("@/utils/token");
function cookie(req, name) {
    const prefix = `${name}=`;
    return req.headers.cookie
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(prefix))
        ?.slice(prefix.length);
}
async function refresh(req, res) {
    const refreshToken = (typeof req.body?.refreshToken === "string" && req.body.refreshToken) ||
        cookie(req, "refreshToken");
    if (!refreshToken) {
        return res.status(401).json({ message: "Refresh token is required" });
    }
    try {
        const claims = (0, token_1.verifyRefreshToken)(refreshToken);
        if (typeof claims === "string") {
            return res.status(401).json({ message: "Invalid refresh token" });
        }
        const userId = claims.userId || claims.sub;
        if (!userId)
            return res.status(401).json({ message: "Invalid refresh token" });
        const stored = await prisma_1.default.refreshToken.findUnique({
            where: { token: refreshToken },
        });
        if (!stored || stored.userId !== userId || stored.expiresAt <= new Date()) {
            return res.status(401).json({ message: "Refresh token is expired or revoked" });
        }
        const user = await prisma_1.default.user.findUnique({
            where: { id: userId },
            include: { profile: true },
        });
        if (!user?.isVerified || !user.profile) {
            return res.status(401).json({ message: "Account is unavailable" });
        }
        const nextAccessToken = (0, token_1.generateAccessToken)(user.id, user.profile.role);
        const nextRefreshToken = (0, token_1.generateRefreshToken)(user.id);
        const profile = await prisma_1.default.$transaction(async (tx) => {
            await tx.refreshToken.delete({ where: { token: refreshToken } });
            await tx.refreshToken.create({
                data: {
                    userId: user.id,
                    token: nextRefreshToken,
                    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                },
            });
            return tx.profile.update({
                where: { userId: user.id },
                data: { accessToken: nextAccessToken },
            });
        });
        return (0, token_1.sendToken)({ ...user, profile }, nextRefreshToken, 200, res);
    }
    catch {
        return res.status(401).json({ message: "Invalid or expired refresh token" });
    }
}
async function logout(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    try {
        await prisma_1.default.$transaction([
            prisma_1.default.refreshToken.deleteMany({ where: { userId: req.auth.userId } }),
            prisma_1.default.profile.update({
                where: { userId: req.auth.userId },
                data: { accessToken: null },
            }),
        ]);
        const options = { path: "/", secure: true, sameSite: "none" };
        res.clearCookie("_login_info_", options);
        res.clearCookie("refreshToken", options);
        return res.json({ message: "Signed out" });
    }
    catch (error) {
        console.error("Logout failed:", error);
        return res.status(500).json({ message: "Unable to sign out" });
    }
}
