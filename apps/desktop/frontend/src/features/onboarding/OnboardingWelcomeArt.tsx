/** App mark whose three curved blades draw in, then a slow light spark runs along the center blade. */
export function OnboardingWelcomeArt() {
  return (
    <div className="relative" aria-hidden="true">
      <div className="setup-welcome-mark-glow pointer-events-none absolute inset-[-28%] rounded-[40px]" />
      <svg
        className="setup-welcome-mark relative size-36 drop-shadow-[0_24px_48px_rgba(0,0,0,0.45)] [@media(min-height:640px)]:size-[196px]"
        viewBox="0 0 1024 1024"
        fill="none"
      >
        <defs>
          <linearGradient id="setup-qt-tile" x1="512" y1="0" x2="512" y2="1024" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#29292B" />
            <stop offset="50%" stopColor="#131314" />
            <stop offset="100%" stopColor="#020203" />
          </linearGradient>
          <linearGradient id="setup-qt-rim" x1="80" y1="40" x2="944" y2="984" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.72" />
            <stop offset="18%" stopColor="#BEBEBE" stopOpacity="0.32" />
            <stop offset="50%" stopColor="#4A4A4C" stopOpacity="0.14" />
            <stop offset="82%" stopColor="#8A8A8E" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#E6E6E4" stopOpacity="0.60" />
          </linearGradient>
          <linearGradient id="setup-qt-ivory" x1="160" y1="840" x2="860" y2="170" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D2D0C9" />
            <stop offset="22%" stopColor="#F6F3EC" />
            <stop offset="52%" stopColor="#EFECE3" />
            <stop offset="82%" stopColor="#FAF8F2" />
            <stop offset="100%" stopColor="#E3DFD4" />
          </linearGradient>
          <linearGradient id="setup-qt-flank-l" x1="180" y1="680" x2="600" y2="160" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#191A1C" />
            <stop offset="38%" stopColor="#404246" />
            <stop offset="76%" stopColor="#585A60" />
            <stop offset="100%" stopColor="#2A2B2E" />
          </linearGradient>
          <linearGradient id="setup-qt-flank-r" x1="420" y1="860" x2="840" y2="340" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#131416" />
            <stop offset="38%" stopColor="#323438" />
            <stop offset="76%" stopColor="#4F5157" />
            <stop offset="100%" stopColor="#222326" />
          </linearGradient>
        </defs>
        <g transform="translate(512, 512) scale(0.84) translate(-512, -512)">
          <rect
            x="6"
            y="6"
            width="1012"
            height="1012"
            rx="236"
            fill="url(#setup-qt-tile)"
            stroke="url(#setup-qt-rim)"
            strokeWidth="18"
          />
          {/* Filled calligraphic blades fading in once as outlines finish drawing */}
          <path
            className="setup-letter"
            style={{ animationDelay: "0.95s" }}
            d="M 176 664 C 282 612, 326 522, 360 404 C 396 280, 468 192, 594 170 C 492 222, 444 306, 412 426 C 378 550, 316 640, 176 664 Z"
            fill="url(#setup-qt-flank-l)"
          />
          <path
            className="setup-letter"
            style={{ animationDelay: "1.08s" }}
            d="M 430 854 C 532 802, 580 718, 612 598 C 646 474, 708 384, 848 360 C 742 412, 698 502, 664 620 C 628 744, 556 832, 430 854 Z"
            fill="url(#setup-qt-flank-r)"
          />
          <path
            className="setup-letter"
            style={{ animationDelay: "0.82s" }}
            d="M 140 834 C 308 784, 404 674, 466 504 C 526 338, 610 218, 884 184 C 716 238, 620 348, 558 518 C 498 684, 414 804, 140 834 Z"
            fill="url(#setup-qt-ivory)"
          />
          {/* Animated stroke outlines */}
          <path
            className="setup-wire setup-wire-a"
            pathLength="1"
            stroke="#F3F0E8"
            strokeOpacity="0.85"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M 140 834 C 308 784, 404 674, 466 504 C 526 338, 610 218, 884 184 C 716 238, 620 348, 558 518 C 498 684, 414 804, 140 834 Z"
          />
          <path
            className="setup-wire setup-wire-c"
            pathLength="1"
            stroke="#A4A6AC"
            strokeOpacity="0.6"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M 176 664 C 282 612, 326 522, 360 404 C 396 280, 468 192, 594 170 C 492 222, 444 306, 412 426 C 378 550, 316 640, 176 664 Z"
          />
          <path
            className="setup-wire setup-wire-f"
            pathLength="1"
            stroke="#A4A6AC"
            strokeOpacity="0.6"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M 430 854 C 532 802, 580 718, 612 598 C 646 474, 708 384, 848 360 C 742 412, 698 502, 664 620 C 628 744, 556 832, 430 854 Z"
          />
          {/* Traveling light spark along the center blade */}
          <path
            className="setup-wire-spark"
            pathLength="1"
            style={{ strokeWidth: 16 }}
            d="M 192 812 C 338 754, 422 648, 488 492 C 550 342, 636 242, 830 198"
          />
        </g>
      </svg>
    </div>
  );
}
