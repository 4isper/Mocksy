import { describe, expect, it } from "vitest";
import {
  annotationFont,
  annotationTextBoxWidth,
  annotationTextLines,
  annotationTextMeasurer,
  wrapAnnotationText
} from "@/lib/render/annotationText";
import type { Annotation } from "@/lib/types/editor";

const measure = (charW: number) => (text: string) => text.length * charW;

function textAnnotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: "a1",
    type: "text",
    x: 0,
    y: 0,
    w: 0.3,
    h: 0,
    text: "",
    color: "#fff",
    strokeWidth: 0,
    fontSize: 16,
    ...overrides
  } as Annotation;
}

describe("wrapAnnotationText", () => {
  it("keeps short text on one line", () => {
    expect(wrapAnnotationText("Hello Mocksy", 240, measure(10))).toEqual(["Hello Mocksy"]);
  });

  it("hard-breaks on explicit newlines", () => {
    expect(wrapAnnotationText("first\nsecond", 1000, measure(10))).toEqual(["first", "second"]);
  });

  it("soft-wraps at spaces when the next word would overflow", () => {
    // 10px per char, 110px box: "alpha beta" (100px) fits, adding " gamma" (160px) does not.
    expect(wrapAnnotationText("alpha beta gamma delta", 110, measure(10))).toEqual(["alpha beta", "gamma delta"]);
  });

  it("drops hanging spaces at the wrap point", () => {
    expect(wrapAnnotationText("alpha beta", 50, measure(10))).toEqual(["alpha", "beta"]);
  });

  it("keeps a word wider than the box intact (CSS overflow-wrap: normal)", () => {
    expect(wrapAnnotationText("supercalifragilistic", 50, measure(10))).toEqual(["supercalifragilistic"]);
  });

  it("preserves multiple spaces inside a line", () => {
    expect(wrapAnnotationText("a  b", 40, measure(10))).toEqual(["a  b"]);
  });

  it("normalizes CRLF line endings", () => {
    expect(wrapAnnotationText("a\r\nb", 1000, measure(10))).toEqual(["a", "b"]);
  });

  it("keeps an empty text as a single empty line", () => {
    expect(wrapAnnotationText("", 100, measure(10))).toEqual([""]);
  });
});

describe("annotationTextBoxWidth", () => {
  it("is the annotation box width in reference px", () => {
    expect(annotationTextBoxWidth(textAnnotation({ w: 0.5 }))).toBe(400);
  });

  it("subtracts the background padding on both sides", () => {
    expect(annotationTextBoxWidth(textAnnotation({ w: 0.5, bgColor: "#000", bgPadding: 12 }))).toBe(376);
  });

  it("ignores bgPadding when there is no background", () => {
    expect(annotationTextBoxWidth(textAnnotation({ w: 0.5, bgPadding: 12 }))).toBe(400);
  });
});

describe("annotationFont", () => {
  it("builds the bold default and the italic normal variant", () => {
    expect(annotationFont(textAnnotation({ fontFamily: "Inter" }), 16)).toBe("bold 16px Inter");
    expect(annotationFont(textAnnotation({ fontWeight: "normal", fontStyle: "italic" }), 16)).toBe(
      "italic 400 16px Inter, system-ui, sans-serif"
    );
  });
});

describe("annotationTextLines", () => {
  it("lays text out in reference px so every renderer shares the same lines", () => {
    const a = textAnnotation({ w: 0.25, fontSize: 20, text: "hello world this is a long wrapping line" });
    // 0.25 × 800 = 200 ref px; fallback metric 0.6em/char = 12px in this env.
    expect(annotationTextLines(a)).toEqual(["hello world this", "is a long", "wrapping line"]);
  });

  it("narrows the wrap width by the background padding when bgColor is set", () => {
    const withBg = textAnnotation({ w: 0.25, fontSize: 20, bgColor: "#000", bgPadding: 50, text: "hello world this is a long wrapping line" });
    // Content width 200 - 100 = 100 ref px: fewer words fit per line.
    expect(annotationTextLines(withBg)).toEqual(["hello", "world", "this is", "a long", "wrapping", "line"]);
  });
});

describe("annotationTextMeasurer", () => {
  it("falls back to the 0.6em-per-char estimate without a 2D context", () => {
    const m = annotationTextMeasurer("bold 20px Inter", 20);
    expect(m("hello")).toBeCloseTo(5 * 20 * 0.6, 5);
  });
});
