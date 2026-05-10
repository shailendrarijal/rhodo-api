import { Router } from "express";
import { getOrCreateConversation, getConversations, getMessages, sendMessage } from "../controllers/message.controller";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.get("/", requireAuth, getConversations);
router.post("/", requireAuth, getOrCreateConversation);
router.get("/:conversationId", requireAuth, getMessages);
router.post("/:conversationId", requireAuth, sendMessage);

export default router;
