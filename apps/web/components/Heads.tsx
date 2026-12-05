import Image from "next/image";

/** 45 illustrated heads in /public/heads (head-00 … head-44). */
export const head = (n: number) => `/heads/head-${String(n).padStart(2, "0")}.png`;

export function Head({ n, size = 40, className = "" }: { n: number; size?: number; className?: string }) {
  return (
    <span
      className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-white/[0.06] ring-1 ring-white/10 ${className}`}
      style={{ width: size, height: size }}
    >
      <Image src={head(n)} alt="" width={size} height={size} className="scale-110" />
    </span>
  );
}

/** Overlapping row of heads. */
export function HeadStack({ ids, size = 34 }: { ids: number[]; size?: number }) {
  return (
    <span className="flex -space-x-2.5" aria-hidden>
      {ids.map((n) => (
        <Head key={n} n={n} size={size} className="ring-2 ring-ink" />
      ))}
    </span>
  );
}
