"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.accessDeniedFile = exports.SecretKeyAuthentication = exports.OptionalAuthenticationMiddleware = exports.requireRole = exports.AuthenticationMiddleware = void 0;
const path_1 = __importDefault(require("path"));
const prisma_1 = __importDefault(require("@/utils/prisma"));
const token_1 = require("@/utils/token");
const accessDeniedPath = path_1.default.join(__dirname, "..", "..", "public", "access-denied.html");
function bearerToken(req) {
    const authorization = req.header("Authorization");
    if (!authorization)
        return undefined;
    const [scheme, token] = authorization.trim().split(/\s+/, 2);
    return scheme?.toLowerCase() === "bearer" && token ? token : undefined;
}
const AuthenticationMiddleware = async (req, res, next) => {
    const token = bearerToken(req);
    if (!token) {
        res.status(401).json({ message: "Authentication required" });
        return;
    }
    try {
        const claims = (0, token_1.verifyAccessToken)(token);
        const userId = claims.userId || claims.sub || claims.id;
        if (!userId) {
            res.status(401).json({ message: "Invalid access token" });
            return;
        }
        const profile = await prisma_1.default.profile.findFirst({
            where: { accessToken: token, userId },
            select: {
                id: true,
                userId: true,
                username: true,
                role: true,
                user: { select: { isVerified: true } },
            },
        });
        if (!profile) {
            res.status(401).json({ message: "Access token is expired or revoked" });
            return;
        }
        if (!profile.user.isVerified) {
            res.status(403).json({ message: "Please verify your email" });
            return;
        }
        req.auth = {
            userId: profile.userId,
            profileId: profile.id,
            username: profile.username,
            role: profile.role,
        };
        next();
    }
    catch {
        res.status(401).json({ message: "Invalid or expired access token" });
    }
};
exports.AuthenticationMiddleware = AuthenticationMiddleware;
const requireRole = (...roles) => {
    return (req, res, next) => {
        if (!req.auth) {
            res.status(401).json({ message: "Authentication required" });
            return;
        }
        if (!roles.includes(req.auth.role)) {
            res.status(403).json({ message: "Insufficient permissions" });
            return;
        }
        next();
    };
};
exports.requireRole = requireRole;
const OptionalAuthenticationMiddleware = (req, res, next) => {
    if (!bearerToken(req)) {
        next();
        return;
    }
    void (0, exports.AuthenticationMiddleware)(req, res, next);
};
exports.OptionalAuthenticationMiddleware = OptionalAuthenticationMiddleware;
// Kept for legacy integrations; public read endpoints no longer depend on a browser-visible API key.
const SecretKeyAuthentication = (req, res, next) => {
    const secret = req.header("x-api-key");
    if (!process.env.API_KEY || secret !== process.env.API_KEY) {
        res.status(401).json({ message: "Invalid API key" });
        return;
    }
    next();
};
exports.SecretKeyAuthentication = SecretKeyAuthentication;
exports.accessDeniedFile = accessDeniedPath;
