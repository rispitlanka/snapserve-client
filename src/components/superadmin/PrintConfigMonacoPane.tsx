"use client";

import { useTheme } from "@/context/ThemeContext";
import dynamic from "next/dynamic";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[min(560px,72vh)] items-center justify-center text-sm text-gray-500 dark:text-gray-400">
      Loading editor…
    </div>
  ),
});

export type PrintConfigMonacoPaneProps = {
  value: string;
  onChange: (value: string) => void;
  onMountEditor?: (editor: {
    getAction: (id: string) => { run: () => Promise<unknown> } | null | undefined;
  }) => void;
};

export default function PrintConfigMonacoPane({
  value,
  onChange,
  onMountEditor,
}: PrintConfigMonacoPaneProps) {
  const { theme } = useTheme();
  const themeName = theme === "dark" ? "vs-dark" : "vs";

  return (
    <div className="h-[min(560px,72vh)] overflow-hidden">
      <MonacoEditor
        height="560px"
        language="html"
        theme={themeName}
        value={value}
        onChange={(next) => onChange(next ?? "")}
        onMount={(editor) => onMountEditor?.(editor)}
        options={{
          automaticLayout: true,
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          fontSize: 13,
          lineNumbers: "on",
          folding: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          smoothScrolling: true,
          wordWrap: "on",
          formatOnPaste: true,
          tabSize: 2,
          insertSpaces: true,
        }}
      />
    </div>
  );
}
