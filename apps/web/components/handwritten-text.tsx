import React, { type CSSProperties } from "react";

type HandwrittenTextProps = {
  text: string;
  enabled?: boolean;
};

export function HandwrittenText({ text, enabled = false }: HandwrittenTextProps) {
  if (!enabled) return <>{text}</>;

  return (
    <span className="handwritten-text" aria-label={text}>
      {text.split(/(\s+)/).map((token, index) => {
        if (!token.trim()) return token;

        const style = {
          "--rotate": `${jitter(index, token, 1.6)}deg`,
          "--lift": `${jitter(index + 17, token, 1.2)}px`,
          "--stretch": (1 + jitter(index + 31, token, 0.018)).toFixed(3),
        } as CSSProperties;

        return (
          <span
            aria-hidden="true"
            className="handwritten-word"
            key={`${token}-${index}`}
            style={style}
          >
            {token}
          </span>
        );
      })}
    </span>
  );
}

function jitter(index: number, token: string, range: number) {
  let hash = index * 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const normalized = (hash >>> 0) / 4294967295;
  return (normalized * 2 - 1) * range;
}
