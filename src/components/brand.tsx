import Link from "next/link";
import { BookOpen } from "lucide-react";
import { vi } from "@/lib/i18n/vi";

export function Brand() {
  return <Link href="/" className="brand" aria-label={vi.brand.homeLabel}>
    <span className="brand-symbol"><BookOpen size={21} strokeWidth={2.1}/></span>
    <span>Lingua<span className="brand-light">Companion</span></span>
  </Link>;
}
