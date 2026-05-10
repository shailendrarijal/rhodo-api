import { Response } from "express";
import { prisma } from "../lib/prisma";
import { AuthRequest } from "../middleware/auth";

export const createOrder = async (req: AuthRequest, res: Response) => {
  try {
    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(404).json({ message: "Buyer profile not found" });

    const { shippingAddressId, items, notes } = req.body as {
      shippingAddressId: string;
      items: { productId: string; quantity: number }[];
      notes?: string;
    };

    if (!shippingAddressId || !items?.length) {
      return res.status(400).json({ message: "shippingAddressId and items required" });
    }

    const address = await prisma.shippingAddress.findUnique({
      where: { id: shippingAddressId },
    });
    if (!address || address.buyerId !== buyer.id) {
      return res.status(400).json({ message: "Invalid shipping address" });
    }

    // Validate products and calculate total
    const productIds = items.map((i) => i.productId);
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, isActive: true },
      include: { seller: true },
    });

    if (products.length !== items.length) {
      return res.status(400).json({ message: "One or more products not found or inactive" });
    }

    let totalAmount = 0;
    const orderItemsData = items.map((item) => {
      const product = products.find((p) => p.id === item.productId)!;
      const subtotal = Number(product.price) * item.quantity;
      totalAmount += subtotal;
      return {
        productId: product.id,
        sellerId: product.sellerId,
        quantity: item.quantity,
        unitPrice: Number(product.price),
      };
    });

    const order = await prisma.order.create({
      data: {
        buyerId: buyer.id,
        shippingAddressId,
        totalAmount,
        notes: notes || null,
        items: { create: orderItemsData },
      },
      include: { items: true },
    });

    // Create payment record per seller (grouped)
    const sellerTotals: Record<string, number> = {};
    for (const item of order.items) {
      sellerTotals[item.sellerId] = (sellerTotals[item.sellerId] || 0) + Number(item.unitPrice) * item.quantity;
    }

    await prisma.payment.createMany({
      data: Object.entries(sellerTotals).map(([sellerId, amount]) => ({
        orderId: order.id,
        sellerId,
        amount,
      })),
    });

    // Clear cart
    await prisma.cartItem.deleteMany({ where: { buyerId: buyer.id } });

    return res.status(201).json({ order });
  } catch (error) {
    console.error("createOrder error:", error);
    return res.status(500).json({ message: "Failed to create order" });
  }
};

export const getBuyerOrders = async (req: AuthRequest, res: Response) => {
  try {
    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.json({ orders: [] });

    const orders = await prisma.order.findMany({
      where: { buyerId: buyer.id },
      include: {
        items: {
          include: {
            product: {
              include: { images: { where: { isPrimary: true }, select: { url: true } } },
            },
            seller: { select: { storeName: true, storeSlug: true } },
          },
        },
        shippingAddress: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json({ orders });
  } catch (error) {
    console.error("getBuyerOrders error:", error);
    return res.status(500).json({ message: "Failed to fetch orders" });
  }
};

export const getSellerOrders = async (req: AuthRequest, res: Response) => {
  try {
    const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.userId } });
    if (!seller) return res.status(403).json({ message: "Seller profile required" });

    const items = await prisma.orderItem.findMany({
      where: { sellerId: seller.id },
      include: {
        order: {
          include: { buyer: { select: { firstName: true, lastName: true } }, shippingAddress: true },
        },
        product: {
          include: { images: { where: { isPrimary: true }, select: { url: true } } },
        },
      },
      orderBy: { order: { createdAt: "desc" } },
    });

    return res.json({ items });
  } catch (error) {
    console.error("getSellerOrders error:", error);
    return res.status(500).json({ message: "Failed to fetch orders" });
  }
};

export const updateOrderItemStatus = async (req: AuthRequest, res: Response) => {
  try {
    const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.userId } });
    if (!seller) return res.status(403).json({ message: "Seller profile required" });

    const item = await prisma.orderItem.findUnique({ where: { id: req.params.id } });
    if (!item || item.sellerId !== seller.id) {
      return res.status(404).json({ message: "Order item not found" });
    }

    const { status, trackingNumber, sellerNote } = req.body;

    const validTransitions: Record<string, string[]> = {
      PENDING: ["ACCEPTED", "CANCELLED"],
      ACCEPTED: ["PROCESSING", "CANCELLED"],
      PROCESSING: ["SHIPPED"],
      SHIPPED: [],
      DELIVERED: [],
      CANCELLED: [],
    };

    if (!validTransitions[item.status]?.includes(status)) {
      return res.status(400).json({ message: `Cannot transition from ${item.status} to ${status}` });
    }

    const updated = await prisma.orderItem.update({
      where: { id: item.id },
      data: {
        status,
        ...(trackingNumber && { trackingNumber }),
        ...(sellerNote && { sellerNote }),
        ...(status === "SHIPPED" && { shippedAt: new Date() }),
        ...(status === "CANCELLED" && { cancelledAt: new Date() }),
      },
    });

    return res.json({ item: updated });
  } catch (error) {
    console.error("updateOrderItemStatus error:", error);
    return res.status(500).json({ message: "Failed to update order status" });
  }
};

export const confirmDelivery = async (req: AuthRequest, res: Response) => {
  try {
    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(403).json({ message: "Buyer profile required" });

    const item = await prisma.orderItem.findUnique({
      where: { id: req.params.id },
      include: { order: true },
    });

    if (!item || item.order.buyerId !== buyer.id) {
      return res.status(404).json({ message: "Order item not found" });
    }

    if (item.status !== "SHIPPED") {
      return res.status(400).json({ message: "Item must be in SHIPPED status to confirm delivery" });
    }

    await prisma.$transaction([
      prisma.orderItem.update({
        where: { id: item.id },
        data: { status: "DELIVERED", deliveredAt: new Date() },
      }),
      prisma.payment.updateMany({
        where: { orderId: item.orderId, sellerId: item.sellerId, status: "HELD" },
        data: { status: "RELEASED", releasedAt: new Date() },
      }),
    ]);

    return res.json({ message: "Delivery confirmed, payment released" });
  } catch (error) {
    console.error("confirmDelivery error:", error);
    return res.status(500).json({ message: "Failed to confirm delivery" });
  }
};
