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
interface Identifier {
  parent: { type: string; object?: Identifier; id?: { type: string } };
}
interface Context {
  report: (diagnostic: { node: Param; messageId: string; data: { name: string } }) => void;
  sourceCode: {
    getDeclaredVariables: (node: Node) => { name: string; references: { identifier: Identifier }[] }[];
  };
}

const NAMES = new Set(["props", "args"]);

// `(options: { a: A; b: B })` as the only parameter, under any name. A named type may be a row passed whole.
const isInlineObject = (id: Param) => id.typeAnnotation?.typeAnnotation.type === "TSTypeLiteral";
const isArray = (id: Param) => id.typeAnnotation?.typeAnnotation.type === "TSArrayType";

// `o.x`, `const { x } = o`, `{ ...o }`. An object only handed on (`body: o`, `return o`) stays whole.
function isTakenApart(identifier: Identifier): boolean {
  const { parent } = identifier;
  switch (parent.type) {
    case "MemberExpression":
      return parent.object === identifier;
    case "VariableDeclarator":
      return parent.id?.type === "ObjectPattern";
    case "SpreadElement":
    case "JSXSpreadAttribute":
      return true;
    default:
      return false;
  }
}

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
    const takesApart = (node: Node, name: string) =>
      context.sourceCode
        .getDeclaredVariables(node)
        .some(variable => variable.name === name && variable.references.some(r => isTakenApart(r.identifier)));
    const check = (node: Node) => {
      for (const param of node.params) {
        const id = param.type === "AssignmentPattern" ? param.left : param;
        if (id?.type !== "Identifier" || !id.name) continue;
        if (
          (NAMES.has(id.name) && !isArray(id)) ||
          (node.params.length === 1 && isInlineObject(id) && takesApart(node, id.name))
        ) {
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
