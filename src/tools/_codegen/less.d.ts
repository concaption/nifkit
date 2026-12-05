// less ships its browser build without types; only what less-to-css uses.
declare module "less/dist/less.js" {
  const less: {
    render(input: string, options?: Record<string, unknown>): Promise<{ css: string; imports: string[] }>;
    version: number[];
  };
  export default less;
}
