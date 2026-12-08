import { Router } from "express";
import {
  commentComic,
  deleteComment,
  getComicComments,
  replyComment,
} from "@/controllers/comment/commentComic";
import { AuthenticationMiddleware } from "@/middleware/middleware";
import { asyncRoute } from "@/utils/asyncRoute";

const router = Router();

router.get("/comic/:comicId/comments", asyncRoute(getComicComments));
router.post("/comic/:comicId/comments", AuthenticationMiddleware, asyncRoute(commentComic));
router.post("/comic/:comicId/comments/:parentId/replies", AuthenticationMiddleware, asyncRoute(replyComment));
router.delete("/comments/:commentId", AuthenticationMiddleware, asyncRoute(deleteComment));

// Compatibility for the original app routes; identity always comes from the access token.
router.post("/comic/comment", AuthenticationMiddleware, asyncRoute(commentComic));
router.post("/comic/comment/reply", AuthenticationMiddleware, asyncRoute(replyComment));
router.post("/conic/comment/reply", AuthenticationMiddleware, asyncRoute(replyComment));

export default router;
