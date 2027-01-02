import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // New in eslint-plugin-react-hooks 7 (React Compiler, not used here); existing components still need rework for them (AUD-07).
    rules: { "react-hooks/set-state-in-effect": "off", "react-hooks/purity": "off", "react-hooks/immutability": "off" },
  },
  globalIgnores([".next/**", "next-env.d.ts"]),
]);
