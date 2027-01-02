import { classContext } from "@/lib/learning-data";
import { loadLlmSettings } from "@/lib/llm/settings";
import { LLM_PRESETS } from "@/lib/llm/presets";
import { trialDailyCap } from "@/lib/llm/resolve";
import { PageIntro, Empty } from "@/components/learning/common";
import { AiSettingsForm } from "@/components/learning/ai-settings";
import { getActiveLocale, LOCALE_META } from "@/lib/i18n";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";

const t = vi.aiSettings;

export default async function TeacherAiPage() {
  return withRequestLocale(async () => {
  const fmt = new Intl.NumberFormat(LOCALE_META[getActiveLocale()].langCode);
  const { db, groups } = await classContext();
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new Error(vi.api.signIn);
  const { settings, usage } = await loadLlmSettings(user.id, db);
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));

  return (
    <main className="learn-page">
      <PageIntro title={t.heading}>{t.intro}</PageIntro>
      <div className="learn-two">
        <section className="learn-box">
          <AiSettingsForm settings={settings} presets={LLM_PRESETS} />
        </section>
        <section className="learn-box">
          <h2>{t.usageHeading}</h2>
          <p className="learn-subtle">{t.trialInfo(trialDailyCap())}</p>
          {!usage.length ? <Empty title={t.usageEmpty} /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left">
                    {Object.values(t.usageColumns).map((label) => <th key={label} scope="col" className="py-1 pr-3">{label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {usage.map((row) => (
                    <tr key={`${row.group_id}-${row.day}-${row.source}`} className="border-t">
                      <td className="py-1 pr-3 whitespace-nowrap">{row.day}</td>
                      <td className="py-1 pr-3">{groupNames.get(row.group_id) ?? "—"}</td>
                      <td className="py-1 pr-3">{t.sources[row.source]}</td>
                      <td className="py-1 pr-3">{fmt.format(row.calls)}</td>
                      <td className="py-1 pr-3 whitespace-nowrap">{fmt.format(row.prompt_tokens)} / {fmt.format(row.completion_tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
  });
}
