import type { ReactNode } from 'react';
import type { ActionType } from '../../src/git/types';

function glyph(children: ReactNode): ReactNode {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const REFRESH_ICON = glyph(
  <>
    <path d="M13 8a5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5" />
    <path d="M6 1.5 8 3 6 4.5" />
  </>
);

export const SETTINGS_ICON = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

export const PLUS_ICON = glyph(<path d="M8 3v10M3 8h10" />);
export const MINUS_ICON = glyph(<path d="M3 8h10" />);
export const CLOSE_ICON = glyph(<path d="M4 4l8 8M12 4l-8 8" />);
export const CHEVRON_RIGHT_ICON = glyph(<path d="M6 4l4 4-4 4" />);
export const FILE_ICON = glyph(
  <>
    <path d="M4 1.5h5l3 3v10H4z" />
    <path d="M9 1.5v3h3" />
  </>
);

export const STAGE_ALL_ICON = glyph(
  <>
    <path d="M2.5 8.5 5.5 11.5 10 5" />
    <path d="M10.5 11.5h3M12 10v3" />
  </>
);

export const TRASH_ICON = glyph(
  <>
    <path d="M3 4.5h10" />
    <path d="M6.5 4.5V3h3v1.5" />
    <path d="M4.5 4.5l.7 8a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.7-8" />
    <path d="M6.8 7v4M9.2 7v4" />
  </>
);

export const PIN_ICON = glyph(
  <>
    <path d="M9.5 2.5l4 4" />
    <path d="M11 4 8.5 6.5 5 7.5 3.5 9l3.5 3.5L8.5 11l1-3.5L12 5" />
    <path d="M5.5 10.5 2.5 13.5" />
  </>
);

export const COPY_ICON = glyph(
  <>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
    <path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
  </>
);

export const UNDO_ICON = glyph(
  <>
    <path d="M5 4 2.5 6.5 5 9" />
    <path d="M2.5 6.5H9a4 4 0 0 1 0 8H6" />
  </>
);

export const UNDO_COMMIT_ICON = glyph(
  <>
    <path d="M12 7H4.5" />
    <path d="M8 3.5 4.5 7 8 10.5" />
    <path d="M2.5 13.5h11" />
    <circle cx="8" cy="13.5" r="1.3" />
  </>
);

export const OPEN_FILE_ICON = glyph(
  <>
    <path d="M3 1.5h6l3 3v10H3z" />
    <path d="M9 1.5v3h3" />
    <path d="M5.5 8h5" />
    <path d="M8.5 6 10.5 8l-2 2" />
  </>
);

export const SPARKLE_ICON = glyph(
  <>
    <path d="M6.5 1.5 7.7 4.8 11 6 7.7 7.2 6.5 10.5 5.3 7.2 2 6l3.3-1.2L6.5 1.5Z" />
    <path d="M12 9.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z" />
  </>
);

export const FLAG_ICON = glyph(
  <>
    <path d="M4 14V2.5" />
    <path d="M4 3h7l-1.5 2.5L11 8H4" />
  </>
);

export const EYE_ICON = glyph(
  <>
    <path d="M1.5 8S3.8 4 8 4s6.5 4 6.5 4-2.3 4-6.5 4S1.5 8 1.5 8Z" />
    <circle cx="8" cy="8" r="1.9" />
  </>
);

export const USER_ICON = glyph(
  <>
    <circle cx="8" cy="5" r="2.6" />
    <path d="M2.8 13.5a5.2 5.2 0 0 1 10.4 0" />
  </>
);

export const CLOCK_ICON = glyph(
  <>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 4.8v3.4l2.2 1.3" />
  </>
);

export const TAG_ICON = glyph(
  <>
    <path d="M2.5 2.5h5l6 6-5 5-6-6v-5Z" />
    <circle cx="5.4" cy="5.4" r="0.8" />
  </>
);

export const EXTERNAL_LINK_ICON = glyph(
  <>
    <path d="M9.5 2.5h4v4" />
    <path d="M13.5 2.5 7.5 8.5" />
    <path d="M12 9.5v3.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3.5" />
  </>
);

export const SYNC_ICON = glyph(
  <>
    <path d="M3 8a5 5 0 0 1 10 0" />
    <path d="M11 6l2 2 2-2" />
    <path d="M13 8a5 5 0 0 1-10 0" />
    <path d="M1 10l2-2 2 2" />
  </>
);

export const PULL_ICON = glyph(
  <>
    <path d="M8 3v9" />
    <path d="M4.5 8.5 8 12l3.5-3.5" />
  </>
);

export const PUSH_ICON = glyph(
  <>
    <path d="M8 13V4" />
    <path d="M4.5 7.5 8 4l3.5 3.5" />
  </>
);

const PUBLISH_ICON = glyph(
  <>
    <path d="M8 10V3" />
    <path d="M5.5 5.5 8 3l2.5 2.5" />
    <path d="M3 10.5v2.5h10v-2.5" />
  </>
);

export const ACTION_ICONS: Record<ActionType, ReactNode> = {
  createBranch: PLUS_ICON,
  checkout: glyph(
    <>
      <path d="M2.5 8h7" />
      <path d="M6.5 5 9.5 8l-3 3" />
      <path d="M12.5 3v10" />
    </>
  ),
  pull: PULL_ICON,
  push: PUSH_ICON,
  publishBranch: PUBLISH_ICON,
  sync: SYNC_ICON,
  merge: glyph(
    <>
      <path d="M2.5 12h11" />
      <path d="M10.5 9.5 13 12l-2.5 2.5" />
      <path d="M4.5 2.5v6a3.5 3.5 0 0 0 3.5 3.5h1.5" />
      <path d="M7.5 9.5 9.5 12l-2 2.5" />
    </>
  ),
  reset: glyph(
    <>
      <path d="M3 8a5 5 0 0 0 5 5 5 5 0 0 0 5-5 5 5 0 0 0-5-5" />
      <path d="M10 1.5 8 3l2 1.5" />
    </>
  ),
  forcePush: glyph(
    <>
      <path d="M4 9.5 8 5.5l4 4" />
      <path d="M4 13l4-4 4 4" />
    </>
  ),
  deleteBranch: glyph(
    <>
      <path d="M3 4.5h10" />
      <path d="M6.5 4.5V3h3v1.5" />
      <path d="M4.5 4.5l.7 8a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.7-8" />
      <path d="M6.8 7v4M9.2 7v4" />
    </>
  ),
  renameBranch: glyph(
    <>
      <path d="M3 13l1-3 7-7 2 2-7 7-3 1Z" />
      <path d="M9.5 4.5l2 2" />
    </>
  ),
  mergeRequest: glyph(
    <>
      <circle cx="4" cy="10.5" r="1.6" />
      <circle cx="12" cy="10.5" r="1.6" />
      <path d="M4 9V4.5h8V9" />
      <path d="M9.5 6.5 12 9l2.5-2.5" />
    </>
  ),
  createTag: glyph(
    <>
      <path d="M2.5 2.5h5l6 6-5 5-6-6v-5Z" />
      <circle cx="5.4" cy="5.4" r="0.9" />
    </>
  ),
  stashApply: glyph(<path d="M6 4l5 4-5 4V4Z" />),
  stashPop: glyph(<path d="M10 4 5 8l5 4V4Z" />),
  stashDrop: CLOSE_ICON,
  cherryPick: glyph(
    <>
      <path d="M4 13V7a3 3 0 0 1 3-3h5" />
      <path d="M9.5 1.5 12 4 9.5 6.5" />
    </>
  ),
  pushTag: PUSH_ICON,
  deleteTag: CLOSE_ICON,
  deleteRemoteTag: CLOSE_ICON
};
