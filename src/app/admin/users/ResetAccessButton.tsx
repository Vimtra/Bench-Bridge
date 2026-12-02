"use client";

import { ActionForm } from "@/components/ui";

import { useActionState } from "react";
import { resetAccess } from "./actions";

export function ResetAccessButton({ userId }: { userId: string }) {
  const [state, action, pending] = useActionState(resetAccess, undefined);
  return (
    <ActionForm action={action} className="space-y-1 text-left">
      <input type="hidden" name="user_id" value={userId} />
      <button type="submit" disabled={pending} className="text-blue-700 hover:underline disabled:opacity-60">
        {pending ? "…" : "Reset access"}
      </button>
      {state?.error && <p className="text-xs text-red-600">{state.error}</p>}
      {state?.link && (
        <div className="w-72 space-y-1 rounded bg-green-50 p-2 text-xs text-green-900">
          <p>{state.message}</p>
          <input
            readOnly
            value={state.link}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded border border-green-300 bg-white px-1 py-0.5 font-mono"
          />
          <p>Works once. Send privately; don&apos;t open it yourself.</p>
        </div>
      )}
    </ActionForm>
  );
}
