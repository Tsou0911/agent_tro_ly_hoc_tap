declare module "pdf-parse/lib/pdf-parse.js" {
  type PdfTextItem = { str: string; transform: number[] };
  type PdfPage = { pageNumber: number; getTextContent: (options?: object) => Promise<{ items: PdfTextItem[] }> };
  const parse: (buffer: Buffer, options?: { pagerender?: (page: PdfPage) => Promise<string> }) => Promise<{ text: string }>;
  export default parse;
}
