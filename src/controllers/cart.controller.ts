import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { AuthRequest } from "../middleware/auth";

export const getCart = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) {
      return res.status(401).json({ message: "Login required to fetch saved cart" });
    }

    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.json({ items: [] });

    const items = await prisma.cartItem.findMany({
      where: { buyerId: buyer.id },
      include: {
        product: {
          include: {
            images: { where: { isPrimary: true }, select: { url: true } },
            seller: { select: { storeName: true, storeSlug: true } },
          },
        },
      },
    });

    return res.json({ items });
  } catch (error) {
    console.error("getCart error:", error);
    return res.status(500).json({ message: "Failed to fetch cart" });
  }
};

export const upsertCartItem = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ message: "Login required" });

    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(404).json({ message: "Buyer profile not found" });

    const { productId, quantity } = req.body;
    if (!productId || quantity === undefined) {
      return res.status(400).json({ message: "productId and quantity required" });
    }

    const product = await prisma.product.findUnique({ where: { id: productId, isActive: true } });
    if (!product) return res.status(404).json({ message: "Product not found" });

    const qty = Number(quantity);
    if (qty <= 0) {
      await prisma.cartItem.deleteMany({ where: { buyerId: buyer.id, productId } });
      return res.json({ message: "Item removed from cart" });
    }

    const item = await prisma.cartItem.upsert({
      where: { buyerId_productId: { buyerId: buyer.id, productId } },
      create: { buyerId: buyer.id, productId, quantity: qty },
      update: { quantity: qty },
    });

    return res.json({ item });
  } catch (error) {
    console.error("upsertCartItem error:", error);
    return res.status(500).json({ message: "Failed to update cart" });
  }
};

export const removeCartItem = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ message: "Login required" });

    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(404).json({ message: "Buyer profile not found" });

    await prisma.cartItem.deleteMany({
      where: { buyerId: buyer.id, productId: req.params.productId },
    });

    return res.json({ message: "Removed from cart" });
  } catch (error) {
    console.error("removeCartItem error:", error);
    return res.status(500).json({ message: "Failed to remove item" });
  }
};

export const clearCart = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ message: "Login required" });

    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.json({ message: "Cart cleared" });

    await prisma.cartItem.deleteMany({ where: { buyerId: buyer.id } });

    return res.json({ message: "Cart cleared" });
  } catch (error) {
    console.error("clearCart error:", error);
    return res.status(500).json({ message: "Failed to clear cart" });
  }
};

export const mergeCarts = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ message: "Login required" });

    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(404).json({ message: "Buyer profile not found" });

    const { items } = req.body as { items: { productId: string; quantity: number }[] };
    if (!Array.isArray(items)) return res.status(400).json({ message: "items array required" });

    for (const { productId, quantity } of items) {
      if (!productId || quantity <= 0) continue;
      const product = await prisma.product.findUnique({ where: { id: productId, isActive: true } });
      if (!product) continue;

      await prisma.cartItem.upsert({
        where: { buyerId_productId: { buyerId: buyer.id, productId } },
        create: { buyerId: buyer.id, productId, quantity },
        update: { quantity },
      });
    }

    const merged = await prisma.cartItem.findMany({
      where: { buyerId: buyer.id },
      include: {
        product: {
          include: {
            images: { where: { isPrimary: true }, select: { url: true } },
          },
        },
      },
    });

    return res.json({ items: merged });
  } catch (error) {
    console.error("mergeCarts error:", error);
    return res.status(500).json({ message: "Failed to merge cart" });
  }
};
