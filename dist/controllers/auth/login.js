"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.login = login;
const bcrypt_1 = __importDefault(require("bcrypt"));
const prisma_1 = __importDefault(require("@/utils/prisma"));
const token_1 = require("@/utils/token");
async function login(req, res) {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
    }
    try {
        const user = await prisma_1.default.user.findUnique({
            where: { email },
            include: { profile: true },
        });
        if (!user || !(await bcrypt_1.default.compare(password, user.password))) {
            return res.status(401).json({ message: "Invalid email or password" });
        }
        if (!user.isVerified) {
            return res.status(403).json({ message: "Please verify your email" });
        }
        if (!user.profile) {
            return res.status(409).json({ message: "Account profile is incomplete" });
        }
        const accessToken = (0, token_1.generateAccessToken)(user.id, user.profile.role);
        const refreshToken = (0, token_1.generateRefreshToken)(user.id);
        const profile = await prisma_1.default.$transaction(async (tx) => {
            await tx.refreshToken.deleteMany({ where: { userId: user.id } });
            await tx.refreshToken.create({
                data: {
                    userId: user.id,
                    token: refreshToken,
                    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                },
            });
            return tx.profile.update({
                where: { userId: user.id },
                data: { accessToken },
            });
        });
        return (0, token_1.sendToken)({ ...user, profile }, refreshToken, 200, res);
    }
    catch (error) {
        console.error("Login failed:", error);
        return res.status(500).json({ message: "Unable to sign in" });
    }
}
