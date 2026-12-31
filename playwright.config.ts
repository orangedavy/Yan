import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}/`,
    serviceWorkers: "allow",
  },
  projects: [{ name: "android-chrome", use: { ...devices["Pixel 7"] } }],
  webServer: {
    // The stub fixture pack proves the shell renders any pack (PRD §8 stub-pack test).
    command: `YAN_PACKS_CONFIG=packs/build.fixtures.json npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
