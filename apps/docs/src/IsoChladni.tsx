/** Isometric blueprint-style figure of how a Chladni plate works. */
export function IsoChladni() {
  return (
    <svg
      className="iso"
      viewBox="0 0 560 460"
      role="img"
      aria-label="Diagram: a tone drives a vibrating plate; sand settles on the still nodal lines of the standing wave"
    >
      <defs>
        <pattern id="iso-dots" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1.2" cy="1.2" r="1.2" />
        </pattern>
      </defs>
      <rect width="560" height="460" fill="url(#iso-dots)" className="iso-grid" />

      <g fill="none" stroke="currentColor" strokeWidth="1.4">
        {/* plate: isometric disc with a thin wall */}
        <path d="M140,214 A160,92 0 0 0 460,214" />
        <path d="M140,200 L140,214 M460,200 L460,214" />
        <ellipse cx="300" cy="200" rx="160" ry="92" className="iso-fill" />
        <ellipse cx="300" cy="200" rx="160" ry="92" />

        {/* nodal-line rings on the plate face */}
        <ellipse cx="300" cy="200" rx="112" ry="64" strokeDasharray="2 4" />
        <ellipse cx="300" cy="200" rx="64" ry="37" strokeDasharray="2 4" />

        {/* sand settled along the nodal lines */}
        <g stroke="none" className="iso-sand">
          <circle cx="364" cy="200" r="1.7" />
          <circle cx="355" cy="218" r="1.7" />
          <circle cx="332" cy="232" r="1.7" />
          <circle cx="300" cy="237" r="1.7" />
          <circle cx="268" cy="232" r="1.7" />
          <circle cx="245" cy="218" r="1.7" />
          <circle cx="236" cy="200" r="1.7" />
          <circle cx="245" cy="182" r="1.7" />
          <circle cx="268" cy="168" r="1.7" />
          <circle cx="300" cy="163" r="1.7" />
          <circle cx="332" cy="168" r="1.7" />
          <circle cx="355" cy="182" r="1.7" />
          <circle cx="340" cy="200" r="1.7" />
          <circle cx="322" cy="219" r="1.7" />
          <circle cx="300" cy="223" r="1.7" />
          <circle cx="278" cy="219" r="1.7" />
          <circle cx="260" cy="200" r="1.7" />
          <circle cx="278" cy="181" r="1.7" />
          <circle cx="300" cy="177" r="1.7" />
          <circle cx="322" cy="181" r="1.7" />
          {/* strays still wandering the antinodes */}
          <circle cx="392" cy="172" r="1.3" opacity="0.45" />
          <circle cx="208" cy="228" r="1.3" opacity="0.45" />
          <circle cx="255" cy="152" r="1.3" opacity="0.45" />
          <circle cx="375" cy="232" r="1.3" opacity="0.45" />
          <circle cx="180" cy="186" r="1.3" opacity="0.45" />
          <circle cx="410" cy="205" r="1.3" opacity="0.45" />
        </g>

        {/* driver cylinder centred below the plate, rod up to the underside */}
        <path d="M300,306 L300,330" />
        <ellipse cx="300" cy="338" rx="28" ry="11" />
        <path d="M272,338 L272,382 M328,338 L328,382" />
        <path d="M272,382 A28,11 0 0 0 328,382" />

        {/* tone source box feeding the driver */}
        <rect x="36" y="320" width="96" height="60" rx="8" />
        <path d="M48,350 c8,-16 16,-16 24,0 s16,16 24,0 s16,-16 24,0" />
        <path d="M132,344 L266,352" strokeDasharray="4 4" />

        {/* standing wave: sine + mirrored envelope centred above the plate */}
        <path d="M210,58 h180" strokeDasharray="3 5" opacity="0.5" />
        <path d="M210,58 c15,-30 45,-30 60,0 c15,30 45,30 60,0 c15,-30 45,-30 60,0" />
        <path
          d="M210,58 c15,30 45,30 60,0 c15,-30 45,-30 60,0 c15,30 45,30 60,0"
          strokeDasharray="4 3"
          opacity="0.55"
        />
        <path d="M210,52 l0,12 M270,52 l0,12 M330,52 l0,12 M390,52 l0,12" opacity="0.5" />
        <path d="M240,40 L240,120" strokeDasharray="4 4" opacity="0.5" />
        <path d="M360,40 L360,104" strokeDasharray="4 4" opacity="0.5" />
      </g>

      {/* labels with leader lines */}
      <g className="iso-leaders" stroke="currentColor" strokeWidth="1">
        <path d="M84,306 L84,318" />
        <path d="M330,360 L418,360" />
        <path d="M462,196 L470,184" />
        <path d="M368,180 L444,120" />
        <path d="M120,194 L138,196" />
      </g>
      <g className="iso-labels">
        <text x="36" y="298">
          SIGNAL
        </text>
        <text x="424" y="364">
          DRIVER
        </text>
        <text x="476" y="180">
          METAL PLATE
        </text>
        <text x="450" y="112">
          SAND
        </text>
        <text x="210" y="30">
          STANDING WAVE
        </text>
        <text x="20" y="196">
          NODES
        </text>
        <text x="24" y="450" className="iso-fig">
          FIG.001 · CHLADNI PLATE
        </text>
      </g>
    </svg>
  );
}
