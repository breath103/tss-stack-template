import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import destructurePropsInSignature from "./destructure-props-in-signature.js";

RuleTester.describe = describe;
RuleTester.it = it;

const errors = [{ messageId: "destructure" }];

new RuleTester().run("destructure-props-in-signature", destructurePropsInSignature, {
  valid: [
    { code: "function F({ a }: P) { return a; }", filename: "t.ts" },
    { code: "const F = ({ x }: A) => x;", filename: "t.ts" },
    { code: "function F(e: Event) { e.preventDefault(); }", filename: "t.ts" },
    { code: "function F(properties: P) { return properties.a; }", filename: "t.ts" },
    { code: "function F({ a }: { a: string }) { return a; }", filename: "t.ts" },
    { code: "function main(args: string[]) { return args.length; }", filename: "t.ts" },
    { code: "const send = (input: { a: string }) => post({ body: input });", filename: "t.ts" },
    { code: "function define(def: { a: string }) { return def; }", filename: "t.ts" },
    { code: "const byId = (a: { id: string }, b: { id: string }) => a.id < b.id;", filename: "t.ts" },
  ],
  invalid: [
    { code: "function F(props: P) { return props.a; }", filename: "t.ts", errors },
    { code: "function F(props: P) { const { a } = props; return a; }", filename: "t.ts", errors },
    { code: "const F = (args: A) => args.x;", filename: "t.ts", errors },
    { code: "const F = function (args: A) { return args.x; };", filename: "t.ts", errors },
    { code: "function F(props: P) { return <C {...props} />; }", filename: "t.tsx", errors },
    { code: "function F(props) {}", filename: "t.ts", errors },
    { code: "function F(options: { a: string }) { const { a } = options; return a; }", filename: "t.ts", errors },
    { code: "class C { m(input: { a: string }) { return input.a; } }", filename: "t.ts", errors },
    { code: "const F = (whatever: { a: string } = { a: '' }) => whatever.a;", filename: "t.ts", errors },
    { code: "const F = (input: { a: string }) => ({ ...input, b: 1 });", filename: "t.ts", errors },
    { code: "function F(input: { a: string }) { send(input); return input.a; }", filename: "t.ts", errors },
    { code: "function F(props: P = {}) { return props.a; }", filename: "t.ts", errors },
  ],
});
