"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Share2 } from "lucide-react";
import { buttonClass } from "@/lib/styles";

/**
 * Public "apply" link for a job, for the bench sales team to post on LinkedIn etc.
 * The link opens /jobs/<id> (candidate-safe page) with an Apply now button.
 */
export function ShareJobLink({ url, title, open, personal }: { url: string; title: string; open: boolean; personal?: boolean }) {
  const [copied, setCopied] = useState<"link" | "post" | null>(null);
  const isLocal = /\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url);

  async function copy(text: string, what: "link" | "post") {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      window.prompt("Copy this:", text); // clipboard blocked on plain http: let the user copy it
    }
    setCopied(what);
    setTimeout(() => setCopied(null), 2000);
  }

  const post = `We're hiring: ${title}\n\nInterested? Apply here: ${url}`;

  return (
    <section className="mb-6 rounded-lg border border-blue-200 bg-blue-50/60 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Share2 className="h-4 w-4 text-blue-700" aria-hidden />
        <h2 className="text-sm font-semibold text-gray-900">Share this job</h2>
        <span className="text-xs text-gray-600">
          Candidates who open the link see the job (no vendor or client name) and can apply.
          {personal && " New candidates who apply through your link are added to your bench."}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700"
          aria-label="Public apply link"
        />
        <button type="button" onClick={() => copy(url, "link")} className={buttonClass("primary", "sm")}>
          {copied === "link" ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied === "link" ? "Copied" : "Copy link"}
        </button>
        <button type="button" onClick={() => copy(post, "post")} className={buttonClass("secondary", "sm")}>
          {copied === "post" ? "Copied" : "Copy LinkedIn post"}
        </button>
        <a
          href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noreferrer"
          className={buttonClass("secondary", "sm")}
        >
          Share on LinkedIn
        </a>
        <a href={url} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>
          <ExternalLink className="h-4 w-4" aria-hidden /> Preview
        </a>
      </div>
      {!open && <p className="mt-2 text-xs text-amber-800">This job isn&apos;t open, so the link shows it as closed.</p>}
      {isLocal && (
        <p className="mt-2 text-xs text-amber-800">
          This link only works inside the office network. People on LinkedIn can open it once the portal is hosted on the
          internet.
        </p>
      )}
    </section>
  );
}
