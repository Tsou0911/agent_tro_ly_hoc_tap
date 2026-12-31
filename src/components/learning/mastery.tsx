import {
  buildSkillMasterySummary,
  type SkillMasteryInput,
} from "@/lib/progress/mastery";
import { vi } from "@/lib/i18n/vi";

const M = vi.mastery;

export function SkillMastery({ rows }: { rows: readonly SkillMasteryInput[] }) {
  // No practice trains grammar_vocab: without a record it would stay at the baseline for good.
  const skills = buildSkillMasterySummary(rows).filter((item) => item.skill !== "grammar_vocab" || item.hasRecord);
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
              <span className="learn-badge" data-tone={item.level === "solid" ? "ok" : undefined}>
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
              <strong>{item.pct}%</strong>
              <span className="learn-subtle">
                {item.hasRecord ? M.recorded : M.baseline}
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
