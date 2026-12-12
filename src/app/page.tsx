import Link from "next/link";
import { BookOpen, Flag, GraduationCap, Headphones, Layers3, MessagesSquare, NotebookPen, RotateCcw, School } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { PhraseCard } from "@/components/phrase-card";
import { vi } from "@/lib/i18n/vi";

const steps = [
  {name: "Plan", title:vi.home.plan, description:vi.home.planDescription, Icon: Flag, tone:"mint"},
  {name: "Do", title:vi.home.practice, description:vi.home.practiceDescription, Icon: Headphones, tone:"peach"},
  {name: "Reflect", title:vi.home.reflect, description:vi.home.reflectDescription, Icon: RotateCcw, tone:"lilac"},
];
export default function Home() {
  return <div className="home">
    <header className="site-header"><div className="bar"><Brand/>
      <nav aria-label={vi.home.mainNavigation}><Link href="#phuong-phap">{vi.home.methodNavigation}</Link><Link href="#lop-hoc">{vi.home.classNavigation}</Link></nav>
      <div className="header-actions"><Link className="login-link" href="/login">{vi.home.login}</Link><Button asChild size="sm"><Link href="/register">{vi.home.createAccount}</Link></Button></div>
    </div></header>
    <main id="main-content">
      <section className="hero wrap">
        <div className="hero-copy">
          <div className="eyebrow"><span/> {vi.home.eyebrow}</div>
          <h1>{vi.home.titleLead}<br/><em>{vi.home.titleEmphasis}</em></h1>
          <p>{vi.home.intro}</p>
          <div className="hero-actions"><Button asChild size="lg"><Link href="/register"><GraduationCap size={20}/> {vi.home.startLearning}</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/login"><School size={18}/> {vi.home.enterClass}</Link></Button></div>
        </div>
        <PhraseCard/>
      </section>
      <section className="method wrap" id="phuong-phap">
        <div className="section-line"><h2>{vi.home.weekHeading}</h2><span/></div>
        <div className="step-grid">{steps.map(({Icon, tone, name, title, description})=><article className={"step "+tone} key={name}>
          <div className="step-top"><span className="step-icon"><Icon size={23}/></span><span className="step-name">{name}</span></div>
          <h3>{title}</h3><p>{description}</p>
        </article>)}</div>
      </section>
      <section className="role-section wrap" id="lop-hoc">
        <div className="section-line"><h2>{vi.home.classHeading}</h2><span/></div>
        <div className="role-grid">
          <article><GraduationCap/><h3>{vi.home.studentHeading}</h3><p>{vi.home.studentDescription}</p><Link href="/register?role=student"><BookOpen size={16}/> {vi.home.studentAccount}</Link></article>
          <article><NotebookPen/><h3>{vi.home.teacherHeading}</h3><p>{vi.home.teacherDescription}</p><Link href="/register?role=teacher"><Layers3 size={16}/> {vi.home.teacherAccount}</Link></article>
        </div>
      </section>
    </main>
    <footer className="wrap home-footer"><Brand/><span><MessagesSquare size={16}/> {vi.home.cycle}</span></footer>
  </div>;
}
