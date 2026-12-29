import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// "@/…" as in tsconfig.json, for tests of files under app/
export default defineConfig({ resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } } });
