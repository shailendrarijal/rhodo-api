import { Router } from "express";
import { createOrder, getBuyerOrders, getSellerOrders, updateOrderItemStatus, confirmDelivery } from "../controllers/order.controller";
import { requireAuth, requireSeller } from "../middleware/auth";

const router = Router();

router.post("/", requireAuth, createOrder);
router.get("/my", requireAuth, getBuyerOrders);
router.get("/seller", requireSeller, getSellerOrders);
router.patch("/items/:id/status", requireSeller, updateOrderItemStatus);
router.patch("/items/:id/confirm-delivery", requireAuth, confirmDelivery);

export default router;
