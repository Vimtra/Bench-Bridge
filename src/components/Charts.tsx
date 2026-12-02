/** Tiny dependency-free bar chart for weekly counts. */
export function WeeklyBars({ title, data }: { title: string; data: { label: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((a, d) => a + d.count, 0);
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-baseline justify-between">
        <p className="text-sm font-medium text-gray-700">{title}</p>
        <p className="text-xs text-gray-500">{total} in {data.length} weeks</p>
      </div>
      <div className="flex h-28 items-end gap-1.5">
        {data.map((d) => (
          <div key={d.label} className="flex flex-1 flex-col items-center gap-1" title={`Week of ${d.label}: ${d.count}`}>
            <span className="text-[10px] text-gray-600">{d.count || ""}</span>
            <div
              className="w-full rounded-t bg-blue-600"
              style={{ height: `${Math.max(d.count ? 4 : 1, (d.count / max) * 80)}px`, opacity: d.count ? 1 : 0.15 }}
            />
            <span className="text-[10px] text-gray-500">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
