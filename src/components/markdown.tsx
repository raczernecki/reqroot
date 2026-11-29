import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";

/**
 * Renderowanie treści od modelu jako Markdown.
 *
 * Bezpieczeństwo: react-markdown NIE renderuje surowego HTML-a (nie dodajemy rehype-raw),
 * a domyślny `urlTransform` wycina niebezpieczne schematy (np. `javascript:`). Treść od modelu
 * jest niezaufana, więc te dwie właściwości to nasza ochrona przed XSS.
 *
 * Bez "use client": komponent działa i w Server Components (analiza), i w Client Components (pogłębienie).
 */
export function Markdown({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div className={`prose prose-sm max-w-none dark:prose-invert prose-pre:p-0 prose-pre:bg-transparent prose-code:before:content-none prose-code:after:content-none ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          a: (props) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
          pre: (props) => <pre {...props} className="overflow-x-auto rounded-md text-[13px]" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
