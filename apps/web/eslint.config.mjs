import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "next-env.d.ts", "src/lib/api/schema.d.ts"] },
  ...nextVitals,
  ...nextTs,
];

export default config;
