import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import scriptShebang from "./script-shebang.js";

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester().run("script-shebang", scriptShebang, {
  valid: [
    { code: "#!/usr/bin/env -S node --import tsx\nmain();", filename: "scripts/run.ts" },
    { code: "#!/usr/bin/env node\nmain();", filename: "scripts/hook.mts" },
    { code: "main();", filename: "scripts/run.ts" },
    { code: "#!/usr/bin/env tsx\nmain();", filename: "bin/run.js" },
  ],
  invalid: [
    { code: "#!/usr/bin/env tsx\nmain();", filename: "scripts/run.ts", errors: [{ messageId: "shebang" }] },
    { code: "#!/usr/bin/env -S npx tsx\nmain();", filename: "scripts/run.ts", errors: [{ messageId: "shebang" }] },
    { code: "#!/usr/bin/env -S tsx\nmain();", filename: "scripts/run.mts", errors: [{ messageId: "shebang" }] },
  ],
});
