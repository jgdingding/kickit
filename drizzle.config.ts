import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// `drizzle-kit generate` only needs the schema. `drizzle-kit studio` / `push`
// use DIRECT_URL (preferred for DDL) or DATABASE_URL.
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || "postgres://localhost:5432/postgres",
  },
});
