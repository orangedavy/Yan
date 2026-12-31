import "@fontsource/charis-sil/latin-400.css";
import "@fontsource/charis-sil/latin-ext-400.css";
import "@fontsource/charis-sil/extra-400.css";
import "virtual:yan-fonts";
import "./styles.css";
import { nativeFontStack } from "virtual:yan-packs";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

document.documentElement.style.setProperty("--font-native-packs", nativeFontStack || "serif");

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
