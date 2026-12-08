import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from "vite";

const wasmFileName = "client_sdk_wasm_bg.wasm";
const rootDir = path.dirname(fileURLToPath(import.meta.url));
const wasmSource = path.resolve(
  rootDir,
  "node_modules/@arcanetech/stellar-privacy-pool-zk-sdk/pkg",
  wasmFileName,
);

function isPrivacyWasmRequest(url: string | undefined): boolean {
  const pathname = url?.split("?")[0] ?? "";
  return (
    pathname.endsWith(`/${wasmFileName}`) ||
    pathname.endsWith("/sdk.wasm") ||
    pathname === `/${wasmFileName}`
  );
}

function stellarPrivacyWasm(): Plugin {
  return {
    name: "stellar-privacy-wasm",
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        if (!isPrivacyWasmRequest(req.url)) {
          next();
          return;
        }
        res.setHeader("Content-Type", "application/wasm");
        res.setHeader("Cache-Control", "no-store");
        fs.createReadStream(wasmSource).pipe(res);
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: wasmFileName,
        source: fs.readFileSync(wasmSource),
      });
    },
  };
}

const planEnv = loadEnv(
  process.env.NODE_ENV === "production" ? "production" : "development",
  path.dirname(fileURLToPath(import.meta.url)),
  "",
);
const planApiOrigin = (
  process.env.VITE_PLAN_API_ORIGIN ||
  process.env.PLAN_API_ORIGIN ||
  planEnv.VITE_PLAN_API_ORIGIN ||
  planEnv.PLAN_API_ORIGIN ||
  "http://127.0.0.1:5196"
).replace(/\/$/, "");
process.env.VITE_PLAN_API_ORIGIN = planApiOrigin;

const planApiProxy = {
  "/plans": {
    target: planApiOrigin,
    changeOrigin: true,
  },
  "/health": {
    target: planApiOrigin,
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [stellarPrivacyWasm(), react()],
  define: {
    global: "globalThis",
  },
  assetsInclude: ["**/*.wasm"],
  server: {
    proxy: {
      ...planApiProxy,
      "/arcane-pay": {
        target: "https://arcane-pay.testnet.arcane.finance",
        changeOrigin: true,
        rewrite: (urlPath) => urlPath.replace(/^\/arcane-pay/, "/api"),
      },
    },
  },
  preview: {
    proxy: {
      ...planApiProxy,
      "/arcane-pay": {
        target: "https://arcane-pay.testnet.arcane.finance",
        changeOrigin: true,
        rewrite: (urlPath) => urlPath.replace(/^\/arcane-pay/, "/api"),
      },
    },
  },
  optimizeDeps: {
    include: [
      "buffer",
      "base32.js",
      "@stellar/stellar-sdk",
      "@arcanetech/privacy-sdk-stellar",
      "@arcanetech/stellar-privacy-pool-zk-sdk",
      "circomlibjs",
      "blake2b",
    ],
  },
  resolve: {
    alias: {
      buffer: "buffer",
      "@app": path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "src/app",
      ),
      "@pages": path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "src/pages",
      ),
      "@widgets": path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "src/widgets",
      ),
      "@features": path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "src/features",
      ),
      "@entities": path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "src/entities",
      ),
      "@shared": path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "src/shared",
      ),
    },
    dedupe: [
      "@arcanetech/privacy-sdk-stellar",
      "@arcanetech/stellar-privacy-pool-zk-sdk",
    ],
  },
});
