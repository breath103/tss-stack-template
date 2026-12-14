// A TypeScript file's `#!` line runs it through `node`, never `tsx` or `npx` directly:
// `#!/usr/bin/env tsx` fails with `env: tsx: No such file or directory` unless tsx is
// installed globally. Plain `node` is for a file that must start fast and imports nothing
// needing a transform (`scripts/hook_bash_policy.mts`).

import type { Context } from "./plugin-api.ts";

const ALLOWED = new Set(["#!/usr/bin/env -S node --import tsx", "#!/usr/bin/env node"]);

const rule = {
  meta: {
    type: "problem",
    docs: { description: "A TypeScript script's shebang runs it through node" },
    messages: {
      shebang: "Shebang `{{actual}}` needs a global tsx. Use `#!/usr/bin/env -S node --import tsx`.",
    },
    schema: [],
  },
  create(context: Context & { filename: string; sourceCode: { getText: () => string } }) {
    if (!/\.[cm]?tsx?$/.test(context.filename)) return {};
    return {
      Program(node: { type: string }) {
        const text = context.sourceCode.getText();
        if (!text.startsWith("#!")) return;
        const actual = text.slice(0, text.indexOf("\n")).trimEnd();
        if (!ALLOWED.has(actual)) context.report({ node, messageId: "shebang", data: { actual } });
      },
    };
  },
};

export default rule;
