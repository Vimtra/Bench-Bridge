"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ActionForm, FormAlert, SubmitButton } from "@/components/ui";
import { addNote } from "./actions";

export function NoteForm({ entityType, entityId, path }: { entityType: string; entityId: string; path: string }) {
  const [state, action] = useActionState(addNote, undefined);
  const [tz, setTz] = useState("0");
  const formRef = useRef<HTMLFormElement>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value
  useEffect(() => setTz(String(new Date().getTimezoneOffset())), []);
  useEffect(() => {
    if (state?.message) formRef.current?.reset();
  }, [state]);

  return (
    <ActionForm ref={formRef} action={action} className="space-y-2">
      <input type="hidden" name="entity_type" value={entityType} />
      <input type="hidden" name="entity_id" value={entityId} />
      <input type="hidden" name="path" value={path} />
      <input type="hidden" name="tz_offset" value={tz} />
      <textarea
        name="body"
        rows={2}
        required
        placeholder="Add a note…"
        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-gray-600">
          Remind me{" "}
          <input type="datetime-local" name="remind_at" className="rounded border border-gray-300 px-2 py-1 text-sm" />
        </label>
        <SubmitButton pendingText="Saving…" variant="secondary">
          Add note
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </ActionForm>
  );
}
