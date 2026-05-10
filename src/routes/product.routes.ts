import { Router } from "express";
import { getProducts, getProductBySlug, createProduct, updateProduct, deleteProduct, getSellerProducts } from "../controllers/product.controller";
import { requireSeller, requireAuth } from "../middleware/auth";
import { upload } from "../middleware/upload";

const router = Router();

router.get("/", getProducts);
router.get("/my", requireSeller, getSellerProducts);
router.get("/:slug", getProductBySlug);
router.post("/", requireSeller, upload.array("images", 5), createProduct);
router.put("/:id", requireSeller, upload.array("images", 5), updateProduct);
router.delete("/:id", requireSeller, deleteProduct);

export default router;
