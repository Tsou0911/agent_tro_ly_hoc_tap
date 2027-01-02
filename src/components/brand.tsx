import Link from "next/link";
import { BookOpen } from "lucide-react";
import { vi } from "@/lib/i18n/vi";

export function Brand() {
  return <Link href="/" className="brand" aria-label={vi.brand.homeLabel}>
    <span className="brand-symbol"><BookOpen size={18}/></span>
    <span>{vi.brand.name}</span>
  </Link>;
}
