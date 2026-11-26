import {
  buildSkillMasterySummary,
  type MasteryLevel,
  type SkillMasteryInput,
} from "@/lib/progress/mastery";

const LEVEL_BADGE_STYLES: Record<MasteryLevel, string> = {
  "Khởi động": "learn-badge border-stone-300 bg-stone-100 text-stone-700",
  "Đang tiến bộ": "learn-badge border-amber-300 bg-amber-50 text-amber-900",
  "Vững vàng": "learn-badge border-emerald-300 bg-emerald-50 text-emerald-900",
};

export function SkillMastery({ rows }: { rows: readonly SkillMasteryInput[] }) {
  const skills = buildSkillMasterySummary(rows);
  const averagePct = Math.round(
    skills.reduce((sum, item) => sum + item.pct, 0) / skills.length,
  );

  return (
    <section className="learn-box" aria-labelledby="skill-mastery-heading">
      <div className="learn-row">
        <h2 id="skill-mastery-heading">Thành thạo kỹ năng</h2>
        <span className="learn-badge">Trung bình {averagePct}%</span>
      </div>
      <p className="learn-subtle">
        Mức thành thạo được cập nhật tự động sau mỗi buổi luyện tập và bài kiểm tra hoàn thành.
      </p>
      <div className="learn-grid">
        {skills.map((item) => (
          <article className="learn-question" key={item.skill}>
            <div className="learn-row">
              <h3>{item.label}</h3>
              <span className={LEVEL_BADGE_STYLES[item.levelLabel]}>
                {item.levelLabel}
              </span>
            </div>
            <progress
              className="learn-progress"
              aria-label={`Thành thạo ${item.label}: ${item.pct}%`}
              value={item.pct}
              max={100}
            />
            <div className="learn-row">
              <strong className="text-sm text-[#164d3f]">{item.pct}%</strong>
              <span className="text-xs text-[#506a63]">
                {item.hasRecord ? "Đã ghi nhận luyện tập" : "Chưa luyện · Mức khởi đầu"}
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
