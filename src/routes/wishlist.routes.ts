import { Router } from "express";
import { getWishlist, addToWishlist, removeFromWishlist } from "../controllers/wishlist.controller";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.get("/", requireAuth, getWishlist);
router.post("/", requireAuth, addToWishlist);
router.delete("/:productId", requireAuth, removeFromWishlist);

export default router;
