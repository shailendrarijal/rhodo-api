import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { supabase } from "../lib/supabase";
import { AuthRequest } from "../middleware/auth";
import slugify from "slugify";

const BUCKET = process.env.SUPABASE_BUCKET || "bazaar-products";

const makeSlug = async (name: string): Promise<string> => {
  const base = slugify(name, { lower: true, strict: true });
  let slug = base;
  let i = 1;
  while (await prisma.product.findUnique({ where: { slug } })) {
    slug = `${base}-${i++}`;
  }
  return slug;
};

export const getProducts = async (req: Request, res: Response) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Number(req.query.limit) || 24, 100);
    const skip = (page - 1) * limit;

    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
    const sellerId = req.query.sellerId as string | undefined;
    const search = typeof req.query.search === "string" && req.query.search.trim()
      ? req.query.search.trim()
      : undefined;
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const sort = String(req.query.sort || "latest");

    const where: any = { isActive: true, AND: [] };

    if (categoryId) where.AND.push({ categoryId });
    if (sellerId) where.AND.push({ sellerId });
    if (search) {
      where.AND.push({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    if (minPrice !== undefined) where.AND.push({ price: { gte: minPrice } });
    if (maxPrice !== undefined) where.AND.push({ price: { lte: maxPrice } });

    if (where.AND.length === 0) delete where.AND;

    const orderBy: any =
      sort === "price_asc" ? { price: "asc" }
      : sort === "price_desc" ? { price: "desc" }
      : sort === "name" ? { name: "asc" }
      : { createdAt: "desc" };

    const [total, products] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        take: limit,
        skip,
        orderBy,
        include: {
          images: { where: { isPrimary: true }, select: { url: true } },
          category: { select: { name: true, slug: true } },
          seller: { select: { storeName: true, storeSlug: true } },
        },
      }),
    ]);

    return res.json({
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        shortDescription: p.shortDescription,
        price: p.price,
        currency: p.currency,
        stock: p.stock,
        imageUrl: p.images[0]?.url ?? null,
        category: p.category,
        seller: p.seller,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getProducts error:", error);
    return res.status(500).json({ message: "Failed to fetch products" });
  }
};

export const getProductBySlug = async (req: Request, res: Response) => {
  try {
    const product = await prisma.product.findUnique({
      where: { slug: req.params.slug, isActive: true },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        category: true,
        seller: {
          select: {
            id: true,
            storeName: true,
            storeSlug: true,
            logoUrl: true,
            storeDescription: true,
            city: true,
            country: true,
            isVerified: true,
          },
        },
      },
    });

    if (!product) return res.status(404).json({ message: "Product not found" });

    return res.json({ product });
  } catch (error) {
    console.error("getProductBySlug error:", error);
    return res.status(500).json({ message: "Failed to fetch product" });
  }
};

export const createProduct = async (req: AuthRequest, res: Response) => {
  try {
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { userId: req.userId },
    });
    if (!sellerProfile) {
      return res.status(403).json({ message: "Seller profile required" });
    }

    const {
      name,
      description,
      shortDescription,
      price,
      categoryId,
      stock,
      weight,
    } = req.body;

    if (!name || !description || !shortDescription || !price || !categoryId) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const slug = await makeSlug(name);

    const product = await prisma.product.create({
      data: {
        sellerId: sellerProfile.id,
        categoryId: Number(categoryId),
        name,
        slug,
        description,
        shortDescription,
        price: Number(price),
        stock: Number(stock) || 0,
        weight: weight ? Number(weight) : null,
      },
    });

    const files = req.files as Express.Multer.File[] | undefined;
    if (files?.length) {
      const imageRecords = await Promise.all(
        files.map(async (file, index) => {
          const filePath = `products/${product.id}/${Date.now()}-${file.originalname}`;
          const { error } = await supabase.storage
            .from(BUCKET)
            .upload(filePath, file.buffer, { contentType: file.mimetype });
          if (error) throw error;
          const url = `${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${filePath}`;
          return {
            productId: product.id,
            url,
            fileName: file.originalname,
            isPrimary: index === 0,
            sortOrder: index,
          };
        })
      );
      await prisma.productImage.createMany({ data: imageRecords });
    }

    return res.status(201).json({ product });
  } catch (error) {
    console.error("createProduct error:", error);
    return res.status(500).json({ message: "Failed to create product" });
  }
};

export const updateProduct = async (req: AuthRequest, res: Response) => {
  try {
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { userId: req.userId },
    });
    if (!sellerProfile) return res.status(403).json({ message: "Forbidden" });

    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
    });
    if (!product || product.sellerId !== sellerProfile.id) {
      return res.status(404).json({ message: "Product not found" });
    }

    const { name, description, shortDescription, price, categoryId, stock, weight, isActive } = req.body;

    const updated = await prisma.product.update({
      where: { id: product.id },
      data: {
        ...(name && { name }),
        ...(description && { description }),
        ...(shortDescription && { shortDescription }),
        ...(price !== undefined && { price: Number(price) }),
        ...(categoryId && { categoryId: Number(categoryId) }),
        ...(stock !== undefined && { stock: Number(stock) }),
        ...(weight !== undefined && { weight: weight ? Number(weight) : null }),
        ...(isActive !== undefined && { isActive: isActive === "true" || isActive === true }),
      },
    });

    return res.json({ product: updated });
  } catch (error) {
    console.error("updateProduct error:", error);
    return res.status(500).json({ message: "Failed to update product" });
  }
};

export const deleteProduct = async (req: AuthRequest, res: Response) => {
  try {
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { userId: req.userId },
    });
    if (!sellerProfile) return res.status(403).json({ message: "Forbidden" });

    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product || product.sellerId !== sellerProfile.id) {
      return res.status(404).json({ message: "Product not found" });
    }

    await prisma.product.update({ where: { id: product.id }, data: { isActive: false } });

    return res.json({ message: "Product deactivated" });
  } catch (error) {
    console.error("deleteProduct error:", error);
    return res.status(500).json({ message: "Failed to delete product" });
  }
};

export const getSellerProducts = async (req: AuthRequest, res: Response) => {
  try {
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { userId: req.userId },
    });
    if (!sellerProfile) return res.status(403).json({ message: "Seller profile required" });

    const products = await prisma.product.findMany({
      where: { sellerId: sellerProfile.id },
      include: {
        images: { where: { isPrimary: true }, select: { url: true } },
        category: { select: { name: true } },
        _count: { select: { orderItems: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json({ products });
  } catch (error) {
    console.error("getSellerProducts error:", error);
    return res.status(500).json({ message: "Failed to fetch products" });
  }
};
