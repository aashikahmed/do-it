const SIZE = 40;
const STEP = 48;
/** the day nobody got to: it stays empty, and the days after it count all the same */
const MISSED = 3;

/** A week of days, landing one after another. One stays empty and the rest carry on: the whole idea in two seconds. */
export function LandingDays() {
  return (
    <svg viewBox={`0 0 ${6 * STEP + SIZE} ${SIZE}`} className="w-full max-w-[340px] overflow-visible" aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <g key={i} transform={`translate(${i * STEP} 0)`}>
          <rect x={1.25} y={1.25} width={SIZE - 2.5} height={SIZE - 2.5} rx={10} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={2.5} />
          {i !== MISSED && (
            <g className="day-land" style={{ animationDelay: `${0.25 + i * 0.16}s` }}>
              <rect width={SIZE} height={SIZE} rx={11} fill={i === 6 ? "var(--color-sun)" : "#fff"} />
              <path d="M12 20.5l5.5 5.5L28.5 14.5" fill="none" stroke={i === 6 ? "var(--color-ink)" : "var(--color-blue)"} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}
