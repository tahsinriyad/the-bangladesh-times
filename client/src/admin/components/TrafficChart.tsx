// TrafficChart (worker B2, Sector B — traffic).
// Smooth SVG line/area chart (default) or rounded bars, for the admin
// Traffic page. Hand-rolled SVG — no new dependencies. Responsive via
// viewBox; green (#095220) line/area with the portal's red (#dd080c)
// marking the peak point. Data is the portal's own internal read counts
// only; this component renders whatever daily/weekly/monthly buckets the
// Traffic page hands it and never invents values.

import { useMemo, useRef, useState } from "react";

export interface TrafficPoint {
  /** Bucket label, e.g. "2026-12-04", "w/c 2026-12-01", "Dec 2026". */
  date: string;
  views: number;
}

export type TrafficChartVariant = "line" | "bars";

const GREEN = "#095220";
const GREEN_LIGHT = "#2f9e5f";
const RED = "#dd080c";

const WIDTH = 720;
const HEIGHT = 220;
const PAD = { top: 14, right: 14, bottom: 26, left: 48 };

function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** Short label for the x axis: "12-04" from "2026-12-04", else as-is. */
function shortLabel(date: string): string {
  return date.length >= 10 && date[4] === "-" ? date.slice(5, 10) : date;
}

/** Catmull-Rom spline through the points, as a cubic-Bezier SVG path. */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) {
    const p = pts[0];
    if (!p) return "";
    return `M ${p.x} ${p.y}`;
  }
  let d = `M ${pts[0]?.x ?? 0} ${pts[0]?.y ?? 0}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    if (!p0 || !p1 || !p2 || !p3) continue;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function TrafficChart({
  data,
  variant = "line",
  emptyLabel = "No traffic data yet.",
  ariaLabel = "Traffic chart",
}: {
  data: TrafficPoint[];
  variant?: TrafficChartVariant;
  emptyLabel?: string;
  ariaLabel?: string;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const geom = useMemo(() => {
    const max = Math.max(...data.map((d) => d.views), 1);
    const innerW = WIDTH - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const xFor = (i: number) =>
      data.length <= 1
        ? PAD.left + innerW / 2
        : PAD.left + (innerW * i) / (data.length - 1);
    const yFor = (v: number) =>
      PAD.top + innerH - (innerH * v) / max;
    const pts = data.map((d, i) => ({ x: xFor(i), y: yFor(d.views) }));
    const line = smoothPath(pts);
    const baseline = HEIGHT - PAD.bottom;
    const area = pts.length
      ? `${line} L ${pts[pts.length - 1]?.x ?? 0} ${baseline} L ${pts[0]?.x ?? 0} ${baseline} Z`
      : "";
    const peakIdx = data.reduce(
      (best, d, i) => (d.views > (data[best]?.views ?? -1) ? i : best),
      0,
    );
    // Nice round gridline steps (1 / 2 / 2.5 / 5 / 10 x 10^n).
    const rawStep = max / 4;
    const mag = 10 ** Math.floor(Math.log10(rawStep));
    const step =
      rawStep / mag <= 1
        ? mag
        : rawStep / mag <= 2
          ? 2 * mag
          : rawStep / mag <= 2.5
            ? 2.5 * mag
            : rawStep / mag <= 5
              ? 5 * mag
              : 10 * mag;
    const grid = [0, 1, 2, 3, 4].map((k) => k * step).filter((v) => v <= max * 1.05);
    return { max, pts, line, area, peakIdx, grid, baseline };
  }, [data]);

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-[var(--dim)]">{emptyLabel}</p>
    );
  }

  const hovered = hover !== null ? data[hover] : null;
  const hoverPt = hover !== null ? geom.pts[hover] : null;
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));
  const barW =
    data.length > 0
      ? Math.max(
          4,
          Math.min(
            34,
            ((WIDTH - PAD.left - PAD.right) / data.length) * 0.62,
          ),
        )
      : 0;

  function onMove(e: React.MouseEvent<SVGSVGElement>): void {
    const svg = svgRef.current;
    if (!svg || geom.pts.length === 0) return;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * WIDTH;
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    geom.pts.forEach((p, i) => {
      const dist = Math.abs(p.x - px);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setHover(best);
  }

  return (
    <div className="w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full"
        role="img"
        aria-label={ariaLabel}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="tbt-traffic-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GREEN} stopOpacity={0.28} />
            <stop offset="100%" stopColor={GREEN} stopOpacity={0.02} />
          </linearGradient>
        </defs>

        {/* Y gridlines + labels */}
        {geom.grid.map((v) => {
          const y =
            PAD.top +
            (HEIGHT - PAD.top - PAD.bottom) -
            ((HEIGHT - PAD.top - PAD.bottom) * v) / geom.max;
          return (
            <g key={v}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y + 3}
                textAnchor="end"
                fontSize={10}
                fill="var(--dim)"
              >
                {formatNumber(v)}
              </text>
            </g>
          );
        })}

        {variant === "line" ? (
          <>
            <path d={geom.area} fill="url(#tbt-traffic-area)" />
            <path
              d={geom.line}
              fill="none"
              stroke={GREEN}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {geom.pts.map((p, i) => (
              <circle
                key={`${data[i]?.date ?? i}`}
                cx={p.x}
                cy={p.y}
                r={i === geom.peakIdx ? 5 : hover === i ? 4.5 : 2.5}
                fill={i === geom.peakIdx ? RED : GREEN}
                stroke="var(--surface)"
                strokeWidth={1.5}
              >
                <title>{`${data[i]?.date ?? ""}: ${formatNumber(data[i]?.views ?? 0)} views`}</title>
              </circle>
            ))}
          </>
        ) : (
          geom.pts.map((p, i) => {
            const h = Math.max(
              (data[i]?.views ?? 0) === 0 ? 0 : 3,
              geom.baseline - p.y,
            );
            const x = p.x - barW / 2;
            return (
              <rect
                key={`${data[i]?.date ?? i}`}
                x={x}
                y={geom.baseline - h}
                width={barW}
                height={h}
                rx={3}
                fill={i === geom.peakIdx ? RED : GREEN}
                fillOpacity={hover === i ? 1 : i === geom.peakIdx ? 0.9 : 0.82}
              >
                <title>{`${data[i]?.date ?? ""}: ${formatNumber(data[i]?.views ?? 0)} views`}</title>
              </rect>
            );
          })
        )}

        {/* Hover crosshair */}
        {hoverPt && hovered ? (
          <g>
            <line
              x1={hoverPt.x}
              x2={hoverPt.x}
              y1={PAD.top}
              y2={geom.baseline}
              stroke={GREEN_LIGHT}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle
              cx={hoverPt.x}
              cy={hoverPt.y}
              r={5}
              fill={GREEN}
              stroke="var(--surface)"
              strokeWidth={2}
            />
          </g>
        ) : null}

        {/* X labels */}
        {data.map((d, i) =>
          i % labelEvery === 0 || i === data.length - 1 ? (
            <text
              key={`x-${d.date}-${i}`}
              x={geom.pts[i]?.x ?? 0}
              y={HEIGHT - 8}
              textAnchor="middle"
              fontSize={10}
              fill="var(--dim)"
            >
              {shortLabel(d.date)}
            </text>
          ) : null,
        )}
      </svg>

      <div className="mt-1 flex min-h-5 items-baseline justify-between gap-2 text-xs">
        <p className="text-[var(--dim)]">
          {hovered
            ? `${hovered.date}: ${formatNumber(hovered.views)} views`
            : `Peak ${data[geom.peakIdx]?.date ?? ""}: ${formatNumber(data[geom.peakIdx]?.views ?? 0)} views`}
        </p>
        <p className="text-right text-[var(--dim)]">
          {`max ${formatNumber(geom.max)}`}
        </p>
      </div>
    </div>
  );
}
