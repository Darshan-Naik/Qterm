import { createDeviceFlag } from "@/lib/deviceFlag";

/** Long lines wrap between words instead of running past the edge, in the review and in pull requests. */
export const wrapDiffLines = createDeviceFlag("qterm.diffWrapLines", false);

/** The review shows the old and the new version side by side. */
export const splitReview = createDeviceFlag("qterm.reviewSplit", false);
