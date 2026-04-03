const express = require("express");
const { PrismaClient, Prisma } = require("@prisma/client");
const pRetry = require("p-retry");
const {
  createProductSchema,
  updateProductSchema,
  listQuerySchema,
} = require("./validators");
const { getFinalPrice } = require("./pricing");

const router = express.Router();
const prisma = new PrismaClient();

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatProduct(product) {
  return {
    ...product,
    baseCost: parseFloat(product.baseCost),
  };
}

function isUniqueConstraintError(err) {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

function isNotFoundError(err) {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025"
  );
}

// POST 

router.post("/", async (req, res) => {

  const parsed = createProductSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "validation_error",
      details: parsed.error.flatten(),
    });
  }

  const data = parsed.data;

 
  let product;
  try {
    product = await prisma.product.create({
      data: {
        sku: data.sku,
        name: data.name,
        baseCost: data.baseCost,
        currency: data.currency,
        tags: data.tags,
      },
    });
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return res.status(409).json({ error: "sku_conflict", message: "A product with this SKU already exists." });
    }
    throw err;
  }

  // 3. Compute final_price
  let final_price;
  try {
    final_price = await getFinalPrice(product.baseCost);
  } catch (err) {
   
    await prisma.product.delete({ where: { id: product.id } }).catch(() => {});
    return res.status(502).json({ error: "pricing_unavailable", message: "Pricing service is unavailable after multiple retries." });
  }

  return res.status(201).json({ ...formatProduct(product), final_price });
});

// GET 

router.get("/", async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: "validation_error",
      details: parsed.error.flatten(),
    });
  }

  const { limit, offset, q } = parsed.data;

  const where = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
        ],
      }
    : {};

  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      skip: offset,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return res.status(200).json({
    total,
    limit,
    offset,
    data: products.map(formatProduct),
  });
});

// GET /products/:id 
router.get("/:id", async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
  });

  if (!product) {
    return res.status(404).json({ error: "not_found", message: "Product not found." });
  }

  let final_price;
  try {
    final_price = await getFinalPrice(product.baseCost);
  } catch (err) {
    return res.status(502).json({ error: "pricing_unavailable", message: "Pricing service is unavailable after multiple retries." });
  }

  return res.status(200).json({ ...formatProduct(product), final_price });
});

// PATCH /products/:id 

router.patch("/:id", async (req, res) => {
  const parsed = updateProductSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "validation_error",
      details: parsed.error.flatten(),
    });
  }

  let product;
  try {
    product = await prisma.product.update({
      where: { id: req.params.id },
      data: parsed.data,
    });
  } catch (err) {
    if (isNotFoundError(err)) {
      return res.status(404).json({ error: "not_found", message: "Product not found." });
    }
    if (isUniqueConstraintError(err)) {
      return res.status(409).json({ error: "sku_conflict", message: "A product with this SKU already exists." });
    }
    throw err;
  }

  let final_price;
  try {
    final_price = await getFinalPrice(product.baseCost);
  } catch (err) {
    return res.status(502).json({ error: "pricing_unavailable", message: "Pricing service is unavailable after multiple retries." });
  }

  return res.status(200).json({ ...formatProduct(product), final_price });
});

// DELETE /products/:id
router.delete("/:id", async (req, res) => {
  try {
    await prisma.product.delete({ where: { id: req.params.id } });
  } catch (err) {
    if (isNotFoundError(err)) {
      return res.status(404).json({ error: "not_found", message: "Product not found." });
    }
    throw err;
  }

  return res.status(204).send();
});

module.exports = router;
