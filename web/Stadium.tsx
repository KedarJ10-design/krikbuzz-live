import { memo } from "react"

// Decorative night ground. Keep the score itself as selectable, accessible text.
export const Stadium = memo(function Stadium() {
  return (
    <svg
      className="ground"
      viewBox="0 0 1100 280"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#071c40" />
          <stop offset=".57" stopColor="#205286" />
          <stop offset=".8" stopColor="#0d213a" />
        </linearGradient>
        <linearGradient id="grass" x2=".1" y2="1">
          <stop stopColor="#569570" />
          <stop offset=".6" stopColor="#165659" />
          <stop offset="1" stopColor="#102a40" />
        </linearGradient>
        <linearGradient id="shade">
          <stop stopColor="#071931" />
          <stop offset=".33" stopColor="#091d39" stopOpacity=".98" />
          <stop offset=".61" stopColor="#0a2144" stopOpacity=".68" />
          <stop offset="1" stopColor="#092143" stopOpacity=".05" />
        </linearGradient>
        <radialGradient id="flare">
          <stop stopColor="#fff" />
          <stop offset=".19" stopColor="#dbf5ff" stopOpacity=".92" />
          <stop offset=".43" stopColor="#62b8ff" stopOpacity=".46" />
          <stop offset="1" stopColor="#478cff" stopOpacity="0" />
        </radialGradient>
        <pattern
          id="crowd"
          width="73"
          height="18"
          patternUnits="userSpaceOnUse"
        >
          <rect width="73" height="18" fill="#112d50" />
          {Array.from({ length: 113 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 23.73) % 73}
              cy={(i * i * 4.23) % 18}
              r={i % 6 === 0 ? 1.1 : 0.74}
              opacity={0.3 + (i % 7) * 0.08}
              fill={
                [
                  "#60a2cc",
                  "#24304b",
                  "#a4c2df",
                  "#c3ecff",
                  "#3260a0",
                  "#ffcc91",
                  "#082042",
                ][i % 7]
              }
            />
          ))}
        </pattern>
        <pattern id="bulbs" width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="2.5" cy="2.5" r="2" fill="white" />
        </pattern>
        <g id="tower">
          <path d="M-4 0L-8 120H8L4 0Z" fill="#0b2037" stroke="#446895" />
          {Array.from({ length: 8 }, (_, i) => (
            <path
              key={i}
              d={"M-5 " + i * 14 + " l10 14 m0 -14 l-10 14"}
              stroke="#527497"
            />
          ))}
          <g transform="rotate(10)">
            <path
              d="M-28 10L-230 209H55L28 10Z"
              fill="#daffff"
              opacity=".055"
            />
            <rect
              x="-29"
              y="-13"
              width="58"
              height="26"
              fill="#4479ae"
              stroke="#08192d"
              strokeWidth="3"
            />
            <rect x="-28" y="-12" width="56" height="24" fill="url(#bulbs)" />
            <ellipse rx="125" ry="95" fill="url(#flare)" opacity=".84" />
            <ellipse rx="88" ry="5" fill="url(#flare)" />
          </g>
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0H1100V280H0Z" />
      {Array.from({ length: 65 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 177.43) % 1100}
          cy={(i * i * 6.1) % 150}
          r={i % 4 === 0 ? 1 : 0.5}
          fill="white"
          opacity=".33"
        />
      ))}
      <use href="#tower" transform="translate(642 92) scale(-.58 .58)" />
      <use href="#tower" transform="translate(813 88) scale(.61)" />
      <use href="#tower" transform="translate(997 52) scale(1.1)" />
      <path
        d="M0 86Q740 245 1100 100V240H0"
        fill="url(#crowd)"
        stroke="#142942"
        strokeWidth="8"
      />
      <path
        d="M0 90Q740 249 1100 104 M0 146Q740 249 1100 147"
        fill="none"
        stroke="#60abed"
        strokeWidth="4"
      />
      <path
        d="M0 90Q740 249 1100 104 M0 146Q740 249 1100 147"
        fill="none"
        stroke="#d5f9ff"
        strokeDasharray="9 2"
        strokeWidth="2"
      />
      <path
        d="M400 185Q875 237 1100 179"
        stroke="#0c1e41"
        strokeWidth="9"
        fill="none"
      />
      <path
        d="M400 185Q875 237 1100 179"
        stroke="#498fff"
        strokeDasharray="28 4"
        strokeWidth="6"
        fill="none"
      />
      <ellipse
        cx="722"
        cy="278"
        rx="505"
        ry="66"
        fill="url(#grass)"
        stroke="#a1dce1"
        strokeWidth="2"
      />
      {Array.from({ length: 14 }, (_, i) => (
        <path
          key={i}
          d={
            "M" +
            (505 + i * 32) +
            " 224 l" +
            (i - 6) * 16 +
            " 56 h47 l" +
            (6 - i) * 16 +
            " -56Z"
          }
          fill="#acd490"
          opacity=".105"
        />
      ))}
      <path
        d="M742 228L811 228L905 263L633 263Z"
        fill="#cdb783"
        opacity=".44"
      />
      <ellipse
        cx="770"
        cy="256"
        rx="228"
        ry="30"
        fill="none"
        stroke="#d9edf2"
        strokeDasharray="6 4"
        opacity=".45"
      />
      <path d="M0 0H1100V280H0Z" fill="url(#shade)" />
    </svg>
  )
})
