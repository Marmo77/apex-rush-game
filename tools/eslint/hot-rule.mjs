// ESLint rule: functions annotated with `@hot` must not allocate.
// Put `@hot` in the comment directly above a function, method or variable declaration.

const ALLOCATING_METHODS = new Set([
  'map', 'filter', 'forEach', 'reduce', 'flatMap', 'slice', 'concat', 'splice',
  'split', 'join', 'bind', 'from', 'entries', 'keys', 'values', 'parse', 'stringify',
]); // prettier-ignore

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const WRAPPERS = new Set([
  'MethodDefinition', 'PropertyDefinition', 'Property', 'VariableDeclarator',
  'VariableDeclaration', 'ExportNamedDeclaration', 'ExportDefaultDeclaration',
]); // prettier-ignore

/** @type {import('eslint').Rule.RuleModule} */
export const noHotAlloc = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { alloc: '{{what}} allocates inside a @hot function.' },
  },
  create(context) {
    const { sourceCode } = context;
    let depth = 0; // >0 while inside a @hot function

    const isMarked = (node) => {
      for (let n = node; n; n = n.parent) {
        if (n !== node && !WRAPPERS.has(n.type)) return false;
        if (sourceCode.getCommentsBefore(n).some((c) => /@hot\b/.test(c.value))) return true;
      }
      return false;
    };
    const report = (node, what) => {
      // Throwing ends the frame anyway, so error construction is fine.
      const throwing = sourceCode.getAncestors(node).some((a) => a.type === 'ThrowStatement');
      if (depth > 0 && !throwing) context.report({ node, messageId: 'alloc', data: { what } });
    };
    const enter = (node) => {
      if (depth > 0) report(node, 'Closure');
      if (depth > 0 || isMarked(node)) depth++;
    };
    const exit = () => {
      if (depth > 0) depth--;
    };

    const visitors = {
      NewExpression: (n) => report(n, '`new`'),
      ObjectExpression: (n) => report(n, 'Object literal'),
      ArrayExpression: (n) => report(n, 'Array literal'),
      SpreadElement: (n) => report(n, 'Spread'),
      RestElement: (n) => report(n, 'Rest'),
      TemplateLiteral: (n) => report(n, 'Template string'),
      CallExpression(n) {
        const name = n.callee.type === 'MemberExpression' && n.callee.property.name;
        if (ALLOCATING_METHODS.has(name)) report(n, `.${name}()`);
      },
    };
    for (const type of FUNCTIONS) {
      visitors[type] = enter;
      visitors[`${type}:exit`] = exit;
    }
    return visitors;
  },
};

export default { rules: { 'no-hot-alloc': noHotAlloc } };
