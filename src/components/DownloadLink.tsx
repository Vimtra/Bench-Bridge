/** Plain link for file downloads from route handlers (client-side navigation must not intercept it). */
export function DownloadLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} download className="text-blue-700 hover:underline">
      {children}
    </a>
  );
}
