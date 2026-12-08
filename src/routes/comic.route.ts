import { Router } from "express";
import { likeComic, unlikeComic } from "@/controllers/comic/linkComic";
import { bookmarkComic, updateViewComic } from "@/controllers/comic/comic";
import { purchaseEpisode } from "@/controllers/comic/episode";
import { AuthenticationMiddleware } from "@/middleware/middleware";
import { asyncRoute } from "@/utils/asyncRoute";

const router = Router();

router.post("/comic/view", asyncRoute(updateViewComic));
router.post("/comic/like", AuthenticationMiddleware, asyncRoute(likeComic));
router.post("/comic/unlike", AuthenticationMiddleware, asyncRoute(unlikeComic));
router.post("/comic/bookmark", AuthenticationMiddleware, asyncRoute(bookmarkComic));
router.post("/episodes/:episodeId/purchase", AuthenticationMiddleware, asyncRoute(purchaseEpisode));

export default router;
