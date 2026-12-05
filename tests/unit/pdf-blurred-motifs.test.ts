import { expect, test } from "bun:test";
import { normalizeBlurredPdfMotifs } from "../../src/lib/pdf-blurred-motifs";

function fixture(overrides: Record<string, string> = {}, supported = true) {
  const changed: Record<string, string> = {};
  const image = {
    alt: "",
    src: "",
    style: {},
    decode: () => (supported ? Promise.resolve() : Promise.reject(new Error("unsupported"))),
  };
  const children: unknown[] = [];
  const element = {
    children,
    textContent: "",
    append: (child: unknown) => children.push(child),
    style: { setProperty: (key: string, value: string) => (changed[key] = value) },
  };
  const style = {
    filter: "blur(12px)",
    display: "block",
    backgroundImage: "none",
    backgroundColor: "rgb(255, 255, 255)",
    width: "94px",
    height: "64px",
    borderTopLeftRadius: "50%",
    borderTopRightRadius: "50%",
    borderBottomLeftRadius: "50%",
    borderBottomRightRadius: "50%",
    ...overrides,
  };
  const root = {
    querySelectorAll: () => [element],
    ownerDocument: {
      defaultView: { getComputedStyle: () => style },
      createElement: () => image,
    },
  } as unknown as HTMLElement;
  return { root, changed, image, children };
}

test("solid decorative blur keeps its position, rounds the shape, and adds an overscan area", async () => {
  const { root, changed, image, children } = fixture();
  await normalizeBlurredPdfMotifs(root);
  expect(children).toEqual([image]);
  expect(changed).toEqual({
    "background-color": "transparent",
    filter: "none",
    overflow: "visible",
  });
  expect(image.style).toMatchObject({
    left: "-48px",
    top: "-48px",
    width: "190px",
    height: "160px",
  });
  expect(decodeURIComponent(image.src)).toContain('rx="47" ry="32"');
  expect(decodeURIComponent(image.src)).toContain('stdDeviation="12"');
});

test("unhandled backgrounds and failed image decoding keep the original ornament", async () => {
  for (const setup of [
    fixture({ backgroundImage: "linear-gradient(red, blue)" }),
    fixture({ filter: "blur(12px) saturate(1.1)" }),
    fixture({}, false),
  ]) {
    await normalizeBlurredPdfMotifs(setup.root);
    expect(setup.changed).toEqual({});
    expect(setup.children).toEqual([]);
  }
});
