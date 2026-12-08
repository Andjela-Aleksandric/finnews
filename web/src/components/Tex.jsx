import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

// Matematički zapis formule podvučen realističnim žutim markerom.
export default function Tex({ tex, display = true, className = "" }) {
  const html = useMemo(
    () => katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: false, output: "html" }),
    [tex, display],
  );
  return (
    <span
      className={`formula-marker ${display ? "formula-marker-block" : "formula-marker-inline"} ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
