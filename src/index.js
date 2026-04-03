const express = require("express");
const productRoutes = require("./routes");

const app = express();

app.use(express.json());

// Health check
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// Products resource
app.use("/products", productRoutes);

// 404 fallback
app.use((_req, res) => {
  res.status(404).json({ error: "not_found", message: "Route not found." });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error("[unhandled]", err);
  res.status(500).json({ error: "internal_error", message: "An unexpected error occurred." });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`  Products API listening on port ${PORT}`);
});

module.exports = app;
