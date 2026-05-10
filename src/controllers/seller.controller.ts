import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { supabase } from "../lib/supabase";
import { AuthRequest } from "../middleware/auth";
import slugify from "slugify";

const BUCKET = process.env.SUPABASE_BUCKET || "bazaar-products";

const makeStoreSlug = async (name: string): Promise<string> => {
  const base = slugify(name, { lower: true, strict: true });
  let slug = base;
  let i = 1;
  while (await prisma.sellerProfile.findUnique({ where: { storeSlug: slug } })) {
    slug = `${base}-${i++}`;
  }
  return slug;
};

export const setupSellerProfile = async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.sellerProfile.findUnique({ where: { userId: req.userId } });
    if (existing) return res.status(409).json({ message: "Seller profile already exists" });

    const { storeName, storeDescription, phone, city, country } = req.body;
    if (!storeName) return res.status(400).json({ message: "storeName required" });

    // Ensure user role is SELLER
    await prisma.user.update({ where: { id: req.userId }, data: { role: "SELLER" } });

    const storeSlug = await makeStoreSlug(storeName);

    const files = req.files as { [field: string]: Express.Multer.File[] } | undefined;
    let logoUrl: string | undefined;
    let bannerUrl: string | undefined;

    const uploadFile = async (file: Express.Multer.File, folder: string) => {
      const filePath = `stores/${req.userId}/${folder}/${Date.now()}-${file.originalname}`;
      const { error } = await supabase.storage.from(BUCKET).upload(filePath, file.buffer, { contentType: file.mimetype });
      if (error) throw error;
      return `${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${filePath}`;
    };

    if (files?.logo?.[0]) logoUrl = await uploadFile(files.logo[0], "logo");
    if (files?.banner?.[0]) bannerUrl = await uploadFile(files.banner[0], "banner");

    const profile = await prisma.sellerProfile.create({
      data: {
        userId: req.userId!,
        storeName,
        storeSlug,
        storeDescription: storeDescription || null,
        phone: phone || null,
        city: city || null,
        country: country || "Nepal",
        logoUrl: logoUrl || null,
        bannerUrl: bannerUrl || null,
      },
    });

    return res.status(201).json({ profile });
  } catch (error) {
    console.error("setupSellerProfile error:", error);
    return res.status(500).json({ message: "Failed to create seller profile" });
  }
};

export const getSellerProfile = async (req: AuthRequest, res: Response) => {
  try {
    const profile = await prisma.sellerProfile.findUnique({ where: { userId: req.userId } });
    if (!profile) return res.status(404).json({ message: "Seller profile not found" });
    return res.json({ profile });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch profile" });
  }
};

export const updateSellerProfile = async (req: AuthRequest, res: Response) => {
  try {
    const profile = await prisma.sellerProfile.findUnique({ where: { userId: req.userId } });
    if (!profile) return res.status(404).json({ message: "Seller profile not found" });

    const { storeName, storeDescription, phone, city, country, payoneerEmail, wiseEmail, bankName, bankAccount, bankSwiftCode } = req.body;

    const files = req.files as { [field: string]: Express.Multer.File[] } | undefined;
    let logoUrl = profile.logoUrl;
    let bannerUrl = profile.bannerUrl;

    const uploadFile = async (file: Express.Multer.File, folder: string) => {
      const filePath = `stores/${req.userId}/${folder}/${Date.now()}-${file.originalname}`;
      const { error } = await supabase.storage.from(BUCKET).upload(filePath, file.buffer, { contentType: file.mimetype });
      if (error) throw error;
      return `${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${filePath}`;
    };

    if (files?.logo?.[0]) logoUrl = await uploadFile(files.logo[0], "logo");
    if (files?.banner?.[0]) bannerUrl = await uploadFile(files.banner[0], "banner");

    const updated = await prisma.sellerProfile.update({
      where: { userId: req.userId },
      data: {
        ...(storeName && { storeName }),
        ...(storeDescription !== undefined && { storeDescription }),
        ...(phone !== undefined && { phone }),
        ...(city !== undefined && { city }),
        ...(country && { country }),
        ...(payoneerEmail !== undefined && { payoneerEmail }),
        ...(wiseEmail !== undefined && { wiseEmail }),
        ...(bankName !== undefined && { bankName }),
        ...(bankAccount !== undefined && { bankAccount }),
        ...(bankSwiftCode !== undefined && { bankSwiftCode }),
        logoUrl,
        bannerUrl,
      },
    });

    return res.json({ profile: updated });
  } catch (error) {
    console.error("updateSellerProfile error:", error);
    return res.status(500).json({ message: "Failed to update profile" });
  }
};

export const getStoreBySlug = async (req: Request, res: Response) => {
  try {
    const profile = await prisma.sellerProfile.findUnique({
      where: { storeSlug: req.params.slug, isActive: true },
      include: {
        products: {
          where: { isActive: true },
          include: {
            images: { where: { isPrimary: true }, select: { url: true } },
            category: { select: { name: true } },
          },
          take: 20,
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!profile) return res.status(404).json({ message: "Store not found" });

    return res.json({ store: profile });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch store" });
  }
};

export const getSellerDashboard = async (req: AuthRequest, res: Response) => {
  try {
    const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.userId } });
    if (!seller) return res.status(404).json({ message: "Seller profile not found" });

    const [totalProducts, pendingOrders, releasedPayments, totalRevenue] = await Promise.all([
      prisma.product.count({ where: { sellerId: seller.id, isActive: true } }),
      prisma.orderItem.count({ where: { sellerId: seller.id, status: "PENDING" } }),
      prisma.payment.aggregate({
        where: { sellerId: seller.id, status: "RELEASED" },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { sellerId: seller.id, status: { in: ["RELEASED", "ACCUMULATED", "PAID_OUT", "DONE"] } },
        _sum: { amount: true },
      }),
    ]);

    return res.json({
      dashboard: {
        totalProducts,
        pendingOrders,
        releasedBalance: releasedPayments._sum.amount ?? 0,
        totalRevenue: totalRevenue._sum.amount ?? 0,
      },
    });
  } catch (error) {
    console.error("getSellerDashboard error:", error);
    return res.status(500).json({ message: "Failed to fetch dashboard" });
  }
};

export const setupBuyerProfile = async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (existing) return res.status(409).json({ message: "Buyer profile already exists" });

    const { firstName, lastName, phone } = req.body;
    if (!firstName || !lastName) return res.status(400).json({ message: "firstName and lastName required" });

    const profile = await prisma.buyerProfile.create({
      data: { userId: req.userId!, firstName, lastName, phone: phone || null },
    });

    return res.status(201).json({ profile });
  } catch (error) {
    console.error("setupBuyerProfile error:", error);
    return res.status(500).json({ message: "Failed to create buyer profile" });
  }
};

export const getBuyerProfile = async (req: AuthRequest, res: Response) => {
  try {
    const profile = await prisma.buyerProfile.findUnique({
      where: { userId: req.userId },
      include: { shippingAddresses: true },
    });
    if (!profile) return res.status(404).json({ message: "Buyer profile not found" });
    return res.json({ profile });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch profile" });
  }
};

export const upsertShippingAddress = async (req: AuthRequest, res: Response) => {
  try {
    const buyer = await prisma.buyerProfile.findUnique({ where: { userId: req.userId } });
    if (!buyer) return res.status(404).json({ message: "Buyer profile not found" });

    const { fullName, phone, street, suburb, state, postcode, country, label, isDefault } = req.body;

    if (isDefault) {
      await prisma.shippingAddress.updateMany({
        where: { buyerId: buyer.id },
        data: { isDefault: false },
      });
    }

    const address = await prisma.shippingAddress.create({
      data: { buyerId: buyer.id, fullName, phone, street, suburb, state, postcode, country: country || "Australia", label: label || null, isDefault: Boolean(isDefault) },
    });

    return res.status(201).json({ address });
  } catch (error) {
    console.error("upsertShippingAddress error:", error);
    return res.status(500).json({ message: "Failed to save address" });
  }
};
