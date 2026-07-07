import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MathExpression } from "./math-expression";

describe("MathExpression", () => {
  it("renders LaTeX as KaTeX HTML and accessible MathML", () => {
    const html = renderToStaticMarkup(
      <MathExpression latex={"x_{k+1} = x_k - \\eta \\nabla f(x_k)"} />,
    );

    expect(html).toContain("class=\"katex\"");
    expect(html).toContain("<math");
    expect(html).not.toContain("<code");
  });
});
