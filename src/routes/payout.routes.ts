import { Router } from "express";
import { getSellerPayouts, accumulatePayments, markPayoutSent, markPayoutDone, getAllSellerBalances } from "../controllers/payout.controller";
import { requireSeller, requireAdmin } from "../middleware/auth";

const router = Router();

router.get("/my", requireSeller, getSellerPayouts);
router.get("/admin/balances", requireAdmin, getAllSellerBalances);
router.post("/admin/accumulate", requireAdmin, accumulatePayments);
router.patch("/admin/:id/sent", requireAdmin, markPayoutSent);
router.patch("/admin/:id/done", requireAdmin, markPayoutDone);

export default router;
