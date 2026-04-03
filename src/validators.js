const { z } = require("zod");

// Helper: up to 2 decimal places
const baseCostSchema = z
  .number({ invalid_type_error: "baseCost must be a number" })
  .nonnegative("baseCost must be >= 0")
  .refine(
    (val) => /^\d+(\.\d{1,2})?$/.test(String(val)),
    "baseCost may have at most 2 decimal places"
  );

const skuSchema = z
  .string()
  .min(3, "sku must be at least 3 characters")
  .max(32, "sku must be at most 32 characters")
  .regex(/^[a-zA-Z0-9_-]+$/, "sku may only contain letters, numbers, _ or -");

const currencySchema = z
  .string()
  .length(3, "currency must be exactly 3 characters")
  .regex(/^[A-Z]{3}$/, "currency must be 3 uppercase letters");

const tagItemSchema = z
  .string()
  .min(1, "each tag must be at least 1 character")
  .max(20, "each tag must be at most 20 characters");

const tagsSchema = z
  .array(tagItemSchema)
  .max(10, "tags may have at most 10 items");

// POST /products — all fields required
const createProductSchema = z.object({
  sku: skuSchema,
  name: z
    .string()
    .min(1, "name must be at least 1 character")
    .max(120, "name must be at most 120 characters"),
  baseCost: baseCostSchema,
  currency: currencySchema,
  tags: tagsSchema.default([]),
});

// PATCH /products/:id — all optional, at least one required
const updateProductSchema = z
  .object({
    sku: skuSchema.optional(),
    name: z.string().min(1).max(120).optional(),
    baseCost: baseCostSchema.optional(),
    currency: currencySchema.optional(),
    tags: tagsSchema.optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided"
  );

// GET /products query params
const listQuerySchema = z.object({
  limit: z
    .string()
    .optional()
    .transform((v) => (v !== undefined ? parseInt(v, 10) : 20))
    .pipe(
      z
        .number()
        .int()
        .min(1, "limit must be at least 1")
        .max(100, "limit must be at most 100")
    ),
  offset: z
    .string()
    .optional()
    .transform((v) => (v !== undefined ? parseInt(v, 10) : 0))
    .pipe(z.number().int().nonnegative("offset must be >= 0")),
  q: z
    .string()
    .min(1, "q must be at least 1 character")
    .max(64, "q must be at most 64 characters")
    .optional(),
});

module.exports = {
  createProductSchema,
  updateProductSchema,
  listQuerySchema,
};
