import { memo, useState } from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";
import { CopyIcon } from "./Icons";

const highlighterStyle = {
  margin: 0,
  padding: "12px 14px 14px",
  background: "transparent",
  fontSize: "13px",
};

type CodeBlockProps = {
  language?: string;
  code: string;
};

function CodeBlock({ language = "text", code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="code-block">
      <div className="code-block-header">
        <span className="code-block-language">{language}</span>
        <button
          type="button"
          className="code-copy"
          onClick={() => void copyCode()}
          aria-label={copied ? "Copied code" : "Copy code"}
        >
          <CopyIcon size={13} />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <SyntaxHighlighter
        language={language}
        style={oneLight}
        customStyle={highlighterStyle}
        wrapLongLines
      >
        {code}
      </SyntaxHighlighter>
    </div>
  );
}

export default memo(CodeBlock);
