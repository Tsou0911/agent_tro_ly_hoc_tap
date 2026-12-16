import {
  buildSkillMasterySummary,
  type MasteryLevel,
  type SkillMasteryInput,
} from "@/lib/progress/mastery";
import { vi } from "@/lib/i18n/vi";

const M = vi.mastery;

const LEVEL_BADGE_STYLES: Record<MasteryLevel, string> = {
  starting: "learn-badge border-stone-300 bg-stone-100 text-stone-700",
  progressing: "learn-badge border-amber-300 bg-amber-50 text-amber-900",
  solid: "learn-badge border-emerald-300 bg-emerald-50 text-emerald-900",
};

export function SkillMastery({ rows }: { rows: readonly SkillMasteryInput[] }) {
  const skills = buildSkillMasterySummary(rows);
  const averagePct = Math.round(
    skills.reduce((sum, item) => sum + item.pct, 0) / skills.length,
  );

  return (
    <section className="learn-box" aria-labelledby="skill-mastery-heading">
      <div className="learn-row">
        <h2 id="skill-mastery-heading">{M.heading}</h2>
        <span className="learn-badge">{M.average(averagePct)}</span>
      </div>
      <p className="learn-subtle">
        {M.explain}
      </p>
      <div className="learn-grid">
        {skills.map((item) => (
          <article className="learn-question" key={item.skill}>
            <div className="learn-row">
              <h3>{item.label}</h3>
              <span className={LEVEL_BADGE_STYLES[item.level]}>
                {item.levelLabel}
              </span>
            </div>
            <progress
              className="learn-progress"
              aria-label={M.aria(item.label, item.pct)}
              value={item.pct}
              max={100}
            />
            <div className="learn-row">
              <strong className="text-sm text-[#164d3f]">{item.pct}%</strong>
              <span className="text-xs text-[#506a63]">
                {item.hasRecord ? M.recorded : M.baseline}
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
