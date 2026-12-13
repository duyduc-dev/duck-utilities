// i18n-ignore-file: names of programming languages
export interface CodeLanguage {
  label: string;
  value: string;
}

export const codeLanguages: CodeLanguage[] = [
  // named by `editor:plainText`; the others are names, written the same in every language
  { label: "", value: "plaintext" },
  { label: "Bash", value: "bash" },
  { label: "C", value: "c" },
  { label: "C#", value: "csharp" },
  { label: "C++", value: "cpp" },
  { label: "CSS", value: "css" },
  { label: "Go", value: "go" },
  { label: "HTML", value: "html" },
  { label: "Java", value: "java" },
  { label: "JavaScript", value: "javascript" },
  { label: "JSON", value: "json" },
  { label: "Kotlin", value: "kotlin" },
  { label: "Markdown", value: "markdown" },
  { label: "PHP", value: "php" },
  { label: "Python", value: "python" },
  { label: "R", value: "r" },
  { label: "Ruby", value: "ruby" },
  { label: "Rust", value: "rust" },
  { label: "SQL", value: "sql" },
  { label: "Swift", value: "swift" },
  { label: "TypeScript", value: "typescript" },
  { label: "XML", value: "xml" },
  { label: "YAML", value: "yaml" },
];

/** Highlight colours for the token classes lowlight puts on the code. */
export const codeHighlightClasses =
  "**:[.hljs-comment,.hljs-quote]:text-muted-foreground **:[.hljs-keyword,.hljs-selector-tag,.hljs-doctag,.hljs-type]:text-[#d73a49] dark:**:[.hljs-keyword,.hljs-selector-tag,.hljs-doctag,.hljs-type]:text-[#ee6960] **:[.hljs-string,.hljs-regexp,.hljs-meta_.hljs-string]:text-[#032f62] dark:**:[.hljs-string,.hljs-regexp,.hljs-meta_.hljs-string]:text-[#3593ff] **:[.hljs-number,.hljs-literal,.hljs-attr,.hljs-attribute,.hljs-variable,.hljs-operator]:text-[#005cc5] dark:**:[.hljs-number,.hljs-literal,.hljs-attr,.hljs-attribute,.hljs-variable,.hljs-operator]:text-[#6596cf] **:[.hljs-title,.hljs-section]:text-[#6f42c1] dark:**:[.hljs-title,.hljs-section]:text-[#a77bfa] **:[.hljs-built_in,.hljs-symbol]:text-[#e36209] **:[.hljs-name]:text-[#22863a] **:[.hljs-emphasis]:italic **:[.hljs-strong]:font-bold";
