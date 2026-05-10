import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.routes";
import productRoutes from "./routes/product.routes";
import cartRoutes from "./routes/cart.routes";
import wishlistRoutes from "./routes/wishlist.routes";
import orderRoutes from "./routes/order.routes";
import sellerRoutes from "./routes/seller.routes";
import messageRoutes from "./routes/message.routes";
import payoutRoutes from "./routes/payout.routes";
import categoryRoutes from "./routes/category.routes";

dotenv.config();

const app = express();

app.use(cors({ origin: process.env.FRONTEND_URL || "*" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/profile", sellerRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/payouts", payoutRoutes);
app.use("/api/categories", categoryRoutes);

app.get("/health", (_req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 4001;
app.listen(PORT, () => {
  console.log(`🛍️  Bazaar API running on http://localhost:${PORT}`);
});
