import { Request, Response, NextFunction } from "express";
import { supabase } from "../lib/supabase";
import { prisma } from "../lib/prisma";

export interface AuthRequest extends Request {
  userId?: string;
  userRole?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const token = req.headers.authorization?.replace("Bearer ", "");

  if (!token) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    return res.status(401).json({ message: "Invalid token" });
  }

  const user = await prisma.user.findUnique({
    where: { id: data.user.id },
    select: { id: true, role: true },
  });

  if (!user) {
    return res.status(401).json({ message: "User not found" });
  }

  req.userId = user.id;
  req.userRole = user.role;
  next();
};

export const requireSeller = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await requireAuth(req, res, () => {
    if (req.userRole !== "SELLER" && req.userRole !== "ADMIN") {
      return res.status(403).json({ message: "Seller access required" });
    }
    next();
  });
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await requireAuth(req, res, () => {
    if (req.userRole !== "ADMIN") {
      return res.status(403).json({ message: "Admin access required" });
    }
    next();
  });
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const token = req.headers.authorization?.replace("Bearer ", "");

  if (!token) return next();

  const { data } = await supabase.auth.getUser(token);
  if (data.user) {
    req.userId = data.user.id;
  }
  next();
};
