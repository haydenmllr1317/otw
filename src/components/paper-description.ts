import { createElement, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkBreaks from "remark-breaks";
const heading = ({ children }: { children?: ReactNode }) =>
  createElement("h3", null, children);
export default function PaperDescription({ children }: { children: string }) {
  return createElement(
    "div",
    { className: "paper-description" },
    createElement(
      Markdown,
      {
        remarkPlugins: [remarkBreaks],
        skipHtml: true,
        disallowedElements: ["img"],
        components: { h1: heading, h2: heading },
      },
      children,
    ),
  );
}
