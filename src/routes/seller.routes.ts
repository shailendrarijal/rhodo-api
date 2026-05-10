import { Router } from "express";
import {
  setupSellerProfile,
  getSellerProfile,
  updateSellerProfile,
  getStoreBySlug,
  getSellerDashboard,
  setupBuyerProfile,
  getBuyerProfile,
  upsertShippingAddress,
} from "../controllers/seller.controller";
import { requireAuth, requireSeller } from "../middleware/auth";
import { upload } from "../middleware/upload";

const router = Router();

// Public store page
router.get("/store/:slug", getStoreBySlug);

// Seller setup & profile
router.post("/seller", requireAuth, upload.fields([{ name: "logo", maxCount: 1 }, { name: "banner", maxCount: 1 }]), setupSellerProfile);
router.get("/seller", requireSeller, getSellerProfile);
router.put("/seller", requireSeller, upload.fields([{ name: "logo", maxCount: 1 }, { name: "banner", maxCount: 1 }]), updateSellerProfile);
router.get("/seller/dashboard", requireSeller, getSellerDashboard);

// Buyer profile
router.post("/buyer", requireAuth, setupBuyerProfile);
router.get("/buyer", requireAuth, getBuyerProfile);
router.post("/buyer/addresses", requireAuth, upsertShippingAddress);

export default router;
