import { useId } from "react";
import { Home, LocateFixed, Maximize2, ShieldCheck } from "lucide-react";
import { phoneLocation, POLICE_STATION } from "./phoneExperience";
import { usePhonePerson } from "./phoneProfile";
import type { SessionSnapshot } from "./types";
export function PhoneMap({
  snapshot,
  expanded = false,
  onExpand,
  police = false,
}: {
  snapshot: SessionSnapshot | null;
  expanded?: boolean;
  onExpand?: () => void;
  /** Show the nearest police station and the way from her to it. */
  police?: boolean;
}) {
  const person = usePhonePerson();
  const location = phoneLocation(snapshot),
    id = useId().replaceAll(":", "");
  return (
    <div className={`cg-map ${expanded ? "is-expanded" : ""}`}>
      <svg
        className="cg-map-art"
        viewBox="0 0 420 400"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label={`Map showing ${person.first} near ${location.place}${police ? ` and ${POLICE_STATION.name}` : ""} and the home area`}
      >
        <defs>
          <pattern
            id={`${id}-blocks`}
            width="64"
            height="58"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-18)"
          >
            <rect width="64" height="58" fill="#f4f2e9" />
            <rect x="8" y="8" width="46" height="39" rx="6" fill="#e9e7dc" />
            <path
              d="M0 0H64M0 0V58"
              fill="none"
              stroke="#fffef9"
              strokeWidth="9"
            />
          </pattern>
          <radialGradient id={`${id}-zone`}>
            <stop stopColor="#b8d3a2" stopOpacity=".14" />
            <stop offset="1" stopColor="#86b678" stopOpacity=".2" />
          </radialGradient>
          <filter
            id={`${id}-shadow`}
            x="-80%"
            y="-80%"
            width="260%"
            height="260%"
          >
            <feDropShadow
              dx="0"
              dy="4"
              stdDeviation="5"
              floodColor="#173e2c"
              floodOpacity=".2"
            />
          </filter>
        </defs>
        <rect width="420" height="400" fill={`url(#${id}-blocks)`} />
        <path
          d="M-20 21C63-10 160-17 206 17S216 108 174 137S61 174 30 136S-17 70-20 21"
          fill="#d7e2c4"
        />
        <path
          d="M375-28C319 10 347 54 389 86S450 144 418 201"
          fill="none"
          stroke="#b8d8d1"
          strokeWidth="48"
        />
        <path
          d="M374-28C319 10 347 54 389 86S450 144 418 201"
          fill="none"
          stroke="#d5e8e0"
          strokeWidth="20"
        />
        <path
          d="M-10 296C94 266 111 177 186 180S292 240 436 193"
          fill="none"
          stroke="#dfddcf"
          strokeWidth="24"
        />
        <path
          d="M-10 296C94 266 111 177 186 180S292 240 436 193"
          fill="none"
          stroke="#fffdf5"
          strokeWidth="17"
        />
        <path
          d="M53 412L154 287L234 222L300 100L342-20"
          fill="none"
          stroke="#ddd9c6"
          strokeWidth="28"
        />
        <path
          d="M53 412L154 287L234 222L300 100L342-20"
          fill="none"
          stroke="#f7edcc"
          strokeWidth="19"
        />
        <path
          d="M-2 205L82 224L164 236M194 412L224 316L319 290L426 331M186-10L228 61L306 91"
          fill="none"
          stroke="#fffef9"
          strokeWidth="12"
        />
        <path
          d="M40 80Q90 33 157 60T151 119Q96 154 47 122Z"
          fill="none"
          stroke="#b8cba3"
          strokeWidth="2"
          strokeDasharray="3 5"
        />
        {[
          [50, 50],
          [74, 118],
          [164, 37],
          [127, 89],
          [22, 104],
          [173, 103],
          [42, 330],
          [67, 346],
          [340, 257],
          [366, 276],
          [314, 329],
          [345, 352],
        ].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="8" fill="#b9cc9f" opacity=".58" />
            <circle cx={x - 2} cy={y - 2} r="4" fill="#cddbb7" />
          </g>
        ))}
        <circle
          cx="168"
          cy="255"
          r="112"
          fill={`url(#${id}-zone)`}
          stroke="#7f9e68"
          strokeWidth="1.5"
          strokeDasharray="5 5"
        />
        <path
          d={`M168 255Q199 277 233 240T${location.x} ${location.y}`}
          fill="none"
          stroke="#70976a"
          strokeWidth="3"
          strokeDasharray="4 6"
          opacity=".65"
        />
        <g
          fill="#8c9583"
          fontFamily="Inter,system-ui,sans-serif"
          fontSize="10"
          letterSpacing="1.4"
        >
          <text x="64" y="89" textAnchor="middle">
            <tspan x="101">BOTANIC</tspan>
            <tspan x="101" dy="14">
              GARDENS
            </tspan>
          </text>
          <text
            x="299"
            y="357"
            textAnchor="middle"
            fontSize="9"
            letterSpacing="2"
          >
            TANGLIN
          </text>
        </g>
        <g
          fill="#9b9c8c"
          fontFamily="Inter,system-ui,sans-serif"
          fontSize="8.5"
        >
          <text x="254" y="196" transform="rotate(9 254 196)">
            Willow Road
          </text>
          <text x="113" y="318" transform="rotate(-50 113 318)">
            Garden Lane
          </text>
        </g>
        <g transform="translate(168 255)">
          <circle r="15" fill="#fffef7" stroke="#d1dcc5" />
          <path
            d="M-6 1V7H6V1M-8 0L0-7L8 0M-2 7V2H2V7"
            stroke="#6c8c5c"
            strokeWidth="1.7"
            strokeLinecap="round"
            fill="none"
          />
        </g>
        {police && (
          <g className="cg-police-marker">
            <path
              d={`M${location.x} ${location.y}Q${(location.x + POLICE_STATION.x) / 2 + 18} ${(location.y + POLICE_STATION.y) / 2 + 10} ${POLICE_STATION.x} ${POLICE_STATION.y}`}
              fill="none"
              stroke="#3c6fb4"
              strokeWidth="3"
              strokeDasharray="5 6"
            />
            <g
              transform={`translate(${POLICE_STATION.x} ${POLICE_STATION.y})`}
              filter={`url(#${id}-shadow)`}
            >
              <circle r="19" fill="#fffef8" />
              <circle r="15" fill="#2f5ea3" />
              <path
                d="M0-8L7-5V0C7 4 4 7 0 9C-4 7-7 4-7 0V-5Z"
                fill="#fffef8"
              />
              <text
                y="34"
                textAnchor="middle"
                fill="#2f5ea3"
                fontFamily="Inter,system-ui,sans-serif"
                fontSize="10"
                fontWeight="650"
              >
                Police
              </text>
            </g>
          </g>
        )}
        <g
          transform={`translate(${location.x} ${location.y})`}
          className="cg-person-marker"
          filter={`url(#${id}-shadow)`}
        >
          <circle r="29" fill="#325d48" opacity=".1" />
          <circle r="23" fill="#fffef8" />
          <circle r="18" fill="#315b45" />
          <text
            y="5"
            textAnchor="middle"
            fill="#fffef8"
            fontFamily="Inter,system-ui,sans-serif"
            fontSize="12"
            fontWeight="650"
          >
            {person.initials}
          </text>
          <circle
            cx="16"
            cy="15"
            r="6"
            fill="#76a06a"
            stroke="#fffef8"
            strokeWidth="2.5"
          />
        </g>
      </svg>
      <div className="cg-map-top">
        <span>
          <ShieldCheck size={13} />
          Home area
        </span>
        {onExpand && (
          <button
            type="button"
            aria-label={expanded ? "Close full map" : "Expand location map"}
            onClick={onExpand}
          >
            <Maximize2 size={16} />
          </button>
        )}
      </div>
      <div className="cg-map-key">
        <i />
        Home area boundary
      </div>
      <button
        type="button"
        className="cg-locate"
        aria-label={`Center on ${person.first}`}
        onClick={(e) => {
          e.currentTarget
            .closest(".cg-map")
            ?.querySelector(".cg-person-marker")
            ?.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 500 });
        }}
      >
        <LocateFixed size={19} />
      </button>
      {!expanded && (
        <div className="cg-location-card">
          <span className="cg-avatar">{person.initials}</span>
          <div>
            <strong>{person.name}</strong>
            <span>{location.place}</span>
          </div>
          <span className="cg-distance">
            <Home size={13} />
            {location.distance}
          </span>
        </div>
      )}
    </div>
  );
}
