import { parseAltaMarkdown, type Block, type Inline } from "./alta-markdown";

function InlineView({ nodes }: { nodes: Inline[] }) {
  return nodes.map((node, i) => {
    switch (node.type) {
      case "text":
        return <span key={i}>{node.value}</span>;
      case "strong":
        return <strong key={i} className="font-semibold text-white">{node.value}</strong>;
      case "em":
        return <em key={i}>{node.value}</em>;
      case "code":
        return <code key={i} className="rounded bg-white/10 px-1 py-0.5 text-[12px]">{node.value}</code>;
      case "link":
        return (
          <a key={i} href={node.href} className="text-brand-300 underline-offset-2 hover:underline">
            {node.value}
          </a>
        );
      default: {
        const exhaustive: never = node;
        return exhaustive;
      }
    }
  });
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "p":
      return <p className="text-sm leading-relaxed text-gray-200"><InlineView nodes={block.children} /></p>;
    case "h":
      return <h3 className="font-display text-sm font-semibold tracking-tight text-white"><InlineView nodes={block.children} /></h3>;
    case "ul":
      return (
        <ul className="list-disc space-y-1.5 pl-4 text-sm leading-relaxed text-gray-200">
          {block.items.map((item, i) => <li key={i}><InlineView nodes={item} /></li>)}
        </ul>
      );
    case "ol":
      return (
        <ol className="list-decimal space-y-1.5 pl-4 text-sm leading-relaxed text-gray-200">
          {block.items.map((item, i) => <li key={i}><InlineView nodes={item} /></li>)}
        </ol>
      );
    case "table":
      return (
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[28rem] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-white/10 bg-white/5">
                {block.headers.map((header, i) => (
                  <th key={i} className="px-3 py-2 font-medium text-gray-400">
                    <InlineView nodes={header} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-b border-white/5 last:border-0">
                  {row.map((cell, c) => {
                    const header = block.headers[c]?.map(node => node.value).join("") ?? "";
                    const isResult = header === "Result";
                    return (
                      <td
                        key={c}
                        className={`px-3 py-2 align-top ${c === 0 ? "whitespace-nowrap font-medium text-white" : isResult ? "font-display text-base font-medium text-white" : "text-gray-200"}`}
                      >
                        <InlineView nodes={cell} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default: {
      const exhaustive: never = block;
      return exhaustive;
    }
  }
}

export function AltaMessage({ content }: { content: string }) {
  return (
    <div className="space-y-3">
      {parseAltaMarkdown(content).map((block, i) => <BlockView key={i} block={block} />)}
    </div>
  );
}
