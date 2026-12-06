import { defineConfig } from "drizzle-kit";

/** `npm run db:generate` writes a new SQL migration from changes to src/db/schema.ts. Review it before committing. */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./migrations",
  strict: true,
});
