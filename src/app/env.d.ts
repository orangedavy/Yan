/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare module "virtual:yan-packs" {
  export interface PackIndexItem {
    id: string;
    languageName: string;
    nativeName: string;
    speechLang: string;
    scriptDirection: "ltr" | "rtl";
    path: string;
  }
  export const packs: PackIndexItem[];
  /** Validated TripBundle objects; typed at the import site (ambient modules cannot import types). */
  export const bundles: unknown[];
  /** CSS font-family list for native script, from packs/build.json. */
  export const nativeFontStack: string;
}

declare module "virtual:yan-fonts" {}
