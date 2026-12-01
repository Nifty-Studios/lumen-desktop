/// <reference types="vite/client" />

// pdfmake's standard font metrics (Times, Courier) ship without types.
declare module "pdfmake/build/standard-fonts/*" {
  const fontContainer: unknown;
  export default fontContainer;
}
