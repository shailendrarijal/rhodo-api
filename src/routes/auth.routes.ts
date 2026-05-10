import { Router } from "express";
import { syncUser, getMe } from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.post("/sync", syncUser);
router.get("/me", requireAuth, getMe);

export default router;
