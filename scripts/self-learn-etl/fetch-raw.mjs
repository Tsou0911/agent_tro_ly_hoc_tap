#!/usr/bin/env node
/**
 * Phase C ETL Step 1: Download free, permissive open-source EN (CEFR A1-B1) and ZH (HSK 1-3)
 * datasets into `.cache/self-learn-raw/` (gitignored).
 *
 * Offline / CI safe: retries with timeout and falls back gracefully if any mirror is unreachable.
 * Never downloads heavy MP3 audio files (protects Supabase Free 1 GB Storage).
 *
 * `node scripts/self-learn-etl/fetch-raw.mjs open` gets the sources of S2-16 instead (OPEN below) into `.cache/open` and
 * `.cache/tatoeba`. A file already there is kept; delete it to refresh it. `.cache/open/manifest.json` records URL, licence,
 * size, SHA-256 and date of each file. Every licence was read at the source first: docs/DATA_ATTRIBUTION.md.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const GH = "https://raw.githubusercontent.com";
const TATOEBA = "https://downloads.tatoeba.org/exports";
const NGSL = "https://www.newgeneralservicelist.com/s";
/** [file under .cache, licence, URL] */
const OPEN = [
  ["open/c1c2.csv", "CC BY-SA 4.0", `${GH}/openlanguageprofiles/olp-en-cefrj/master/octanove-vocabulary-profile-c1c2-1.0.csv`],
  ["open/nawl.csv", "CC BY-SA 4.0", `${NGSL}/NAWL_12_stats.csv`],
  ["open/tsl.csv", "CC BY-SA 4.0", `${NGSL}/TSL_12_stats.csv`],
  ["open/bsl.csv", "CC BY-SA 4.0", `${NGSL}/BSL_120_stats.csv`],
  ["open/ngsls.csv", "CC BY-SA 4.0", `${NGSL}/NGSL-Spoken_12_stats.csv`],
  ["open/ml-glossary.html", "CC BY 4.0", "https://developers.google.com/machine-learning/glossary"],
  ["open/merlin-de.json", "CC BY-SA 4.0", "https://huggingface.co/datasets/UniversalCEFR/merlin_de/resolve/main/merlin-de.json"],
  ...["no_02", "no_03", "cas_03", "cas_07", "cas_09", "con_02", "con_04", "v_02", "v_04", "vm_01", "vcp_01", "vcp_02", "vi_05", "vi_11",
    "adj_02", "adj_03", "adj_04", "adj_05", "cas_08", "con_03", "con_06", "no_04", "pro_05", "v_05", "vcp_03", "vcp_04", "vf_01", "vi_15", "vimp_01", "vinf_01", "vm_02", "vpass_01", "vpass_03", "vpp_01", "vrf_01", "vsp_01", "vsp_02", "vsub_02", "vsub_03", "vsub_04"]
    .map((page) => [`open/gg/${page}.html`, "CC BY 4.0", `https://coerll.utexas.edu/gg/gr/${page}.html`]),
  ...[5, 4, 3, 2, 1].map((n) => [`open/hana-N${n}.json`, "CC BY 4.0", `${GH}/tristcoil/hanabira.org-japanese-content/main/grammar_json/grammar_ja_N${n}_full_alphabetical_0001.json`]),
  ...[5, 4, 3, 2, 1].map((n) => [`open/jlpt-n${n}.wiki`, "CC BY-SA 4.0", `https://en.wiktionary.org/w/index.php?title=Appendix:JLPT/N${n}&action=raw`]),
  ...["deu", "jpn", "cmn"].flatMap((l) => [
    [`tatoeba/${l}_s.bz2`, "CC BY 2.0 FR", `${TATOEBA}/per_language/${l}/${l}_sentences_detailed.tsv.bz2`],
    [`tatoeba/${l}_eng.bz2`, "CC BY 2.0 FR", `${TATOEBA}/per_language/${l}/${l}-eng_links.tsv.bz2`],
  ]),
  ["open/oewn-2026.zip", "CC BY 4.0", "https://github.com/globalwordnet/english-wordnet/releases/download/2026-edition/english-wordnet-2026-json.zip"],
  ["tatoeba/cefrj.csv", "free with citation", `${GH}/openlanguageprofiles/olp-en-cefrj/master/cefrj-vocabulary-profile-1.5.csv`],
  ["tatoeba/hsk.json", "MIT", `${GH}/drkameleon/complete-hsk-vocabulary/main/complete.min.json`],
  ["tatoeba/eng_s.bz2", "CC BY 2.0 FR", `${TATOEBA}/per_language/eng/eng_sentences_detailed.tsv.bz2`],
  ["tatoeba/ul.bz2", "CC BY 2.0 FR", `${TATOEBA}/user_languages.tar.bz2`],
  ...["5000", "10000", "15000", "20000", "25000", "30000", "35000", "40000", "45000", "50000", "51947"]
    .map((n) => [`open/krdict/${n}.xml`, "CC BY-SA 2.0 KR", `${GH}/spellcheck-ko/korean-dict-nikl-krdict/master/${n}.xml`]),
];

if (process.argv[2] === "open") {
  const manifest = [];
  for (const [file, license, url] of OPEN) {
    const dest = join(".cache", file);
    if (!existsSync(dest)) {
      const res = await fetch(url, { headers: { "User-Agent": "open-content-etl/1.0" }, signal: AbortSignal.timeout(300_000) });
      await new Promise((r) => setTimeout(r, 500)); // one file at a time, with a pause: these are small public servers
      if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, Buffer.from(await res.arrayBuffer())); // whole body or an exception: a cut download is never kept
    }
    const body = readFileSync(dest);
    manifest.push({ file, license, url, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex"), checked_at: new Date().toISOString() });
    console.log(`${file}: ${body.length}`);
  }
  writeFileSync(join(".cache", "open", "manifest.json"), JSON.stringify(manifest, null, 2));
  process.exit(0);
}

const RAW_DIR = join(process.cwd(), ".cache", "self-learn-raw");
mkdirSync(RAW_DIR, { recursive: true });

const SOURCES = [
  {
    id: "hsk-vocab",
    filename: "complete-hsk-vocabulary.json",
    license: "MIT",
    repo: "https://github.com/drkameleon/complete-hsk-vocabulary",
    urls: [
      "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.min.json",
      "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json",
    ],
  },
  {
    id: "hsk-sentences-1",
    filename: "hsk-sentences-1.json",
    license: "MIT / CC-BY-SA 4.0",
    repo: "https://github.com/no7z/hsk-sentences-audio",
    urls: [
      "https://raw.githubusercontent.com/no7z/hsk-sentences-audio/main/data/hsk1.json",
      "https://raw.githubusercontent.com/no7z/hsk-sentences-audio/master/data/hsk1.json",
      "https://raw.githubusercontent.com/no7z/hsk-sentences-audio/main/hsk1.json",
    ],
  },
  {
    id: "cefrj-vocab",
    filename: "cefrj-vocabulary-profile.csv",
    license: "CEFR-J / OLP Open Research",
    repo: "https://github.com/openlanguageprofiles/olp-en-cefrj",
    urls: [
      "https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-vocabulary-profile-1.5.csv",
      "https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/main/cefrj-vocabulary-profile-1.5.csv",
    ],
  },
  {
    id: "cefrj-grammar",
    filename: "cefrj-grammar-profile.csv",
    license: "CEFR-J / OLP Open Research",
    repo: "https://github.com/openlanguageprofiles/olp-en-cefrj",
    urls: [
      "https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-grammar-profile-20180315.csv",
      "https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/main/cefrj-grammar-profile-20180315.csv",
    ],
  },
];

async function fetchWithTimeout(url, timeoutMs = 15_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "lang-companion-self-learn-etl/1.0" },
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function downloadSource(source) {
  const dest = join(RAW_DIR, source.filename);
  for (const url of source.urls) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const result = await fetchWithTimeout(url);
      if (result.ok && result.text.length > 50) {
        writeFileSync(dest, result.text, "utf8");
        return {
          id: source.id,
          filename: source.filename,
          url,
          repo: source.repo,
          license: source.license,
          status: "downloaded",
          bytes: Buffer.byteLength(result.text, "utf8"),
        };
      }
    }
  }
  return {
    id: source.id,
    filename: source.filename,
    url: source.urls[0],
    repo: source.repo,
    license: source.license,
    status: existsSync(dest) ? "cached" : "unavailable",
    bytes: 0,
  };
}

const manifest = {
  fetched_at: new Date().toISOString(),
  sources: [],
};

for (const source of SOURCES) {
  const entry = await downloadSource(source);
  manifest.sources.push(entry);
  console.log(`[fetch-raw] ${entry.id}: ${entry.status} (${entry.bytes} bytes)`);
}

writeFileSync(join(RAW_DIR, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
console.log(`[fetch-raw] Wrote manifest to ${join(RAW_DIR, "manifest.json")}`);
