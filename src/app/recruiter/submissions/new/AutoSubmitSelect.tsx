"use client";

import type { SelectHTMLAttributes } from "react";

/** A <select> that submits its (GET) form as soon as the choice changes. */
export function AutoSubmitSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
