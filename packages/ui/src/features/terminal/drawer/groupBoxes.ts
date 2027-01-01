import type { SplitLeaf, SplitNode } from "../../../store/types.ts";

/** A part of the panel, in shares of it. */
export type Box = { left: number; top: number; width: number; height: number };

const ALL: Box = { left: 0, top: 0, width: 1, height: 1 };

/**
 * Where each group and each divided part of the panel is. They are laid out side
 * by side from this rather than one inside the other: a split then leaves every
 * other group's terminal where it is on the page, at the size it has.
 */
export function groupBoxes(node: SplitNode, box: Box = ALL) {
  const groups: { pane: SplitLeaf; box: Box }[] = [];
  const splits: { split: Extract<SplitNode, { type: "split" }>; box: Box }[] = [];
  const visit = (at: SplitNode, { left, top, width, height }: Box) => {
    if (at.type === "leaf") {
      groups.push({ pane: at, box: { left, top, width, height } });
      return;
    }
    splits.push({ split: at, box: { left, top, width, height } });
    const across = at.direction === "horizontal";
    const w = across ? width * at.size : width;
    const h = across ? height : height * at.size;
    visit(at.children[0], { left, top, width: w, height: h });
    visit(
      at.children[1],
      across ? { left: left + w, top, width: width - w, height } : { left, top: top + h, width, height: height - h }
    );
  };
  visit(node, box);
  return { groups, splits };
}

export const boxStyle = (box: Box) => ({
  left: `${box.left * 100}%`,
  top: `${box.top * 100}%`,
  width: `${box.width * 100}%`,
  height: `${box.height * 100}%`,
});
