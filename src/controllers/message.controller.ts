import { Response } from "express";
import { prisma } from "../lib/prisma";
import { AuthRequest } from "../middleware/auth";

export const getOrCreateConversation = async (req: AuthRequest, res: Response) => {
  try {
    const { recipientId, productId } = req.body;
    if (!recipientId) return res.status(400).json({ message: "recipientId required" });
    if (recipientId === req.userId) return res.status(400).json({ message: "Cannot message yourself" });

    const recipient = await prisma.user.findUnique({ where: { id: recipientId } });
    if (!recipient) return res.status(404).json({ message: "Recipient not found" });

    // Find existing conversation between these two users
    const existing = await prisma.conversation.findFirst({
      where: {
        AND: [
          { participants: { some: { userId: req.userId } } },
          { participants: { some: { userId: recipientId } } },
          ...(productId ? [{ productId }] : []),
        ],
      },
      include: {
        participants: { include: { user: { select: { id: true, email: true, role: true } } } },
        messages: { orderBy: { createdAt: "asc" }, take: 50 },
      },
    });

    if (existing) return res.json({ conversation: existing });

    const conversation = await prisma.conversation.create({
      data: {
        productId: productId || null,
        participants: {
          create: [{ userId: req.userId! }, { userId: recipientId }],
        },
      },
      include: {
        participants: { include: { user: { select: { id: true, email: true, role: true } } } },
        messages: true,
      },
    });

    return res.status(201).json({ conversation });
  } catch (error) {
    console.error("getOrCreateConversation error:", error);
    return res.status(500).json({ message: "Failed to get conversation" });
  }
};

export const getConversations = async (req: AuthRequest, res: Response) => {
  try {
    const conversations = await prisma.conversation.findMany({
      where: { participants: { some: { userId: req.userId } } },
      include: {
        participants: {
          include: { user: { select: { id: true, email: true, role: true, buyerProfile: { select: { firstName: true, lastName: true } }, sellerProfile: { select: { storeName: true, logoUrl: true } } } } },
        },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { updatedAt: "desc" },
    });

    return res.json({ conversations });
  } catch (error) {
    console.error("getConversations error:", error);
    return res.status(500).json({ message: "Failed to fetch conversations" });
  }
};

export const getMessages = async (req: AuthRequest, res: Response) => {
  try {
    const conversation = await prisma.conversation.findUnique({
      where: { id: req.params.conversationId },
      include: { participants: true },
    });

    if (!conversation) return res.status(404).json({ message: "Conversation not found" });

    const isParticipant = conversation.participants.some((p) => p.userId === req.userId);
    if (!isParticipant) return res.status(403).json({ message: "Forbidden" });

    const messages = await prisma.message.findMany({
      where: { conversationId: conversation.id },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            buyerProfile: { select: { firstName: true, lastName: true, avatarUrl: true } },
            sellerProfile: { select: { storeName: true, logoUrl: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    // Mark messages as read
    await prisma.message.updateMany({
      where: { conversationId: conversation.id, senderId: { not: req.userId }, isRead: false },
      data: { isRead: true },
    });

    await prisma.conversationParticipant.updateMany({
      where: { conversationId: conversation.id, userId: req.userId },
      data: { lastReadAt: new Date() },
    });

    return res.json({ messages });
  } catch (error) {
    console.error("getMessages error:", error);
    return res.status(500).json({ message: "Failed to fetch messages" });
  }
};

export const sendMessage = async (req: AuthRequest, res: Response) => {
  try {
    const conversation = await prisma.conversation.findUnique({
      where: { id: req.params.conversationId },
      include: { participants: true },
    });

    if (!conversation) return res.status(404).json({ message: "Conversation not found" });

    const isParticipant = conversation.participants.some((p) => p.userId === req.userId);
    if (!isParticipant) return res.status(403).json({ message: "Forbidden" });

    const { content } = req.body;
    if (!content?.trim()) return res.status(400).json({ message: "Message content required" });

    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: req.userId!,
        content: content.trim(),
      },
      include: {
        sender: {
          select: {
            id: true,
            buyerProfile: { select: { firstName: true, lastName: true } },
            sellerProfile: { select: { storeName: true, logoUrl: true } },
          },
        },
      },
    });

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return res.status(201).json({ message });
  } catch (error) {
    console.error("sendMessage error:", error);
    return res.status(500).json({ message: "Failed to send message" });
  }
};
