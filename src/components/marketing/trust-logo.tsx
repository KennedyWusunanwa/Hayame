import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { TRUST_LOGOS, type TrustLogoName } from "@/lib/security-checks";

type TrustLogoProps = {
  name: TrustLogoName;
  /** Height in px of an average logo; each one is scaled around it to look even. */
  size?: number;
  className?: string;
};

/**
 * Another company's logo in a single ink, so it sits in our colours instead
 * of bringing its own. The file is used as a mask and filled with the current
 * text colour: set the colour on this element or a parent.
 */
export function TrustLogo({ name, size = 28, className }: TrustLogoProps) {
  const logo = TRUST_LOGOS[name];
  const height = Math.round(size * logo.scale);
  const mask = `url(/trust/${name}.png) center / contain no-repeat`;
  const style: CSSProperties = {
    height,
    width: Math.round((height * logo.width) / 120),
    WebkitMask: mask,
    mask,
    backgroundColor: "currentColor",
  };

  return (
    <span
      role="img"
      aria-label={logo.label}
      className={cn("inline-flex shrink-0 items-center", className)}
      style={{ gap: Math.round(height * 0.2) }}
    >
      <span aria-hidden="true" className="block shrink-0" style={style} />
      {logo.wordmark ? (
        <span
          aria-hidden="true"
          className="font-bold leading-none tracking-tight"
          style={{ fontSize: Math.round(height * 0.66) }}
        >
          {logo.wordmark}
        </span>
      ) : null}
    </span>
  );
}
