import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const getCategories = async (_req: Request, res: Response) => {
  try {
    const categories = await prisma.category.findMany({
      where: { parentId: null },
      include: { children: true },
      orderBy: { name: "asc" },
    });
    return res.json({ categories });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch categories" });
  }
};
