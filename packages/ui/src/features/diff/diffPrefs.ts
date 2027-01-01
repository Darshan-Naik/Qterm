import { createDeviceFlag } from "@/lib/deviceFlag";
import { isTouch } from "@/lib/narrow";

/** Long lines wrap between words instead of running past the edge, in the review and in pull requests. On a phone most would run past it. */
export const wrapDiffLines = createDeviceFlag("qterm.diffWrapLines", isTouch());

/** The review shows the old and the new version side by side. */
export const splitReview = createDeviceFlag("qterm.reviewSplit", false);
