#!/usr/bin/env node
/**
 * Phase C ETL Step 1: Download free, permissive open-source EN (CEFR A1-B1) and ZH (HSK 1-3)
 * datasets into `.cache/self-learn-raw/` (gitignored).
 *
 * Offline / CI safe: retries with timeout and falls back gracefully if any mirror is unreachable.
 * Never downloads heavy MP3 audio files (protects Supabase Free 1 GB Storage).
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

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
