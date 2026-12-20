import ReactMarkdown from "react-markdown";

/** User-written Markdown. Raw HTML is skipped (react-markdown never injects it) and links open in a new tab. */
export function Markdown({ children }: Readonly<{ children: string }>) {
  return (
    <div className="md">
      <ReactMarkdown
        skipHtml
        components={{
          a: ({ href, children: label }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
