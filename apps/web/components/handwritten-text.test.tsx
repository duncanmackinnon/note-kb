import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HandwrittenText } from "./handwritten-text";

describe("HandwrittenText", () => {
  it("renders plain text when disabled", () => {
    const html = renderToStaticMarkup(<HandwrittenText text="Gradient descent" />);

    expect(html).toBe("Gradient descent");
  });

  it("adds deterministic handwritten word spans when enabled", () => {
    const html = renderToStaticMarkup(<HandwrittenText text="Gradient descent" enabled />);

    expect(html).toContain("class=\"handwritten-text\"");
    expect(html).toContain("class=\"handwritten-word\"");
    expect(html).toContain("--rotate:");
  });
});
