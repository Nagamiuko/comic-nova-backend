"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateAccessToken = generateAccessToken;
exports.generateRefreshToken = generateRefreshToken;
exports.verifyAccessToken = verifyAccessToken;
exports.verifyRefreshToken = verifyRefreshToken;
exports.sendToken = sendToken;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
function generateAccessToken(userId, role) {
    return jsonwebtoken_1.default.sign({ sub: userId, userId, id: userId, ...(role ? { role } : {}) }, process.env.JWT_SECRET, { expiresIn: "7d" });
}
function generateRefreshToken(userId) {
    return jsonwebtoken_1.default.sign({ sub: userId, userId }, process.env.JWT_REFRESH_SECRET, {
        expiresIn: "30d",
    });
}
function verifyAccessToken(token) {
    return jsonwebtoken_1.default.verify(token, process.env.JWT_SECRET);
}
function verifyRefreshToken(token) {
    return jsonwebtoken_1.default.verify(token, process.env.JWT_REFRESH_SECRET);
}
function sendToken(user, refreshToken, statusCode, res) {
    const profile = user.profile;
    const accessToken = profile?.accessToken;
    if (!accessToken) {
        throw new Error("Cannot issue a session without a persisted access token");
    }
    const cookieOptions = {
        httpOnly: true,
        secure: true,
        sameSite: "none",
        path: "/",
    };
    res.cookie("_login_info_", accessToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.cookie("refreshToken", refreshToken, {
        ...cookieOptions,
        maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    const safeProfile = profile ? { ...profile } : null;
    if (safeProfile)
        delete safeProfile.accessToken;
    return res.status(statusCode).json({
        success: true,
        token: accessToken,
        accessToken,
        user: {
            id: user.id,
            email: user.email,
            profile: safeProfile,
        },
    });
}
