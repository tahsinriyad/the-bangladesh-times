// Custom reaction icons for The Bangladesh Times, drawn in the site's
// own red/green palette — TBT red #dd080c and TBT green #095220.
// No platform pictographs are used: every icon is a small flat SVG with a
// white outline so it stays legible on light backgrounds and on the
// red selected-state button alike.
//
//   Like  — green thumbs-up hand
//   Love  — red heart
//   Care  — green smiling face with closed happy eyes and a small red heart
//   Angry — red face with slanted brows and a frown

export type ReactionKind = "like" | "love" | "care" | "angry";

const GREEN = "#095220";
const RED = "#dd080c";
const OUTLINE = "#ffffff";

function LikeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M7 10v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h2.76a2 2 0 0 0 1.79-1.11L12 2.5c.28-.6.9-.9 1.55-.72.75.2 1.2.93 1.08 1.7L14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H7"
        fill={GREEN}
        stroke={OUTLINE}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LoveIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.04 3 5.5l7 7Z"
        fill={RED}
        stroke={OUTLINE}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CareIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="12"
        cy="11"
        r="8.5"
        fill={GREEN}
        stroke={OUTLINE}
        strokeWidth="1.4"
      />
      <path
        d="M7.5 9.5c.8-1 2.2-1 3 0M13.5 9.5c.8-1 2.2-1 3 0"
        fill="none"
        stroke={OUTLINE}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M8.5 13.5c1 1.1 2.2 1.6 3.5 1.6s2.5-.5 3.5-1.6"
        fill="none"
        stroke={OUTLINE}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M14.6 17.2c.5-.5 1-.7 1.5-.7s1 .2 1.5.7c.6.6.6 1.4 0 1.9l-1.5 1.4-1.5-1.4c-.6-.5-.6-1.3 0-1.9Z"
        fill={RED}
        stroke={OUTLINE}
        strokeWidth="0.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AngryIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill={RED}
        stroke={OUTLINE}
        strokeWidth="1.4"
      />
      <path
        d="M6.5 9.5 10 11M17.5 9.5 14 11"
        fill="none"
        stroke={OUTLINE}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="8.5" cy="13" r="1" fill={OUTLINE} />
      <circle cx="15.5" cy="13" r="1" fill={OUTLINE} />
      <path
        d="M8.5 17.5c1-1.2 2.2-1.8 3.5-1.8s2.5.6 3.5 1.8"
        fill="none"
        stroke={OUTLINE}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ReactionIcon({
  kind,
  className,
}: {
  kind: ReactionKind;
  className?: string;
}) {
  switch (kind) {
    case "like":
      return <LikeIcon className={className} />;
    case "love":
      return <LoveIcon className={className} />;
    case "care":
      return <CareIcon className={className} />;
    case "angry":
      return <AngryIcon className={className} />;
  }
}
