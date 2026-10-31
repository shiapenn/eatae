/** ## Modification Guide: link rendering only; never normalize or rewrite legal wording. */
import Markdown from "react-markdown";
import { CONTACT_HREF, SITE_CONTACT } from "@/config/contact";

function linkPlainEmails(text: string) {
  // Skip existing Markdown links; all other email tokens become contact-setting links.
  return text
    .split(/(\[[^\]]*\]\([^)]*\))/g)
    .map((part) =>
      /^\[/.test(part)
        ? part
        : part.replace(
            /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
            (email) => `[${email}](${CONTACT_HREF})`
          )
    )
    .join("");
}

export function LegalText({ text, markdown = false }: { text: string; markdown?: boolean }) {
  if (markdown)
    return (
      <Markdown
        components={{
          a: ({ href, children }) => (
            <a
              href={href?.startsWith("mailto:") ? CONTACT_HREF : href}
              className="text-primary underline"
            >
              {children}
            </a>
          ),
          h3: ({ children }) => (
            <h3 className="font-serif text-lg font-semibold text-foreground mt-6 mb-3">
              {children}
            </h3>
          ),
          h1: ({ children }) => (
            <p className="font-serif text-xl font-semibold text-foreground mb-4">{children}</p>
          ),
          h2: ({ children }) => (
            <h2 className="font-serif text-xl font-semibold text-foreground mt-8 mb-3">
              {children}
            </h2>
          ),
          p: ({ children }) => <p className="mb-3">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-2 mb-4">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 space-y-2 mb-4">{children}</ol>,
        }}
      >
        {linkPlainEmails(text)}
      </Markdown>
    );
  return (
    <>
      {text.split(SITE_CONTACT.email).map((part, i) => (
        <span key={i}>
          {i > 0 && (
            <a href={CONTACT_HREF} className="text-primary underline">
              {SITE_CONTACT.email}
            </a>
          )}
          {part}
        </span>
      ))}
    </>
  );
}
