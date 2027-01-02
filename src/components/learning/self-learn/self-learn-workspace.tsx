"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, ClipboardCheck, Languages, Layers, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_DRAW } from "@/lib/exercise/draw";
import type { Track } from "@/lib/exercise/practice";
import { vi } from "@/lib/i18n/vi";
import { isSelfLearnLanguage, SELF_LEARN_LANGUAGES } from "@/lib/languages";
import { Flashcards } from "./flashcards";
import { Examples, MemoryBadge } from "./item-parts";
import { KnowledgeAsk } from "./knowledge-ask";
import { forgetDraft, QuestionRunner, readDraft } from "./question-runner";
import { Review } from "./review";
import { decksOf, groupsOf, matches } from "./tree";
import type { ExerciseView, PracticeData, PracticeItem, QuestionView } from "./types";

const TRACKS = [["grammar", BookOpen], ["vocab", Languages]] as const;
const CARD_ROUND = 20;
/** Where the student is. It lives in the address, so the back button and a reload keep the place. */
type Place = Partial<Record<"lang" | "track" | "group" | "level" | "topic" | "item" | "view", string>>;
const hrefOf = (place: Place) => `/student/self-learn?${new URLSearchParams(Object.entries(place).filter((e): e is [string, string] => e[1] !== undefined))}`;

type Active = { at: string; exam: number } & (
  | { exercise: ExerciseView; questions: QuestionView[]; unseenLeft: number | null }
  | { cards: PracticeItem[] }
);

export function SelfLearnWorkspace({ userId, initialLocked = false }: { userId: string; initialLocked?: boolean }) {
  const S = vi.selfLearn;
  const router = useRouter();
  const params = useSearchParams();
  const at = params.toString();
  const get = (key: keyof Place) => params.get(key) ?? undefined;
  const lang = get("lang") ?? "";
  const language = isSelfLearnLanguage(lang) ? lang : "en-US";
  const track = TRACKS.map(([key]) => key).find((key): key is Track => key === get("track"));
  const here = { lang: language, track };

  const [locked, setLocked] = useState(initialLocked);
  const [loaded, setLoaded] = useState<{ key: string; data: PracticeData } | null>(null);
  const [version, setVersion] = useState(0); // raised after an exercise or cards: the memory changed
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const opening = useRef(0); // only the newest request may open an exercise
  const onLocked = useCallback(() => setLocked(true), []);

  const key = `${language}:${track}`;
  const data = loaded?.key === key ? loaded.data : null;
  useEffect(() => {
    if (!track || locked) return;
    let left = false;
    setError("");
    void (async () => {
      try {
        const res = await fetch(`/api/self-learn/practice?${new URLSearchParams({ language, track })}`);
        if (left) return;
        if (res.status === 423) return setLocked(true);
        const body = await res.json();
        if (left) return;
        if (res.ok) setLoaded({ key: `${language}:${track}`, data: body });
        else setError(body?.error || S.loadError);
      } catch {
        if (!left) setError(S.loadError);
      }
    })();
    return () => { left = true; };
  }, [language, track, locked, version, S.loadError]);

  // An exercise left by a reload or by the exam lock comes back with its answers. In an effect: the server has no sessionStorage.
  useEffect(() => {
    const draft = readDraft(userId);
    if (draft) setActive((prev) => prev ?? { at: window.location.search.slice(1), exam: 0, exercise: draft.exercise, questions: draft.questions, unseenLeft: draft.unseenLeft });
  }, [userId]);

  const itemId = get("item");
  useEffect(() => {
    if (data && itemId) document.getElementById(`kb-${itemId}`)?.scrollIntoView({ block: "start" });
  }, [data, itemId]);

  /** Only one unfinished exercise is kept: opening something else would lose its answers. */
  function mayReplaceDraft() {
    if (!readDraft(userId)) return true;
    if (!window.confirm(S.confirmLeave)) return false;
    forgetDraft(userId);
    return true;
  }

  /** Draws an exercise, or brings back the questions of one earlier attempt. */
  async function openExercise(exercise: ExerciseView, retry?: string) {
    if (!mayReplaceDraft()) return;
    const turn = ++opening.current;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/self-learn/exercises?${new URLSearchParams(retry ? { retry } : exercise.query)}`);
      if (res.status === 423) return setLocked(true);
      const body = await res.json();
      if (turn !== opening.current) return;
      if (!res.ok) setError(body?.error || S.loadError);
      else if (!body.questions?.length) setError(S.nothingToReview);
      else setActive((prev) => ({ at, exam: (prev?.exam ?? 0) + 1, exercise, questions: body.questions, unseenLeft: body.unseen_left }));
    } catch {
      if (turn === opening.current) setError(S.loadError);
    } finally {
      if (turn === opening.current) setBusy(false);
    }
  }

  const close = useCallback(() => {
    opening.current += 1;
    setBusy(false);
    setError("");
    setActive(null);
    setVersion((v) => v + 1);
  }, []);
  // Left through the browser's back button: finished work must not come back at this address, and the counts changed. Unfinished answers stay.
  useEffect(() => {
    if (active && active.at !== at && !readDraft(userId)) close();
  }, [active, at, close, userId]);

  if (locked) {
    return (
      <section className="learn-box" role="alert">
        <div className="flex items-start gap-3">
          <Lock size={22} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="space-y-2">
            <h2>{S.examLockedTitle}</h2>
            <p className="learn-subtle">{S.examLockedBody}</p>
            <Button asChild size="sm" className="min-h-[44px]"><Link href="/student/tests">{S.examLockedCta}</Link></Button>
          </div>
        </div>
      </section>
    );
  }

  // Leaving through the browser's back button changes the address, which hides the exercise that belongs to the old one.
  if (active?.at === at) {
    if ("cards" in active) return <Flashcards key={active.exam} words={active.cards} onClose={close} onLocked={onLocked} />;
    const { exercise } = active;
    return (
      <QuestionRunner
        key={active.exam} exercise={exercise} questions={active.questions} unseenLeft={active.unseenLeft} userId={userId}
        restarting={busy} restartError={error}
        onRestart={(attemptId) => void openExercise(exercise, attemptId)}
        onBack={() => { forgetDraft(userId); close(); }}
        onLocked={onLocked}
        onInspectKnowledge={(id) => { close(); router.push(hrefOf({ lang: exercise.query.language, track: exercise.query.track, item: id })); }}
      />
    );
  }

  const openCards = (cards: PracticeItem[]) => {
    if (mayReplaceDraft()) setActive((prev) => ({ at, exam: (prev?.exam ?? 0) + 1, cards }));
  };
  const itemHref = (item: PracticeItem) => hrefOf({ ...here, item: item.id });
  const items = data?.items ?? [];
  const groups = groupsOf(track ?? "grammar", items);
  const chosen = items.find((item) => item.id === itemId);
  // A link to one note is enough: its group and deck follow from it.
  const topic = chosen?.topic ?? get("topic");
  const level = chosen?.display_level ?? get("level");
  const wanted = chosen ? (track === "vocab" ? chosen.collection : chosen.display_level) : get("group");
  const group = wanted !== undefined && groups.includes(wanted) ? wanted : groups[0] ?? "";
  const decks = decksOf(track ?? "grammar", items, group);
  const deck = topic === undefined ? undefined : decks.find((d) => d.topic === topic && d.level === level);
  const groupName = (name: string) => name || S.byLevel(items[0]?.level_system ?? "");
  const reviewing = get("view") === "review";
  const found = search.trim() ? items.filter((item) => matches(item, search)) : null;

  const crumbs: { label: string; href?: string }[] = track ? [{ label: S.practice, href: hrefOf({ lang: language }) }, { label: S.tracks[track], href: hrefOf(here) }] : [];
  if (reviewing && track) crumbs.push({ label: S.review[track] });
  else if (deck) {
    crumbs.push({ label: groupName(group), href: hrefOf({ ...here, group }) }, { label: deck.topic, href: hrefOf({ ...here, group, level: deck.level, topic: deck.topic }) });
    if (track === "grammar" && chosen) crumbs.push({ label: chosen.title_vi });
  }

  function body() {
    if (!track) {
      return (
        <section className="learn-list" aria-labelledby="practice-heading">
          <h2 id="practice-heading" className="text-lg font-semibold">{S.practice}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {TRACKS.map(([name, Icon]) => (
              <Link key={name} href={hrefOf({ lang: language, track: name })} className="learn-box block space-y-2 hover:border-primary">
                <h3 className="flex items-center gap-2 text-lg font-semibold"><Icon size={20} aria-hidden="true" /> {S.tracks[name]}</h3>
                <p className="learn-subtle">{S.trackIntro[name]}</p>
              </Link>
            ))}
          </div>
        </section>
      );
    }
    if (!data) return error ? null : <p className="learn-subtle" role="status">{S.loading}</p>;
    if (reviewing) {
      return (
        <Review
          key={`${key}:${version}`} language={language} track={track} data={data} busy={busy} itemHref={itemHref} onCards={openCards} onLocked={onLocked}
          onExercise={(review) => void openExercise({ key: `review:${key}`, title: S.review[track], level: "", query: { language, track, review } })}
        />
      );
    }

    if (deck && track === "grammar" && chosen) {
      return (
        <article className="learn-box space-y-3">
          <div className="flex flex-wrap gap-2"><span className="learn-badge">{chosen.display_level}</span><MemoryBadge item={chosen} /></div>
          <h2 className="text-lg font-semibold">{chosen.title_vi}</h2>
          {chosen.title_target && <p className="font-medium text-primary" lang={language}>{chosen.title_target}</p>}
          <p>{chosen.summary_vi}</p>
          <p className="learn-wrap whitespace-pre-line">{chosen.body_vi}</p>
          <Examples item={chosen} />
          <Button type="button" className="min-h-[44px] justify-self-start" disabled={busy} onClick={() => void openExercise({ key: chosen.id, title: chosen.title_vi, level: chosen.display_level, query: { language, track, item_id: chosen.id } })}>
            <ClipboardCheck size={16} aria-hidden="true" /> {S.doExercise(Math.min(chosen.questions, DEFAULT_DRAW))}
          </Button>
          <KnowledgeAsk key={chosen.id} item={chosen} onLocked={onLocked} />
        </article>
      );
    }

    if (deck && track === "grammar") {
      return (
        <section className="learn-list">
          <h2 className="text-lg font-semibold">{deck.topic} · {deck.level}</h2>
          <div className="grid gap-3 md:grid-cols-2">{deck.items.map((item) => <LessonLink key={item.id} item={item} href={itemHref(item)} />)}</div>
        </section>
      );
    }

    if (deck) {
      const questions = deck.items.reduce((sum, item) => sum + item.questions, 0) + (group === "" ? data.unlinked[deck.level] ?? 0 : 0);
      const toLearn = deck.items.filter((item) => item.due || item.stage === "new").sort((a, b) => Number(b.due) - Number(a.due)).slice(0, CARD_ROUND);
      return (
        <section className="learn-list">
          <div className="learn-box space-y-3">
            <h2 className="text-lg font-semibold">{deck.topic} · {deck.level}</h2>
            <div className="flex flex-wrap gap-2">
              {toLearn.length > 0 && <Button type="button" className="min-h-[44px]" onClick={() => openCards(toLearn)}><Layers size={16} aria-hidden="true" /> {S.learnCards(toLearn.length)}</Button>}
              {questions > 0 && (
                <Button
                  type="button" variant="outline" className="min-h-[44px]" disabled={busy}
                  onClick={() => void openExercise({ key: `${key}:${group}:${deck.level}:${deck.topic}`, title: deck.topic, level: deck.level, query: { language, track: "vocab", level: deck.level, collection: group, topic: deck.topic } })}
                >
                  <ClipboardCheck size={16} aria-hidden="true" /> {S.doExercise(Math.min(questions, DEFAULT_DRAW))}
                </Button>
              )}
            </div>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {deck.items.map((item) => (
              <li key={item.id} id={`kb-${item.id}`} className={`learn-box space-y-2 ${item.id === itemId ? "ring-2 ring-primary" : ""}`}>
                <div className="learn-row"><strong className="text-lg" lang={language}>{item.title_target}</strong><span className="flex flex-wrap gap-1"><MemoryBadge item={item} /></span></div>
                <p className="text-sm">{item.summary_vi}</p>
                <Examples item={item} />
                <details className="text-sm"><summary className="flex min-h-[44px] cursor-pointer items-center">{S.details}</summary><p className="learn-wrap learn-subtle whitespace-pre-line">{item.body_vi}</p></details>
              </li>
            ))}
          </ul>
        </section>
      );
    }

    const due = items.filter((item) => item.due).length;
    return (
      <>
        <section className="learn-box space-y-2">
          <h2>{S.review[track]}</h2>
          <p className="learn-subtle">{due > 0 ? S.dueCount[track](due) : S.noDue}{data.mistakes > 0 && ` · ${S.mistakeCount(data.mistakes)}`}</p>
          <Button asChild size="sm" variant={due + data.mistakes > 0 ? "default" : "outline"} className="min-h-[44px] justify-self-start"><Link href={hrefOf({ ...here, view: "review" })}>{S.openReview}</Link></Button>
        </section>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={S.searchPlaceholder} aria-label={S.searchPlaceholder} className="learn-input min-h-[44px]" />
        {found ? (found.length === 0 ? <p className="learn-box learn-subtle" role="status">{S.emptyKnowledge}</p> : (
          <div className="grid gap-3 md:grid-cols-2">{found.map((item) => <LessonLink key={item.id} item={item} href={itemHref(item)} />)}</div>
        )) : (
          <>
            <nav className="flex flex-wrap gap-2" aria-label={S.groupLabel[track]}>
              {groups.map((name) => (
                <Button key={name} asChild size="sm" variant={name === group ? "default" : "outline"} className="min-h-[44px]">
                  <Link href={hrefOf({ ...here, group: name })} scroll={false} aria-current={name === group ? "true" : undefined}>{groupName(name)}</Link>
                </Button>
              ))}
            </nav>
            <div className="grid gap-3 md:grid-cols-2">
              {decks.map((d) => (
                <Link key={`${d.level}:${d.topic}`} href={hrefOf({ ...here, group, level: d.level, topic: d.topic })} className="learn-box block space-y-2 hover:border-primary">
                  <span className="learn-badge justify-self-start">{d.level}</span>
                  <h3 className="text-base font-semibold">{d.topic}</h3>
                  <p className="learn-subtle">{S.deckStats[track](d.items.length, d.items.filter((item) => item.stage === "strong").length)}</p>
                </Link>
              ))}
            </div>
          </>
        )}
      </>
    );
  }

  return (
    <div className="learn-list">
      <div className="flex flex-wrap gap-2" role="group" aria-label={S.languageLabel}>
        {SELF_LEARN_LANGUAGES.map((entry) => (
          <Button key={entry.code} asChild size="sm" variant={language === entry.code ? "default" : "outline"} className="min-h-[44px]">
            <Link href={hrefOf({ lang: entry.code, track })} aria-current={language === entry.code ? "true" : undefined} onClick={() => setSearch("")}>{vi.languages[entry.code]} ({entry.native})</Link>
          </Button>
        ))}
      </div>
      {crumbs.length > 0 && (
        <nav aria-label={S.breadcrumb}>
          <ol className="flex flex-wrap items-center gap-x-2 text-sm">
            {crumbs.map((crumb, i) => (
              <li key={i} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden="true">›</span>}
                {crumb.href && i < crumbs.length - 1
                  ? <Link className="inline-flex min-h-[44px] items-center underline" href={crumb.href} onClick={() => setSearch("")}>{crumb.label}</Link>
                  : <span aria-current="page">{crumb.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}
      {error && <p className="learn-msg" data-error="true" role="alert">{error}</p>}
      {body()}
    </div>
  );
}

function LessonLink({ item, href }: { item: PracticeItem; href: string }) {
  return (
    <Link href={href} className="learn-box block space-y-2 hover:border-primary">
      <span className="flex flex-wrap gap-2"><span className="learn-badge">{item.display_level}</span><MemoryBadge item={item} /></span>
      <h3 className="text-base font-semibold">{item.title_vi}</h3>
      <p className="learn-subtle">{item.summary_vi}</p>
    </Link>
  );
}
