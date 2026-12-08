"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.register = register;
exports.resendVerification = resendVerification;
const bcrypt_1 = __importDefault(require("bcrypt"));
const client_1 = require("@prisma/client");
const uuid_1 = require("uuid");
const prisma_1 = __importDefault(require("@/utils/prisma"));
const emailService_1 = require("@/services/emailService");
const token_1 = require("@/utils/token");
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernamePattern = /^[a-zA-Z0-9_-]{3,24}$/;
async function register(req, res) {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    if (!emailPattern.test(email) || !usernamePattern.test(username) || password.length < 6) {
        return res.status(400).json({
            message: "Enter a valid email, a 3–24 character username, and a password of at least 6 characters",
        });
    }
    try {
        const hashedPassword = await bcrypt_1.default.hash(password, 12);
        const verificationToken = (0, uuid_1.v4)();
        const created = await prisma_1.default.user.create({
            data: {
                email,
                password: hashedPassword,
                verificationToken,
                profile: {
                    create: {
                        username,
                        role: client_1.UserRole.user,
                    },
                },
            },
            include: { profile: true },
        });
        const accessToken = (0, token_1.generateAccessToken)(created.id, created.profile?.role);
        const profile = await prisma_1.default.profile.update({
            where: { userId: created.id },
            data: { accessToken },
        });
        let verificationEmailSent = true;
        try {
            await (0, emailService_1.sendEmailVerification)(email, verificationToken);
        }
        catch (mailError) {
            verificationEmailSent = false;
            console.error("Verification email delivery failed:", mailError);
        }
        return res.status(201).json({
            message: verificationEmailSent
                ? "Registered successfully. Check your email to verify your account."
                : "Account created, but verification email could not be sent. Request a new verification email.",
            verificationEmailSent,
            user: {
                id: created.id,
                email: created.email,
                profile: { id: profile.id, username: profile.username },
            },
        });
    }
    catch (error) {
        if (error?.code === "P2002") {
            return res.status(409).json({ message: "Email or username is already in use" });
        }
        console.error("Registration failed:", error);
        return res.status(500).json({ message: "Unable to create account" });
    }
}
async function resendVerification(req, res) {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!emailPattern.test(email)) {
        return res.status(400).json({ message: "A valid email is required" });
    }
    try {
        const user = await prisma_1.default.user.findUnique({ where: { email } });
        // Use the same response for unknown and verified accounts to avoid account enumeration.
        if (!user || user.isVerified) {
            return res.json({ message: "If the account needs verification, an email will be sent" });
        }
        const verificationToken = (0, uuid_1.v4)();
        await prisma_1.default.user.update({
            where: { id: user.id },
            data: { verificationToken },
        });
        await (0, emailService_1.sendEmailVerification)(email, verificationToken);
        return res.json({ message: "Verification email sent" });
    }
    catch (error) {
        console.error("Resend verification failed:", error);
        return res.status(503).json({ message: "Unable to send verification email" });
    }
}
