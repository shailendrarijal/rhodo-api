import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { supabase } from "../lib/supabase";

export const syncUser = async (req: Request, res: Response) => {
  try {
    const token = req.headers.authorization?.replace("Bearer ", "");
    if (!token) return res.status(401).json({ message: "Unauthorized" });

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return res.status(401).json({ message: "Invalid token" });

    const { role } = req.body;
    const validRole = ["BUYER", "SELLER"].includes(role) ? role : "BUYER";

    let user = await prisma.user.findUnique({ where: { id: data.user.id } });

    if (!user) {
      user = await prisma.user.create({
        data: {
          id: data.user.id,
          email: data.user.email!,
          role: validRole,
        },
      });
    }

    return res.json({ user });
  } catch (error) {
    console.error("syncUser error:", error);
    return res.status(500).json({ message: "Failed to sync user" });
  }
};

export const getMe = async (req: Request, res: Response) => {
  try {
    const token = req.headers.authorization?.replace("Bearer ", "");
    if (!token) return res.status(401).json({ message: "Unauthorized" });

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return res.status(401).json({ message: "Invalid token" });

    const user = await prisma.user.findUnique({
      where: { id: data.user.id },
      include: {
        buyerProfile: true,
        sellerProfile: {
          select: {
            id: true,
            storeName: true,
            storeSlug: true,
            logoUrl: true,
            isVerified: true,
            isActive: true,
          },
        },
      },
    });

    if (!user) return res.status(404).json({ message: "User not found" });

    return res.json({ user });
  } catch (error) {
    console.error("getMe error:", error);
    return res.status(500).json({ message: "Failed to fetch user" });
  }
};
