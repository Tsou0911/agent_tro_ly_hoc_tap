import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// Same "@/" alias as tsconfig paths, so route modules load in tests without a vi.mock per import.
// .claude/** holds agent worktrees (full repo copies) that must not run twice.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { exclude: [...configDefaults.exclude, ".claude/**"] },
});
