import { Response } from "express";
import { prisma } from "../lib/prisma";
import { AuthRequest } from "../middleware/auth";

export const getWishlist = async (req: AuthRequest, res: Response) => {
  try {
    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.json({ items: [] });

    const items = await prisma.wishlistItem.findMany({
      where: { buyerId: buyer.id },
      include: {
        product: {
          include: {
            images: { where: { isPrimary: true }, select: { url: true } },
            seller: { select: { storeName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json({ items });
  } catch (error) {
    console.error("getWishlist error:", error);
    return res.status(500).json({ message: "Failed to fetch wishlist" });
  }
};

export const addToWishlist = async (req: AuthRequest, res: Response) => {
  try {
    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(404).json({ message: "Buyer profile not found" });

    const { productId } = req.body;
    if (!productId) return res.status(400).json({ message: "productId required" });

    const product = await prisma.product.findUnique({ where: { id: productId, isActive: true } });
    if (!product) return res.status(404).json({ message: "Product not found" });

    const item = await prisma.wishlistItem.upsert({
      where: { buyerId_productId: { buyerId: buyer.id, productId } },
      create: { buyerId: buyer.id, productId },
      update: {},
    });

    return res.status(201).json({ item });
  } catch (error) {
    console.error("addToWishlist error:", error);
    return res.status(500).json({ message: "Failed to add to wishlist" });
  }
};

export const removeFromWishlist = async (req: AuthRequest, res: Response) => {
  try {
    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(404).json({ message: "Buyer profile not found" });

    await prisma.wishlistItem.deleteMany({
      where: { buyerId: buyer.id, productId: req.params.productId },
    });

    return res.json({ message: "Removed from wishlist" });
  } catch (error) {
    console.error("removeFromWishlist error:", error);
    return res.status(500).json({ message: "Failed to remove from wishlist" });
  }
};
