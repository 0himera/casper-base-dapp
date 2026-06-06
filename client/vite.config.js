import { defineConfig } from "vite";

export default defineConfig({
  define: {
    global: "window",
    "process.env": {}
  },
  server: {
    proxy: {
      "/rpc": {
        target: "https://node.testnet.casper.network",
        changeOrigin: true,
        secure: false
      }
    }
  }
});
