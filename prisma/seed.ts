import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const categories = [
    { name: "Thangka & Wall Art", slug: "thangka-wall-art" },
    { name: "Home Decor", slug: "home-decor" },
    { name: "Clothing & Textile", slug: "clothing-textile" },
    { name: "Jewellery", slug: "jewellery" },
    { name: "Books", slug: "books" },
    { name: "Bedding", slug: "bedding" },
    { name: "Handicrafts", slug: "handicrafts" },
    { name: "Pashmina & Wool", slug: "pashmina-wool" },
    { name: "Statues & Figurines", slug: "statues-figurines" },
    { name: "Singing Bowls", slug: "singing-bowls" },
    { name: "Spices & Food", slug: "spices-food" },
    { name: "Bags & Accessories", slug: "bags-accessories" },
  ];

  for (const cat of categories) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      create: cat,
      update: {},
    });
  }

  console.log("✅ Categories seeded");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
