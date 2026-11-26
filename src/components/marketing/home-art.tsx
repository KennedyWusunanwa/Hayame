/**
 * Drawn parts shared by the home page sections: the palm silhouette from the
 * "Pick a car. Hit the road." artwork. Colour comes from the text colour.
 */
const FROND = "M0 0 C 30 -36, 92 -42, 138 6 C 96 -18, 44 -14, 0 0 Z";

export function Palm({
  x,
  y,
  scale = 1,
  flip = false,
  sway = true,
}: {
  x: number;
  y: number;
  scale?: number;
  flip?: boolean;
  sway?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
      <g className={sway ? "palm-sway" : undefined} fill="currentColor">
        <path d="M-5 0 C -2 110, -22 220, -18 330 L 2 330 C 0 220, 14 110, 5 0 Z" />
        <path d={FROND} transform="rotate(-58)" />
        <path d={FROND} transform="rotate(-24)" />
        <path d={FROND} transform="rotate(12)" />
        <path d={FROND} transform="scale(-1 1) rotate(-62)" />
        <path d={FROND} transform="scale(-1 1) rotate(-28)" />
        <path d={FROND} transform="scale(-1 1) rotate(8)" />
        <path d={FROND} transform="rotate(-94) scale(0.86)" />
      </g>
    </g>
  );
}
