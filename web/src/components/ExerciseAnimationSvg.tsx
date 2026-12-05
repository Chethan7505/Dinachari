import { useEffect, useState } from "react";
import type { ExerciseAnimationKey } from "../lib/api";

interface ExerciseAnimationSvgProps {
  animationKey: ExerciseAnimationKey;
  isPlaying: boolean;
  inhalePhase: string;
  exhalePhase: string;
  compact?: boolean;
}

/**
 * Biomechanical exercise form demonstration built with crisp vector geometry
 * and compositor-friendly transforms. Respects `prefers-reduced-motion` and
 * pairs each movement cycle with a clear Inhale / Exhale breathing cadence.
 */
export function ExerciseAnimationSvg({
  animationKey,
  isPlaying,
  inhalePhase,
  exhalePhase,
  compact = false,
}: ExerciseAnimationSvgProps) {
  const [phase, setPhase] = useState<"inhale" | "exhale">("inhale");
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const cycleMs =
      animationKey === "jumping_jack" ||
      animationKey === "mountain_climber" ||
      animationKey === "burpee"
        ? 1100
        : animationKey.startsWith("yoga_") || animationKey.startsWith("mobility_")
          ? 3200
          : 2000;

    const timer = window.setInterval(() => {
      setPhase((prev) => (prev === "inhale" ? "exhale" : "inhale"));
    }, cycleMs);
    return () => window.clearInterval(timer);
  }, [animationKey, isPlaying]);

  const active = isPlaying && !reducedMotion && phase === "exhale";

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] ${
        compact ? "p-3" : "p-4 sm:p-5"
      }`}
    >
      <svg
        viewBox="0 0 260 150"
        className={compact ? "h-28 w-full max-w-[220px]" : "h-40 w-full max-w-[280px] sm:h-48"}
        role="img"
        aria-label={`Animated demonstration for ${animationKey.replace(/_/g, " ")}`}
      >
        {/* Floor / Mat Reference Line */}
        <line
          x1="20"
          y1="130"
          x2="240"
          y2="130"
          stroke="var(--border-strong)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {renderPose(animationKey, active)}
      </svg>

      {/* Live Inhale / Exhale Breathing Cadence Indicator */}
      <div className="mt-2 flex w-full items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-xs">
        <div
          className={`flex items-center gap-1.5 font-medium transition-colors duration-500 ${
            phase === "inhale"
              ? "text-[var(--accent-ink)]"
              : "text-[var(--text-tertiary)]"
          }`}
        >
          <span
            className={`inline-block h-2 w-2 rounded-full transition-transform duration-500 ${
              phase === "inhale"
                ? "scale-125 bg-[var(--accent)]"
                : "scale-90 bg-[var(--border-strong)]"
            }`}
          />
          <span>Inhale · {inhalePhase.replace(/^inhale\s+/i, "")}</span>
        </div>
        <div
          className={`flex items-center gap-1.5 font-medium transition-colors duration-500 ${
            phase === "exhale"
              ? "text-[var(--info-ink)]"
              : "text-[var(--text-tertiary)]"
          }`}
        >
          <span>Exhale · {exhalePhase.replace(/^exhale\s+/i, "")}</span>
          <span
            className={`inline-block h-2 w-2 rounded-full transition-transform duration-500 ${
              phase === "exhale"
                ? "scale-125 bg-[var(--info)]"
                : "scale-90 bg-[var(--border-strong)]"
            }`}
          />
        </div>
      </div>
    </div>
  );
}

const STROKE_STYLE = {
  stroke: "var(--accent)",
  strokeWidth: 7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  fill: "none",
  transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)",
};

const LIMB_SECONDARY = {
  ...STROKE_STYLE,
  stroke: "var(--text-primary)",
  strokeWidth: 6.5,
};

function renderPose(key: ExerciseAnimationKey, active: boolean) {
  switch (key) {
    case "pushup": {
      const yOff = active ? 22 : 0;
      return (
        <g>
          {/* Head */}
          <circle
            cx={182}
            cy={74 + yOff}
            r={11}
            fill="var(--accent)"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
          {/* Body line (shoulders -> hips -> ankles) */}
          <line x1={168} y1={84 + yOff} x2={60} y2={122} {...STROKE_STYLE} />
          {/* Arms */}
          <polyline
            points={
              active
                ? `165,${86 + yOff} 150,${112 + yOff * 0.4} 168,128`
                : `165,${86 + yOff} 166,108 168,128`
            }
            {...LIMB_SECONDARY}
          />
          {/* Feet */}
          <line x1={60} y1={122} x2={52} y2={129} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "squat": {
      const hipY = active ? 95 : 74;
      const hipX = active ? 105 : 126;
      const headY = active ? 48 : 28;
      const headX = active ? 128 : 130;
      return (
        <g>
          <circle
            cx={headX}
            cy={headY}
            r={11}
            fill="var(--accent)"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
          {/* Torso */}
          <line x1={headX - 2} y1={headY + 13} x2={hipX} y2={hipY} {...STROKE_STYLE} />
          {/* Extended balance arms */}
          <line
            x1={headX - 2}
            y1={headY + 20}
            x2={active ? 168 : 146}
            y2={active ? headY + 24 : headY + 46}
            {...LIMB_SECONDARY}
          />
          {/* Legs (hip -> knee -> ankle) */}
          <polyline
            points={`${hipX},${hipY} ${active ? 142 : 134},${active ? 98 : 102} 130,128`}
            {...LIMB_SECONDARY}
          />
          <polyline
            points={`${hipX},${hipY} ${active ? 132 : 124},${active ? 100 : 102} 118,128`}
            {...STROKE_STYLE}
          />
        </g>
      );
    }

    case "lunge": {
      const drop = active ? 22 : 0;
      return (
        <g>
          <circle
            cx={126}
            cy={30 + drop}
            r={11}
            fill="var(--accent)"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
          <line x1={126} y1={43 + drop} x2={124} y2={78 + drop} {...STROKE_STYLE} />
          {/* Front leg */}
          <polyline
            points={`124,${78 + drop} ${active ? 158 : 146},${active ? 98 : 102} 158,128`}
            {...LIMB_SECONDARY}
          />
          {/* Back leg */}
          <polyline
            points={`124,${78 + drop} ${active ? 102 : 108},${active ? 116 : 105} 82,128`}
            {...STROKE_STYLE}
          />
          {/* Arms */}
          <polyline
            points={`125,${50 + drop} 145,${64 + drop} 154,${54 + drop}`}
            {...LIMB_SECONDARY}
          />
        </g>
      );
    }

    case "plank": {
      const breathLift = active ? -3 : 0;
      return (
        <g>
          <circle
            cx={192}
            cy={88 + breathLift}
            r={11}
            fill="var(--accent)"
            style={{ transition: "all 900ms ease-in-out" }}
          />
          <line x1={178} y1={96 + breathLift} x2={56} y2={120} {...STROKE_STYLE} />
          {/* Forearms on mat */}
          <polyline points={`175,${98 + breathLift} 175,127 196,127`} {...LIMB_SECONDARY} />
          {/* Core stability highlight line */}
          <line
            x1={108}
            y1={115}
            x2={146}
            y2={108}
            stroke="var(--info)"
            strokeWidth="3"
            strokeDasharray="4 4"
            opacity={active ? 0.9 : 0.45}
            style={{ transition: "opacity 900ms ease-in-out" }}
          />
          <line x1={56} y1={120} x2={52} y2={128} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "row": {
      const pullY = active ? 76 : 106;
      const pullX = active ? 132 : 148;
      return (
        <g>
          <circle cx={166} cy={46} r={11} fill="var(--accent)" />
          {/* Hinged torso */}
          <line x1={156} y1={56} x2={104} y2={82} {...STROKE_STYLE} />
          {/* Bent knees */}
          <polyline points="104,82 116,106 108,128" {...LIMB_SECONDARY} />
          <polyline points="104,82 102,106 96,128" {...STROKE_STYLE} />
          {/* Rowing arm + dumbbell */}
          <polyline points={`146,62 ${active ? 124 : 148},${active ? 54 : 84} ${pullX},${pullY}`} {...LIMB_SECONDARY} />
          <rect
            x={pullX - 9}
            y={pullY - 4}
            width={18}
            height={8}
            rx={4}
            fill="var(--info)"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </g>
      );
    }

    case "curl": {
      const handX = active ? 148 : 142;
      const handY = active ? 56 : 96;
      return (
        <g>
          <circle cx={128} cy={28} r={11} fill="var(--accent)" />
          <line x1={128} y1={41} x2={128} y2={84} {...STROKE_STYLE} />
          <line x1={128} y1={84} x2={118} y2={128} {...LIMB_SECONDARY} />
          <line x1={128} y1={84} x2={138} y2={128} {...STROKE_STYLE} />
          {/* Bicep curl arm */}
          <polyline points={`132,48 138,76 ${handX},${handY}`} {...LIMB_SECONDARY} />
          <circle
            cx={handX}
            cy={handY}
            r={6}
            fill="var(--info)"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </g>
      );
    }

    case "press": {
      const handY = active ? 18 : 48;
      return (
        <g>
          <circle cx={130} cy={38} r={11} fill="var(--accent)" />
          <line x1={130} y1={50} x2={130} y2={90} {...STROKE_STYLE} />
          <line x1={130} y1={90} x2={118} y2={128} {...LIMB_SECONDARY} />
          <line x1={130} y1={90} x2={142} y2={128} {...STROKE_STYLE} />
          {/* Overhead pressing arms */}
          <polyline points={`122,55 ${active ? 110 : 104},${active ? 36 : 56} 108,${handY}`} {...LIMB_SECONDARY} />
          <polyline points={`138,55 ${active ? 150 : 156},${active ? 36 : 56} 152,${handY}`} {...LIMB_SECONDARY} />
          <line
            x1={96}
            y1={handY}
            x2={164}
            y2={handY}
            stroke="var(--info)"
            strokeWidth="5"
            strokeLinecap="round"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </g>
      );
    }

    case "hinge": {
      const headX = active ? 166 : 132;
      const headY = active ? 62 : 28;
      const hipX = active ? 104 : 126;
      const hipY = active ? 76 : 78;
      return (
        <g>
          <circle
            cx={headX}
            cy={headY}
            r={11}
            fill="var(--accent)"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
          <line x1={headX - 8} y1={headY + 10} x2={hipX} y2={hipY} {...STROKE_STYLE} />
          <polyline points={`${hipX},${hipY} 118,104 118,128`} {...LIMB_SECONDARY} />
          <polyline points={`${hipX},${hipY} 126,104 128,128`} {...STROKE_STYLE} />
          {/* Arms sliding close to legs */}
          <line
            x1={headX - 12}
            y1={headY + 14}
            x2={active ? 142 : 134}
            y2={active ? 108 : 92}
            {...LIMB_SECONDARY}
          />
          <circle
            cx={active ? 142 : 134}
            cy={active ? 110 : 94}
            r={6}
            fill="var(--info)"
            style={{ transition: "all 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </g>
      );
    }

    case "bridge": {
      const hipY = active ? 88 : 122;
      return (
        <g>
          <circle cx={68} cy={120} r={10} fill="var(--accent)" />
          {/* Shoulders -> Hips -> Knees -> Feet */}
          <polyline points={`82,124 134,${hipY} 174,94 184,128`} {...STROKE_STYLE} />
          <line x1={90} y1={126} x2={140} y2={126} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "jumping_jack": {
      return (
        <g>
          <circle cx={130} cy={28} r={11} fill="var(--accent)" />
          <line x1={130} y1={41} x2={130} y2={84} {...STROKE_STYLE} />
          {/* Arms open / down */}
          <line x1={130} y1={48} x2={active ? 94 : 114} y2={active ? 16 : 78} {...LIMB_SECONDARY} />
          <line x1={130} y1={48} x2={active ? 166 : 146} y2={active ? 16 : 78} {...LIMB_SECONDARY} />
          {/* Legs wide / together */}
          <line x1={130} y1={84} x2={active ? 98 : 122} y2={128} {...STROKE_STYLE} />
          <line x1={130} y1={84} x2={active ? 162 : 138} y2={128} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "mountain_climber": {
      return (
        <g>
          <circle cx={188} cy={74} r={10} fill="var(--accent)" />
          <line x1={174} y1={82} x2={98} y2={104} {...STROKE_STYLE} />
          <line x1={170} y1={84} x2={176} y2={128} {...LIMB_SECONDARY} />
          {/* Alternating driven knee */}
          <polyline
            points={active ? "98,104 142,102 126,126" : "98,104 76,116 56,128"}
            {...LIMB_SECONDARY}
          />
          <polyline
            points={active ? "98,104 74,116 54,128" : "98,104 140,104 128,126"}
            {...STROKE_STYLE}
          />
        </g>
      );
    }

    case "burpee": {
      return active ? (
        <g>
          <circle cx={130} cy={22} r={11} fill="var(--accent)" />
          <line x1={130} y1={34} x2={130} y2={78} {...STROKE_STYLE} />
          <line x1={130} y1={42} x2={108} y2={12} {...LIMB_SECONDARY} />
          <line x1={130} y1={42} x2={152} y2={12} {...LIMB_SECONDARY} />
          <line x1={130} y1={78} x2={118} y2={116} {...STROKE_STYLE} />
          <line x1={130} y1={78} x2={142} y2={116} {...LIMB_SECONDARY} />
        </g>
      ) : (
        <g>
          <circle cx={186} cy={88} r={10} fill="var(--accent)" />
          <line x1={172} y1={96} x2={60} y2={124} {...STROKE_STYLE} />
          <line x1={168} y1={98} x2={170} y2={128} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "yoga_down_dog": {
      const peakY = active ? 46 : 54;
      return (
        <g>
          <circle cx={154} cy={84} r={10} fill="var(--accent)" />
          <polyline points={`188,128 124,${peakY} 66,128`} {...STROKE_STYLE} />
          <polyline points={`182,128 124,${peakY + 4} 74,128`} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "yoga_cobra": {
      const liftY = active ? 68 : 96;
      return (
        <g>
          <circle
            cx={182}
            cy={liftY - 12}
            r={10}
            fill="var(--accent)"
            style={{ transition: "all 800ms ease-in-out" }}
          />
          <path
            d={`M 56 126 Q 130 126 174 ${liftY}`}
            {...STROKE_STYLE}
          />
          <line x1={168} y1={liftY + 6} x2={172} y2={128} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "yoga_warrior": {
      const sink = active ? 8 : 0;
      return (
        <g>
          <circle cx={130} cy={30 + sink} r={11} fill="var(--accent)" />
          <line x1={130} y1={42 + sink} x2={130} y2={82 + sink} {...STROKE_STYLE} />
          {/* Wide arms */}
          <line x1={74} y1={52 + sink} x2={186} y2={52 + sink} {...LIMB_SECONDARY} />
          {/* Warrior stance */}
          <polyline points={`130,${82 + sink} 166,${94 + sink} 174,128`} {...STROKE_STYLE} />
          <line x1={130} y1={82 + sink} x2={80} y2={128} {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "mobility_cat_cow": {
      const spineCtrlY = active ? 62 : 104;
      return (
        <g>
          <circle
            cx={182}
            cy={active ? 88 : 76}
            r={10}
            fill="var(--accent)"
            style={{ transition: "all 800ms ease-in-out" }}
          />
          {/* Arched vs rounded spine */}
          <path d={`M 88 88 Q 130 ${spineCtrlY} 168 88`} {...STROKE_STYLE} />
          {/* Arms & thighs */}
          <line x1={168} y1={88} x2={170} y2={128} {...LIMB_SECONDARY} />
          <polyline points="88,88 88,126 62,126" {...LIMB_SECONDARY} />
        </g>
      );
    }

    case "mobility_stretch":
    default: {
      return (
        <g>
          <circle cx={154} cy={active ? 44 : 68} r={10} fill="var(--accent)" />
          <line x1={144} y1={active ? 54 : 74} x2={106} y2={92} {...STROKE_STYLE} />
          {/* Reaching thoracic opener arm */}
          <line
            x1={140}
            y1={active ? 58 : 76}
            x2={active ? 156 : 152}
            y2={active ? 16 : 126}
            {...LIMB_SECONDARY}
          />
          {/* Lunge legs */}
          <polyline points="106,92 146,102 156,128" {...STROKE_STYLE} />
          <line x1={106} y1={92} x2={64} y2={128} {...LIMB_SECONDARY} />
        </g>
      );
    }
  }
}
