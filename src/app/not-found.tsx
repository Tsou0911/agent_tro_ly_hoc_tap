import Link from "next/link";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";

export default async function NotFound() {
  return withRequestLocale(async () => <main className="mx-auto max-w-lg space-y-5 p-8"><h1 className="text-2xl">{vi.api.notFound}</h1><Button asChild><Link href="/">{vi.commonUi.home}</Link></Button></main>);
}
