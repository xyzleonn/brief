/* eslint-disable @next/next/no-img-element -- remote publisher images, no optimizer on Workers */
export function ArticleImage({
  src,
  publisher,
  alt,
}: {
  src: string | null | undefined;
  publisher: string;
  alt: string;
}) {
  if (!src) return null;
  return (
    <figure className="space-y-1.5">
      <img
        src={src}
        alt={alt}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        className="aspect-[16/9] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] object-cover"
      />
      <figcaption className="text-[11px] text-[var(--text-muted)]">
        Bild: {publisher}
      </figcaption>
    </figure>
  );
}
