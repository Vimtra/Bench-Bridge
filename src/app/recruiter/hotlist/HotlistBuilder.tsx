"use client";

import { useMemo, useState } from "react";

export type HotlistCandidate = {
  id: string;
  primary_skill: string | null;
  skills: string[];
  experience_years: number | null;
  visa: string | null;
  location: string | null;
  willing_to_relocate: boolean;
  work_types: string[];
  expected_rate: number | null;
  available_from: string | null;
};

// Gmail compose URLs beyond ~8k characters get cut off by browsers/Gmail.
const GMAIL_LIMIT = 7500;

function availability(d: string | null): string {
  if (!d) return "Immediate";
  const date = new Date(d + "T00:00:00");
  return date.getTime() <= Date.now() ? "Immediate" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function line(c: HotlistCandidate, i: number, markup: number): string {
  const title = c.primary_skill || c.skills[0] || "Consultant";
  const rate = c.expected_rate != null ? `$${(Number(c.expected_rate) + markup).toFixed(0)}/hr` : "Rate: call";
  const loc = `${c.location || "—"}${c.willing_to_relocate ? " (open to relocate)" : ""}`;
  return [
    `${i + 1}. ${title}${c.experience_years != null ? ` — ${c.experience_years} yrs` : ""}`,
    `   Skills: ${c.skills.slice(0, 12).join(", ") || "—"}`,
    `   Visa: ${c.visa || "—"} | Location: ${loc} | ${c.work_types.join("/") || "C2C/W2"}`,
    `   Rate: ${rate} | Availability: ${availability(c.available_from)}`,
  ].join("\n");
}

export function HotlistBuilder({
  candidates,
  company,
  signature,
}: {
  candidates: HotlistCandidate[];
  company: string;
  signature: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [markup, setMarkup] = useState(0);
  const [filter, setFilter] = useState("");
  const [copied, setCopied] = useState(false);

  const shown = candidates.filter((c) => {
    const f = filter.trim().toLowerCase();
    if (!f) return true;
    return [c.primary_skill, c.visa, c.location, ...c.skills].some((v) => v?.toLowerCase().includes(f));
  });
  const chosen = candidates.filter((c) => selected.has(c.id));

  const text = useMemo(() => {
    if (!chosen.length) return "";
    const date = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    return [
      `Hi,`,
      ``,
      `Please find our available consultants as of ${date}. Reply or call for resumes.`,
      ``,
      chosen.map((c, i) => line(c, i, markup)).join("\n\n"),
      ``,
      `Thanks,`,
      signature,
    ].join("\n");
  }, [chosen, markup, signature]);

  const subject = `${company} Hotlist — ${chosen.length} available consultant${chosen.length === 1 ? "" : "s"}`;
  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  const tooLong = gmailUrl.length > GMAIL_LIMIT;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-gray-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by skill, visa, location"
            className="flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
          />
          <button type="button" onClick={() => setSelected(new Set(shown.map((c) => c.id)))} className="text-sm text-blue-700 hover:underline">
            Select shown
          </button>
          <button type="button" onClick={() => setSelected(new Set())} className="text-sm text-gray-600 hover:underline">
            Clear
          </button>
        </div>
        <ul className="max-h-[32rem] divide-y divide-gray-100 overflow-y-auto text-sm">
          {shown.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer gap-3 py-2">
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} className="mt-1" />
                <span>
                  <span className="font-medium">{c.primary_skill || c.skills[0] || "Consultant"}</span>{" "}
                  <span className="text-gray-500">
                    · {c.experience_years ?? "—"} yrs · {c.visa || "—"} · {c.location || "—"}
                  </span>
                  <span className="block text-xs text-gray-500">{c.skills.slice(0, 8).join(", ")}</span>
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="py-3 text-gray-500">{candidates.length ? "No matches." : "Your bench is empty."}</li>}
        </ul>
      </section>

      <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Preview ({chosen.length})</h2>
          <label className="text-sm text-gray-600">
            Add to expected rate $
            <input
              type="number"
              min={0}
              step={1}
              value={markup}
              onChange={(e) => setMarkup(Math.max(0, Number(e.target.value) || 0))}
              className="ml-1 w-16 rounded border border-gray-300 px-2 py-1"
            />
            /hr
          </label>
        </div>
        <textarea readOnly value={text} rows={18} placeholder="Select candidates on the left." className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-xs" />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!text}
            onClick={() => {
              navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {copied ? "Copied!" : "Copy hotlist"}
          </button>
          <a
            href={text && !tooLong ? gmailUrl : undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!text || tooLong}
            className={`rounded-lg border px-4 py-2 text-sm ${text && !tooLong ? "border-gray-300 hover:bg-gray-50" : "pointer-events-none border-gray-200 text-gray-400"}`}
          >
            Open as Gmail draft
          </a>
          <a
            href={text ? `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` : undefined}
            className={`text-sm ${text ? "text-blue-700 hover:underline" : "pointer-events-none text-gray-400"}`}
          >
            Use default mail app
          </a>
        </div>
        {tooLong && <p className="text-xs text-amber-700">Too long for a Gmail link. Copy it and paste into a new email instead.</p>}
      </section>
    </div>
  );
}
