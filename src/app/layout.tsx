import type { Metadata } from "next";
import "./globals.css";
import "./account.css";
import { vi } from "@/lib/i18n/vi";

export const metadata: Metadata = {
  title: {default: vi.metadata.title, template: vi.metadata.titleTemplate},
  description: vi.metadata.description
};
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="vi"><body>{children}</body></html>;
}
