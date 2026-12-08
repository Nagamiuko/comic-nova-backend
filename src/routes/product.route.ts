import { UserRole } from "@prisma/client";
import { Router } from "express";
import { addEpisode, getEpisode } from "@/controllers/comic/addEpisode";
import {
  createCategory,
  deleteCategory,
  getAllCategories,
  getCategoryById,
  updateCategory,
} from "@/controllers/comic/categories";
import { getComics, updateComic } from "@/controllers/comic/comic";
import { comicDetail } from "@/controllers/comic/comicDetail";
import { createComic } from "@/controllers/comic/createProduct";
import { getRankings } from "@/controllers/comic/ranking";
import {
  AuthenticationMiddleware,
  OptionalAuthenticationMiddleware,
  requireRole,
} from "@/middleware/middleware";
import { upload } from "@/utils/multer";
import { asyncRoute } from "@/utils/asyncRoute";

const router = Router();
const categoryAdmin = [UserRole.admin, UserRole.superadmin] as const;

router.get("/product", asyncRoute(getComics));
router.get("/product.dev", asyncRoute(getComics));
router.get("/product/detail", OptionalAuthenticationMiddleware, asyncRoute(comicDetail));
router.get("/product.dev/detail", OptionalAuthenticationMiddleware, asyncRoute(comicDetail));
router.get("/rankings", asyncRoute(getRankings));
router.post(
  "/product/add",
  AuthenticationMiddleware,
  upload.array("covercomic", 2),
  asyncRoute(createComic)
);
router.patch("/product/:comicId", AuthenticationMiddleware, asyncRoute(updateComic));
router.post(
  "/product/add/episode",
  AuthenticationMiddleware,
  upload.array("image_episode", 40),
  asyncRoute(addEpisode)
);

router.get("/episodes/:episodeId", OptionalAuthenticationMiddleware, asyncRoute(getEpisode));
router.get("/comics/:comicId/episodes/:episodeNumber", OptionalAuthenticationMiddleware, asyncRoute(getEpisode));
router.post("/categories", AuthenticationMiddleware, requireRole(...categoryAdmin), asyncRoute(createCategory));
router.get("/categories", asyncRoute(getAllCategories));
router.get("/categorie", asyncRoute(getCategoryById));
router.post("/categorie/add", AuthenticationMiddleware, requireRole(...categoryAdmin), asyncRoute(createCategory));
router.put("/categorie/update", AuthenticationMiddleware, requireRole(...categoryAdmin), asyncRoute(updateCategory));
router.delete("/categorie/remove", AuthenticationMiddleware, requireRole(...categoryAdmin), asyncRoute(deleteCategory));

export default router;
