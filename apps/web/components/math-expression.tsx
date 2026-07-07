"use client";

import katex from "katex";
import React, { useMemo } from "react";

export function MathExpression({ latex }: { latex: string }) {
  const html = useMemo(
    () =>
      katex.renderToString(latex, {
        displayMode: true,
        output: "htmlAndMathml",
        strict: "warn",
        throwOnError: false,
      }),
    [latex],
  );

  return (
    <div
      className="math-expression"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
