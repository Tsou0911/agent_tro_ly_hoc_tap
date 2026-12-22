import type { Metadata } from "next";
import "./globals.css";
import "./account.css";
import { vi } from "@/lib/i18n/vi";
import { LOCALE_META } from "@/lib/i18n/locales";
import { getServerLocale, withRequestLocale } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/client";

export async function generateMetadata(): Promise<Metadata> {
  return withRequestLocale(async () => ({
    title: { default: vi.metadata.title, template: vi.metadata.titleTemplate },
    description: vi.metadata.description,
  }));
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getServerLocale();
  const initScript = `window.__LC_LOCALE__=${JSON.stringify(locale)};`;
  return (
    <html lang={LOCALE_META[locale].htmlLang}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: initScript }} />
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
