import Image from "next/image";

type BrandMarkProps = { compact?: boolean };

/** Shared brand lockup: the icon keeps its aspect ratio and the wordmark stays readable. */
export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <span
      className="inline-flex min-w-0 items-center gap-2"
      aria-label="DZ23SEND"
    >
      <Image
        src="/dz23send-favicon.svg"
        alt=""
        width={compact ? 24 : 28}
        height={compact ? 24 : 28}
        className="shrink-0"
        aria-hidden="true"
      />
      <span className="truncate font-mono text-primary" aria-hidden="true">
        DZ23SEND
      </span>
    </span>
  );
}
