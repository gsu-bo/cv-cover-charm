import { expect, test } from "bun:test";
import { applyForestFlowCoverDefaults } from "../../src/components/cover/forest-flow-cover-defaults";
import { graphicCandidateFixture } from "../fixtures/docx-next/graphic-candidate";

test("the legacy Gallery date uses a safe default inset without moving saved positions", () => {
  const date = graphicCandidateFixture("gallery").cover.blocks.find((b) => b.id === "ortDatum");
  if (!date) throw Error("Gallery fixture must include the date block");
  const standard = applyForestFlowCoverDefaults("gallery", date, {});
  expect(standard.style.x).toBe(112);
  expect(standard.style.w).toBe(date.style.w);
  const edited = { ...date, style: { ...date.style, x: 104 } };
  expect(applyForestFlowCoverDefaults("gallery", edited, { ortDatum: { x: 104 } }).style.x).toBe(104);
});
