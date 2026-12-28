declare module "pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js" {
  type PdfTextItem = { str: string; transform: number[]; width?: number };
  type PdfPage = { getTextContent: (options?: object) => Promise<{ items: PdfTextItem[] }> };
  type PdfDocument = { numPages: number; getPage: (number: number) => Promise<PdfPage>; destroy: () => Promise<void> };
  const pdfjs: { disableWorker: boolean; getDocument: (data: Uint8Array) => PromiseLike<PdfDocument> };
  export default pdfjs;
}
