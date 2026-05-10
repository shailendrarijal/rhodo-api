import { Response } from "express";
import { prisma } from "../lib/prisma";
import { AuthRequest } from "../middleware/auth";

export const getSellerPayouts = async (req: AuthRequest, res: Response) => {
  try {
    const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.userId } });
    if (!seller) return res.status(403).json({ message: "Seller profile required" });

    const [payouts, releasedBalance, payments] = await Promise.all([
      prisma.payout.findMany({
        where: { sellerId: seller.id },
        orderBy: { createdAt: "desc" },
      }),
      prisma.payment.aggregate({
        where: { sellerId: seller.id, status: "RELEASED" },
        _sum: { amount: true },
      }),
      prisma.payment.findMany({
        where: { sellerId: seller.id },
        include: { order: { select: { id: true, createdAt: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return res.json({
      payouts,
      releasedBalance: releasedBalance._sum.amount ?? 0,
      payments,
    });
  } catch (error) {
    console.error("getSellerPayouts error:", error);
    return res.status(500).json({ message: "Failed to fetch payouts" });
  }
};

// Admin: accumulate released payments into a payout for a seller/month
export const accumulatePayments = async (req: AuthRequest, res: Response) => {
  try {
    const { sellerId, month } = req.body;
    if (!sellerId || !month) return res.status(400).json({ message: "sellerId and month required" });

    const seller = await prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!seller) return res.status(404).json({ message: "Seller not found" });

    const released = await prisma.payment.aggregate({
      where: { sellerId, status: "RELEASED" },
      _sum: { amount: true },
    });

    const amount = Number(released._sum.amount ?? 0);
    if (amount === 0) return res.status(400).json({ message: "No released payments to accumulate" });

    const [payout] = await prisma.$transaction([
      prisma.payout.create({
        data: { sellerId, amount, month, status: "PENDING" },
      }),
      prisma.payment.updateMany({
        where: { sellerId, status: "RELEASED" },
        data: { status: "ACCUMULATED", accumulatedAt: new Date() },
      }),
    ]);

    return res.status(201).json({ payout });
  } catch (error) {
    console.error("accumulatePayments error:", error);
    return res.status(500).json({ message: "Failed to accumulate payments" });
  }
};

// Admin: mark payout as sent
export const markPayoutSent = async (req: AuthRequest, res: Response) => {
  try {
    const { reference } = req.body;
    const payout = await prisma.payout.findUnique({ where: { id: req.params.id } });
    if (!payout) return res.status(404).json({ message: "Payout not found" });
    if (payout.status !== "PENDING") return res.status(400).json({ message: "Payout already processed" });

    const updated = await prisma.payout.update({
      where: { id: payout.id },
      data: { status: "SENT", sentAt: new Date(), reference: reference || null },
    });

    // Update payment records
    await prisma.payment.updateMany({
      where: { sellerId: payout.sellerId, status: "ACCUMULATED" },
      data: { status: "PAID_OUT", paidOutAt: new Date() },
    });

    return res.json({ payout: updated });
  } catch (error) {
    console.error("markPayoutSent error:", error);
    return res.status(500).json({ message: "Failed to mark payout as sent" });
  }
};

// Admin: mark payout as done (seller confirmed)
export const markPayoutDone = async (req: AuthRequest, res: Response) => {
  try {
    const payout = await prisma.payout.findUnique({ where: { id: req.params.id } });
    if (!payout) return res.status(404).json({ message: "Payout not found" });
    if (payout.status !== "SENT") return res.status(400).json({ message: "Payout must be SENT first" });

    const updated = await prisma.payout.update({
      where: { id: payout.id },
      data: { status: "DONE", doneAt: new Date() },
    });

    await prisma.payment.updateMany({
      where: { sellerId: payout.sellerId, status: "PAID_OUT" },
      data: { status: "DONE", doneAt: new Date() },
    });

    return res.json({ payout: updated });
  } catch (error) {
    console.error("markPayoutDone error:", error);
    return res.status(500).json({ message: "Failed to mark payout as done" });
  }
};

// Admin: list all sellers with their balances
export const getAllSellerBalances = async (req: AuthRequest, res: Response) => {
  try {
    const sellers = await prisma.sellerProfile.findMany({
      where: { isActive: true },
      include: {
        _count: { select: { products: true } },
      },
    });

    const balances = await Promise.all(
      sellers.map(async (seller) => {
        const [released, accumulated] = await Promise.all([
          prisma.payment.aggregate({
            where: { sellerId: seller.id, status: "RELEASED" },
            _sum: { amount: true },
          }),
          prisma.payment.aggregate({
            where: { sellerId: seller.id, status: "ACCUMULATED" },
            _sum: { amount: true },
          }),
        ]);
        return {
          seller: {
            id: seller.id,
            storeName: seller.storeName,
            payoneerEmail: seller.payoneerEmail,
            wiseEmail: seller.wiseEmail,
            bankAccount: seller.bankAccount,
          },
          releasedBalance: Number(released._sum.amount ?? 0),
          accumulatedBalance: Number(accumulated._sum.amount ?? 0),
        };
      })
    );

    return res.json({ balances });
  } catch (error) {
    console.error("getAllSellerBalances error:", error);
    return res.status(500).json({ message: "Failed to fetch balances" });
  }
};
