declare module "pdf-parse/lib/pdf-parse.js" {
  type PdfTextItem = { str: string; transform: number[]; width?: number };
  type PdfPage = { pageNumber: number; getTextContent: (options?: object) => Promise<{ items: PdfTextItem[] }> };
  const parse: (data: Uint8Array, options?: { pagerender?: (page: PdfPage) => Promise<string> }) => Promise<{ text: string }>;
  export default parse;
}
