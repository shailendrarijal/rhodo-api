import { Router } from "express";
import { getCart, upsertCartItem, removeCartItem, clearCart, mergeCarts } from "../controllers/cart.controller";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.get("/", requireAuth, getCart);
router.post("/", requireAuth, upsertCartItem);
router.post("/merge", requireAuth, mergeCarts);
router.delete("/", requireAuth, clearCart);
router.delete("/:productId", requireAuth, removeCartItem);

export default router;
