const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function monthYear(isoDate) {
  const [year, month] = String(isoDate || "").split("-");
  const index = Number(month) - 1;
  if (!year || index < 0 || index > 11) return "";
  return `${MONTHS[index]} ${year}`;
}

export function rankedContributors(people) {
  return [...(people || [])].sort((a, b) => {
    const byCount = (Number(b.mergedPRs) || 0) - (Number(a.mergedPRs) || 0);
    if (byCount !== 0) return byCount;
    return String(a.username || "").localeCompare(String(b.username || ""));
  });
}

export function visibleContributors(data) {
  const hidden = new Set(
    [data?.maintainer, ...(data?.maintainers || []).map((person) => person.username)]
      .filter(Boolean)
      .map((name) => String(name).toLowerCase()),
  );
  return (data?.contributors || []).filter((person) => !hidden.has(String(person.username || "").toLowerCase()));
}

export function shortMonth(isoDate) {
  const [year, month] = String(isoDate || "").split("-");
  const index = Number(month) - 1;
  if (!year || index < 0 || index > 11) return "";
  return `${SHORT_MONTHS[index]} ${year}`;
}

export function contributionCountLabel(count) {
  const total = Number(count) || 0;
  return total === 1 ? "1 PR merged" : `${total} PRs merged`;
}

export function firstContributionShareText({ maintainer, repoUrl }) {
  return [
    "My first contribution to Qterm just got merged!",
    "",
    "Happy to be part of an open-source project building a better terminal experience for developers.",
    "",
    `Thanks @${maintainer} for the warm welcome!`,
    "",
    repoUrl,
  ].join("\n");
}

export function tweetIntentUrl(text) {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
}

export function contributorDisplayName({ name, username } = {}) {
  const display = String(name || "").trim();
  if (display) return display;
  const login = String(username || "").trim();
  return login ? `@${login}` : "";
}

export function renderContributorCard({ username, name, mergedPRs, firstContribution, repoPath }) {
  const displayName = contributorDisplayName({ name, username });
  const safeName = escapeXml(displayName);
  const when = escapeXml(monthYear(firstContribution));
  const first = Number(mergedPRs) <= 1;
  const headline = first ? "Welcome to the family" : "Thanks for building Qterm";
  const detail = first ? `First contribution · ${when}` : `Qterm family · since ${when}`;
  const label = escapeXml(`${headline}. ${displayName}. ${first ? "First contribution" : "Qterm family"}. ${when}.`);
  const named = Boolean(String(name || "").trim());
  const nameFont = named ? "ui-sans-serif, system-ui, sans-serif" : "ui-monospace, ui-sans-serif, monospace";
  const nameSize = displayName.length > 32 ? 28 : displayName.length > 22 ? 32 : 36;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${label}">
  <title>${label}</title>
  <rect width="1200" height="630" fill="#141413"/>
  <g stroke="#f3f0e8" stroke-opacity="0.045" stroke-width="1">
    ${gridLines()}
  </g>
  <rect x="48" y="40" width="1104" height="550" rx="28" fill="#1c1c1b" stroke="#f3f0e8" stroke-opacity="0.14"/>
  ${qtermLogo(96, 76, 88)}
  <text x="204" y="130" fill="#8eb4ff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" letter-spacing="6">QTERM</text>
  <text x="96" y="250" fill="#f3f0e8" font-family="ui-sans-serif, system-ui, sans-serif" font-size="64" font-weight="600">${escapeXml(headline)}</text>
  <text x="96" y="330" fill="#f3f0e8" font-family="${nameFont}" font-size="${nameSize}">${safeName}</text>
  <text x="96" y="392" fill="#b9b5ab" font-family="ui-sans-serif, system-ui, sans-serif" font-size="26">${detail}</text>
  <text x="96" y="470" fill="#f3f0e8" font-family="ui-monospace, ui-sans-serif, monospace" font-size="28">"I helped build Qterm."</text>
  <text x="96" y="536" fill="#8d8a80" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">github.com/${escapeXml(repoPath)}</text>
</svg>
`;
}

function qtermLogo(x, y, size) {
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 1024 1024" fill="none">
    <defs>
      <linearGradient id="qt-card-tile" x1="512" y1="0" x2="512" y2="1024" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#29292B"/>
        <stop offset="50%" stop-color="#131314"/>
        <stop offset="100%" stop-color="#020203"/>
      </linearGradient>
      <linearGradient id="qt-card-rim" x1="80" y1="40" x2="944" y2="984" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.76"/>
        <stop offset="18%" stop-color="#BEBEBE" stop-opacity="0.34"/>
        <stop offset="50%" stop-color="#4A4A4C" stop-opacity="0.14"/>
        <stop offset="82%" stop-color="#8A8A8E" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#E6E6E4" stop-opacity="0.64"/>
      </linearGradient>
      <linearGradient id="qt-card-ivory" x1="160" y1="840" x2="860" y2="170" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#D2D0C9"/>
        <stop offset="22%" stop-color="#F6F3EC"/>
        <stop offset="52%" stop-color="#EFECE3"/>
        <stop offset="82%" stop-color="#FAF8F2"/>
        <stop offset="100%" stop-color="#E3DFD4"/>
      </linearGradient>
      <linearGradient id="qt-card-flank-l" x1="180" y1="680" x2="600" y2="160" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#191A1C"/>
        <stop offset="38%" stop-color="#404246"/>
        <stop offset="76%" stop-color="#585A60"/>
        <stop offset="100%" stop-color="#2A2B2E"/>
      </linearGradient>
      <linearGradient id="qt-card-flank-r" x1="420" y1="860" x2="840" y2="340" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#131416"/>
        <stop offset="38%" stop-color="#323438"/>
        <stop offset="76%" stop-color="#4F5157"/>
        <stop offset="100%" stop-color="#222326"/>
      </linearGradient>
    </defs>
    <g transform="translate(512, 512) scale(0.82) translate(-512, -512)">
      <rect x="6" y="6" width="1012" height="1012" rx="236" fill="url(#qt-card-tile)"/>
      <rect x="10" y="10" width="1004" height="1004" rx="232" stroke="url(#qt-card-rim)" stroke-width="18"/>
      <path d="M 176 664 C 282 612, 326 522, 360 404 C 396 280, 468 192, 594 170 C 492 222, 444 306, 412 426 C 378 550, 316 640, 176 664 Z" fill="url(#qt-card-flank-l)"/>
      <path d="M 430 854 C 532 802, 580 718, 612 598 C 646 474, 708 384, 848 360 C 742 412, 698 502, 664 620 C 628 744, 556 832, 430 854 Z" fill="url(#qt-card-flank-r)"/>
      <path d="M 140 834 C 308 784, 404 674, 466 504 C 526 338, 610 218, 884 184 C 716 238, 620 348, 558 518 C 498 684, 414 804, 140 834 Z" fill="url(#qt-card-ivory)"/>
    </g>
  </svg>`;
}

function gridLines() {
  const lines = [];
  for (let x = 0; x <= 1200; x += 48) {
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="630"/>`);
  }
  for (let y = 0; y <= 630; y += 48) {
    lines.push(`<line x1="0" y1="${y}" x2="1200" y2="${y}"/>`);
  }
  return lines.join("");
}
