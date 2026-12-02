// Shared class names, usable from server AND client components.

export const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-xs placeholder:text-gray-400 transition focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100 disabled:bg-gray-50 disabled:text-gray-500";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function buttonClass(variant: ButtonVariant = "primary", size: "sm" | "md" = "md") {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60";
  const sizes = { sm: "px-2.5 py-1.5 text-xs", md: "px-4 py-2 text-sm" }[size];
  const variants = {
    primary: "bg-blue-600 text-white shadow-sm hover:bg-blue-700 focus-visible:ring-blue-200",
    secondary: "border border-gray-300 bg-white text-gray-800 shadow-xs hover:bg-gray-50 focus-visible:ring-gray-200",
    danger: "bg-red-600 text-white shadow-sm hover:bg-red-700 focus-visible:ring-red-200",
    ghost: "text-gray-700 hover:bg-gray-100 focus-visible:ring-gray-200",
  }[variant];
  return `${base} ${sizes} ${variants}`;
}
