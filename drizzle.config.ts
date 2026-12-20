import { defineConfig } from 'drizzle-kit'

/** Generates SQL migrations from the schema: `npm run db:generate -- --name <change>`. */
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/infrastructure/persistence/schema.ts',
  out: './src/infrastructure/persistence/migrations',
})
