import Link from "next/link";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";
import { LanguageSwitcher } from "@/lib/i18n/client";

export default async function Home() {
  return withRequestLocale(async () => {
    const t = vi.home;
    const week = [
      { when: t.weekStart, title: t.plan, description: t.planDescription },
      { when: t.weekDays, title: t.practice, description: t.practiceDescription },
      { when: t.weekEnd, title: t.reflect, description: t.reflectDescription },
    ];
    const roles = [
      { role: "student", heading: t.studentHeading, description: t.studentDescription, action: t.studentAccount },
      { role: "teacher", heading: t.teacherHeading, description: t.teacherDescription, action: t.teacherAccount },
    ];

    return <div className="home">
      <header className="site-header"><div className="bar"><Brand/>
        <div className="flex items-center gap-2">
          <LanguageSwitcher compact/>
          <Button asChild size="sm" variant="outline"><Link href="/login">{t.login}</Link></Button>
        </div>
      </div></header>
      <main className="wrap">
        <section className="hero">
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
          <div className="hero-actions">
            <Button asChild><Link href="/register">{t.createAccount}</Link></Button>
            <Button asChild variant="outline"><Link href="/login">{t.enterClass}</Link></Button>
          </div>
        </section>
        <section>
          <h2>{t.classHeading}</h2>
          <div className="role-grid">{roles.map(({ role, heading, description, action }) => <article key={role}>
            <h3>{heading}</h3><p>{description}</p><Link href={"/register?role=" + role}>{action}</Link>
          </article>)}</div>
        </section>
        <section>
          <h2>{t.weekHeading}</h2>
          <ol className="week">{week.map(({ when, title, description }) => <li key={when}>
            <span>{when}</span><div><h3>{title}</h3><p>{description}</p></div>
          </li>)}</ol>
        </section>
      </main>
      <footer className="wrap home-footer"><Brand/></footer>
    </div>;
  });
}
