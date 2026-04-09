# Resilient Products API with Retry & Pricing Simulation

A REST API to manage Products built with **Express**, **Prisma** (PostgreSQL), **Zod** validation, and **p-retry** for resilient pricing lookups.

---

## How to Run

**Single command:**

```bash
docker compose up --build
```

This will:
1. Start a PostgreSQL 16 container
2. Build the API image
3. Run `prisma migrate deploy` automatically (creates the `Product` table)
4. Start the API on **http://localhost:3000**

To stop and clean up:

```bash
docker compose down -v
```

---

## API Endpoints

### Health check

```bash
curl http://localhost:3000/health
```

---

### Create a product — `POST /products`

```bash
curl -s -X POST http://localhost:3000/products \
  -H "Content-Type: application/json" \
  -d '{
    "sku": "WIDGET-001",
    "name": "Blue Widget",
    "baseCost": 19.99,
    "currency": "USD",
    "tags": ["blue", "widget", "sale"]
  }' | jq
```

**Success (201):**
```json
{
  "id": "a1b2c3d4-...",
  "sku": "WIDGET-001",
  "name": "Blue Widget",
  "baseCost": 19.99,
  "currency": "USD",
  "tags": ["blue", "widget", "sale"],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z",
  "final_price": 26.39
}
```

**Duplicate SKU (409):**
```json
{ "error": "sku_conflict", "message": "A product with this SKU already exists." }
```

**Validation error (400):**
```json
{ "error": "validation_error", "details": { ... } }
```

---

### Get one product — `GET /products/:id`

```bash
curl -s http://localhost:3000/products/<id> | jq
```

Returns the product with `final_price`. `404` if not found.

---

### List products — `GET /products`

```bash
# Default (limit=20, offset=0)
curl -s "http://localhost:3000/products" | jq

# With pagination
curl -s "http://localhost:3000/products?limit=5&offset=0" | jq

# With search
curl -s "http://localhost:3000/products?q=widget&limit=10&offset=0" | jq
```

**Response:**
```json
{
  "total": 42,
  "limit": 10,
  "offset": 0,
  "data": [ ... ]
}
```

> `final_price` is **not** included on list responses.

---

### Update a product — `PATCH /products/:id`

```bash
curl -s -X PATCH http://localhost:3000/products/<id> \
  -H "Content-Type: application/json" \
  -d '{ "name": "Red Widget", "baseCost": 24.99 }' | jq
```

At least one field must be provided. Returns updated product with `final_price`.

---

### Delete a product — `DELETE /products/:id`

```bash
curl -s -X DELETE http://localhost:3000/products/<id> -o /dev/null -w "%{http_code}"
# → 204
```

---

## Pricing Logic & Flakiness Simulation

### Random number → failure/success mapping

1. A request is made to `randomnumberapi.com` to generate a random integer between **0 and 100**.
2. **If the number is < 40** → treated as a pricing service failure (simulates a 503 response). This gives approximately a **40% failure rate**.
3. **If the number is ≥ 40** → pricing succeeds with `markup = 1.1` and `taxRate = 0.2`.
4. A small delay of `(randomNumber / 10) ms` is added to simulate variable network latency.

**Formula:**
```
final_price = baseCost × 1.1 × (1 + 0.2)
            = baseCost × 1.32
```

### Retry behaviour (p-retry)

| Parameter | Value |
|-----------|-------|
| Max attempts | 5 (1 initial + 4 retries) |
| Base delay | 200 ms |
| Max delay | 2 000 ms |
| Backoff factor | 2× (exponential) |
| Jitter | Full random jitter (`delay × random(0,1)`) |
| Retriable codes | 429, 5xx, timeout (AbortError after 1.5s) |
| Non-retriable | Other 4xx errors |

If all 5 attempts fail → `502 pricing_unavailable`.

---

## Trade-offs & Notes

- **Rollback on POST failure**: If the product is created in the DB but pricing fails after all retries, the product is deleted so the client can safely retry without hitting a SKU conflict.
- **No auth**: The API has no authentication — acceptable for an interview assignment.
- **p-retry version**: v5 is used (ESM-compatible, `require`-friendly via CommonJS interop). The retry config uses both `p-retry`'s built-in `randomize: true` option and full jitter in the `onFailedAttempt` delay computation.
- **randomnumberapi.com dependency**: If this external service is down, the pricing check will time out after 1.5 s and be retried accordingly.
- **Decimal precision**: `baseCost` is stored as `DECIMAL(12,2)` in Postgres; `final_price` is rounded to 2 decimal places before returning.
