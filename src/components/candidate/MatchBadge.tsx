export function MatchBadge({ score }: { score: number }) {
  const style =
    score >= 75 ? "bg-green-50 text-green-700 ring-green-600/20" : score >= 50 ? "bg-amber-50 text-amber-700 ring-amber-600/20" : "bg-gray-100 text-gray-600 ring-gray-500/20";
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset tabular-nums ${style}`} title="Match score">
      {score}% match
    </span>
  );
}
