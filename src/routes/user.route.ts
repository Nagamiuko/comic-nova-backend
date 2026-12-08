import { UserRole } from "@prisma/client";
import { Router } from "express";
import { login } from "@/controllers/auth/login";
import { logout, refresh } from "@/controllers/auth/refresh";
import { register, resendVerification } from "@/controllers/auth/register";
import { requestReset, resetPassword } from "@/controllers/auth/resetPassword";
import { verifyEmail } from "@/controllers/auth/verifyEmail";
import {
  followUser,
  getBookmarks,
  getCoinTransactions,
  getFollowers,
  getFollowing,
  getUser,
  getUsers,
  getWriters,
  grantCoins,
  unfollowUser,
  updateProfile,
} from "@/controllers/user.controller";
import { AuthenticationMiddleware, requireRole } from "@/middleware/middleware";
import { asyncRoute } from "@/utils/asyncRoute";
import { claimDailyCoins, confirmCoinCheckout, createCoinCheckout, getCoinPackages } from "@/controllers/user/coins";

const router = Router();

router.post("/user/register", asyncRoute(register));
router.post("/user/login", asyncRoute(login));
router.post("/user/refresh", asyncRoute(refresh));
router.post("/user/logout", AuthenticationMiddleware, asyncRoute(logout));
router.post("/user/verification/resend", asyncRoute(resendVerification));
router.post("/user/password/reset-request", asyncRoute(requestReset));
router.post("/user/password/reset", asyncRoute(resetPassword));
router.post("/verify-email", asyncRoute(verifyEmail));

router.get("/users", AuthenticationMiddleware, requireRole(UserRole.admin, UserRole.superadmin), asyncRoute(getUsers));
router.get("/user", AuthenticationMiddleware, asyncRoute(getUser));
router.patch("/user/profile", AuthenticationMiddleware, asyncRoute(updateProfile));
router.get("/user/writers", asyncRoute(getWriters));
router.get("/user/following", AuthenticationMiddleware, asyncRoute(getFollowing));
router.get("/user/followers", AuthenticationMiddleware, asyncRoute(getFollowers));
router.get("/user/bookmarks", AuthenticationMiddleware, asyncRoute(getBookmarks));
router.get("/user/transactions", AuthenticationMiddleware, asyncRoute(getCoinTransactions));
router.get("/coins/packages", asyncRoute(getCoinPackages));
router.post("/coins/checkout", AuthenticationMiddleware, asyncRoute(createCoinCheckout));
router.get("/coins/checkout/:sessionId", AuthenticationMiddleware, asyncRoute(confirmCoinCheckout));
router.post("/user/coins/daily-bonus", AuthenticationMiddleware, asyncRoute(claimDailyCoins));
router.post("/user/follow", AuthenticationMiddleware, asyncRoute(followUser));
router.delete("/user/follow", AuthenticationMiddleware, asyncRoute(unfollowUser));
router.post(
  "/user/coins/grant",
  AuthenticationMiddleware,
  requireRole(UserRole.admin, UserRole.superadmin),
  asyncRoute(grantCoins)
);

export default router;
