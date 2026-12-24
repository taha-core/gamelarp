/** Made by scripts/split-catalog.ts. */
declare module "virtual:game-details" {
  const files: (() => Promise<{ default: Record<string, Partial<import("./catalog").Game>> }>)[];
  export default files;
}
