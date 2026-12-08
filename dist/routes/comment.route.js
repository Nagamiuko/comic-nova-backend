"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const commentComic_1 = require("@/controllers/comment/commentComic");
const middleware_1 = require("@/middleware/middleware");
const asyncRoute_1 = require("@/utils/asyncRoute");
const router = (0, express_1.Router)();
router.get("/comic/:comicId/comments", (0, asyncRoute_1.asyncRoute)(commentComic_1.getComicComments));
router.post("/comic/:comicId/comments", middleware_1.AuthenticationMiddleware, (0, asyncRoute_1.asyncRoute)(commentComic_1.commentComic));
router.post("/comic/:comicId/comments/:parentId/replies", middleware_1.AuthenticationMiddleware, (0, asyncRoute_1.asyncRoute)(commentComic_1.replyComment));
router.delete("/comments/:commentId", middleware_1.AuthenticationMiddleware, (0, asyncRoute_1.asyncRoute)(commentComic_1.deleteComment));
// Compatibility for the original app routes; identity always comes from the access token.
router.post("/comic/comment", middleware_1.AuthenticationMiddleware, (0, asyncRoute_1.asyncRoute)(commentComic_1.commentComic));
router.post("/comic/comment/reply", middleware_1.AuthenticationMiddleware, (0, asyncRoute_1.asyncRoute)(commentComic_1.replyComment));
router.post("/conic/comment/reply", middleware_1.AuthenticationMiddleware, (0, asyncRoute_1.asyncRoute)(commentComic_1.replyComment));
exports.default = router;
