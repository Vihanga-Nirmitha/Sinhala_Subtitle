"use client";

import { useState } from "react";

function hue(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}

/** Poster image with a generated fallback when there is no image (or it fails to load). */
export default function Poster({
  src,
  alt,
  className = "",
  eager = false,
}: {
  src?: string;
  alt: string;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const h = hue(alt);
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-end p-3 ${className}`}
        style={{ background: `linear-gradient(160deg, hsl(${h} 45% 28%), hsl(${(h + 50) % 360} 50% 12%))` }}
      >
        <span className="line-clamp-3 text-sm font-semibold text-white/90 drop-shadow">{alt}</span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
