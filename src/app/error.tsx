"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
export default function ErrorPage({reset}:{error:Error;reset:()=>void}) {
  return <main className="mx-auto max-w-lg space-y-5 p-8"><h1 className="text-2xl">{vi.commonUi.pageUnavailable}</h1><p>{vi.commonUi.checkConnection}</p><div className="flex gap-3"><Button onClick={reset}>{vi.commonUi.retry}</Button><Button variant="outline" asChild><Link href="/">{vi.commonUi.home}</Link></Button></div></main>;
}
