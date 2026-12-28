interface Param {
  type: string;
  name?: string;
  left?: Param;
  typeAnnotation?: { typeAnnotation: { type: string } } | null;
}
interface Node {
  type: string;
  params: Param[];
}
interface Context {
  report: (diagnostic: { node: Param; messageId: string; data: { name: string } }) => void;
}

const NAMES = new Set(["props", "args"]);

// `(options: { a: A; b: B })` as the only parameter, under any name. A named type may be a row passed whole.
const isInlineObject = (id: Param) => id.typeAnnotation?.typeAnnotation.type === "TSTypeLiteral";
const isArray = (id: Param) => id.typeAnnotation?.typeAnnotation.type === "TSArrayType";

const rule = {
  meta: {
    type: "suggestion",
    docs: { description: "Destructure a single object parameter, and any `props` / `args`, in the function signature" },
    messages: {
      destructure:
        "Destructure `{{name}}` in the signature — `({ a, b }: Props)` — instead of reading `{{name}}.x`, destructuring it in the body, or spreading it.",
    },
    schema: [],
  },
  create(context: Context) {
    const check = (node: Node) => {
      for (const param of node.params) {
        const id = param.type === "AssignmentPattern" ? param.left : param;
        if (id?.type !== "Identifier" || !id.name) continue;
        if ((NAMES.has(id.name) && !isArray(id)) || (node.params.length === 1 && isInlineObject(id))) {
          context.report({ node: param, messageId: "destructure", data: { name: id.name } });
        }
      }
    };
    return {
      FunctionDeclaration: check,
      FunctionExpression: check,
      ArrowFunctionExpression: check,
    };
  },
};

export default rule;
