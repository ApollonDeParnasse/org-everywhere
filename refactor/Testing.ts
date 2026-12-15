import {
  overSome,
  forEach,
  includes,
  repeat,
  join,
  split,
  isString,
  negate,
  startsWith,
} from "lodash/fp";
import { pipe } from "fp-ts/function";
import { traverseArray, execute } from "fp-ts/State";
import {
  filter,
  map,
  head,
  dropLeft,
  dropRight,
  takeLeftWhile,
  match as matchArray,
} from "fp-ts/Array";
import {
  type NonEmptyArray,
  head as headForNonEmpty,
  last,
  flap,
} from "fp-ts/NonEmptyArray";
import { match } from "fp-ts/Option";
import { type ReadonlyNonEmptyArray } from "fp-ts/ReadonlyNonEmptyArray";
import {
  Project,
  SyntaxKind,
  SourceFile,
  Block,
  StatementedNode,
  ExpressionStatement,
  StringLiteral,
  CallExpression,
  PropertyAccessExpression,
  Node,
  Statement,
} from "ts-morph";
import {
  copyStatement,
  formatSourceFileText,
  reduceReplace,
  curriedFilterMap,
  reduceReplaceAllInSourceFile,
  reduceReplaceAll,
  unfold,
} from "./Utilities";

const replaceIndexingUsage = (value: string | Node): string => {
  const [str, copiedNode] = isString(value)
    ? [value, copyStatement(value)]
    : [value.getText(), value];
  if (!Node.isStatemented(copiedNode) && str.includes("await expect.element")) {
    return reduceReplaceAll(
      [
        ["[0]", ""],
        ["[1]", ""],
      ],
      str,
    );
  }

  if (Node.isStatemented(copiedNode)) {
    const replacementTuples: Array<[string, string]> = map(
      (descendant: Node): [string, string] => {
        return [descendant.getText(), replaceIndexingUsage(descendant)];
      },
    )(copiedNode.getStatements());
    return reduceReplaceAll(replacementTuples, str);
  }

  return reduceReplaceAll(
    [
      ["[0]", ".first()"],
      ["[1]", ".nth(1)"],
    ],
    str,
  );
};

const replaceFireEvent = (str: string): string => {
  return str.replaceAll("fireEvent", "await user");
};

const replaceUnusuableLocators = reduceReplaceAll([
  ["queryBy", "getBy"],
  ["queryAllBy", "getBy"],
  ["getAllByText", "getByText"],
  ["querySelectorAll", "getByTestId"],
  ["querySelector", "getByTestId"],
  ["getByPlaceholderText", "getByPlaceholder"],
]);

const replaceUnusuableObjects = reduceReplaceAll([
  ["document", "screen"],
  ["container", "screen"],
  ["userEvent", "user"],
]);

const replaceElementAssertions = (value: string | Node): string => {
  const [str, copiedNode] = isString(value)
    ? [value, copyStatement(value)]
    : [value.getText(), value];

  const descendants = [
    ...copiedNode.getDescendantsOfKind(SyntaxKind.VariableStatement),
    ...copiedNode.getDescendantsOfKind(SyntaxKind.ExpressionStatement),
  ];
  if (descendants.length > 0) {
    const replacementTuples: Array<[string, string]> = map(
      (descendant: Node): [string, string] => {
        return [descendant.getText(), replaceElementAssertions(descendant)];
      },
    )(descendants);
    return reduceReplaceAll(replacementTuples, str);
  }

  if (
    overSome([
      includes("toHaveAttribute"),
      includes("toHaveTextContent"),
      negate(includes(".length")),
    ])(str)
  ) {
    return str.replace("expect", "await expect.element");
  }

  return str;
};

const replaceContainerQueries = (str: string): string => {
  const copiedNode = copyStatement(str);
  return pipe(
    copiedNode.getDescendantsOfKind(SyntaxKind.StringLiteral),
    curriedFilterMap((stringLit: StringLiteral): string | undefined => {
      return stringLit.getLiteralValue().includes("data-testid")
        ? stringLit.getLiteralValue()
        : undefined;
    }),
    head,
    match(
      () => str,
      (stringLitValue: string): string => {
        const testid = stringLitValue.substring(
          stringLitValue.indexOf("=") + 2,
          stringLitValue.indexOf("]") - 1,
        );
        return str.replace(stringLitValue, testid);
      },
    ),
  );
};

const makeStringQueriesToExactQueries = (str: string): string => {
  if (!str.includes("getByText")) {
    return str;
  }
  const copiedNode = copyStatement(str);
  return pipe(
    copiedNode.getDescendantsOfKind(SyntaxKind.CallExpression),
    filter((expr: CallExpression): boolean => {
      const propExpr = expr.getFirstChildByKind(
        SyntaxKind.PropertyAccessExpression,
      );
      return (propExpr && propExpr.getText().endsWith("getByText")) || false;
    }),
    (exprs: Array<CallExpression>): string => {
      const replacementTuples = map(
        (expr: CallExpression): [string, string] => {
          const args = expr.getArguments()[0].getText();
          return [
            expr.getText(),
            expr.getText().replace(args, `${args}, {exact: true}`),
          ];
        },
      )(exprs);
      return reduceReplace(replacementTuples, str);
    },
  );
};

const addQueryToAssertions = (str: string): string => {
  if (
    !(
      str.includes("expect") &&
      (str.includes("toBe(false)") ||
        str.includes("toBeFalsy()") ||
        str.includes("toBeTruthy()") ||
        str.includes("toBe(true)"))
    )
  ) {
    return str;
  }

  if (
    str.includes("store.getState().base.toJS()") ||
    str.includes("classList")
  ) {
    return str;
  }

  const copiedNode = copyStatement(str);
  return pipe(
    copiedNode.getDescendantsOfKind(SyntaxKind.CallExpression),
    filter((callExpr: CallExpression) => {
      return callExpr.getText().startsWith("screen");
    }),
    head,
    match(
      () => str,
      (screenLocator: CallExpression) => {
        const screenLocatorText = screenLocator.getText();
        return str.replace(screenLocatorText, `${screenLocatorText}.query()`);
      },
    ),
  );
};

const convertUserChangeCalls = (str: string) => {
  if (!str.includes("fireEvent.change")) {
    return str;
  }

  const copiedNode = copyStatement(str);
  const changeArgument = copiedNode
    .getFirstChildByKind(SyntaxKind.CallExpression)
    ?.getFirstChildByKind(SyntaxKind.ObjectLiteralExpression);
  if (!changeArgument) {
    return str;
  }
  const changeArgumentValueObject = changeArgument.getFirstDescendantByKind(
    SyntaxKind.ObjectLiteralExpression,
  );
  if (!changeArgumentValueObject) {
    return str;
  }
  const changeArgumentValue = changeArgumentValueObject
    .getFirstChildByKindOrThrow(SyntaxKind.PropertyAssignment)
    .getInitializerOrThrow();
  const newValue: string = Node.isStringLiteral(changeArgumentValue)
    ? `"${changeArgumentValue.getLiteralValue()}"`
    : changeArgumentValue.getText();
  const newStr = str.replace(changeArgument.getText(), newValue);
  return newStr.replace("fireEvent.change", "await user.fill");
};

const removeWaitFor = (str: string): string => {
  if (!str.includes("await waitFor")) {
    return str;
  }

  const copiedNode = copyStatement(str);
  const replacement: string = copiedNode
    .getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction)
    .getBody()
    .getText();
  return str.replace(str, replacement);
};

const commentBlockOfCode = (blockOfCode: string): string => {
  const [value, replacement] = pipe(
    blockOfCode,
    split("\n"),
    dropLeft(1),
    dropRight(1),
    (lines: Array<string>): Array<Array<string>> => [
      lines,
      map((x: string) => `// ${x}`)(lines),
    ],
    map(join("\n")),
  );

  return blockOfCode.replace(value, replacement);
};

const runReactTestUpdaters = async (filePath: string): Promise<void> => {
  const project = new Project({});
  const sourceFile: SourceFile = project.addSourceFileAtPath(filePath);
  const replacers: ReadonlyNonEmptyArray<(str: string) => string> = [
    removeWaitFor,
    replaceUnusuableLocators,
    replaceElementAssertions,
    replaceIndexingUsage,
    convertUserChangeCalls,
    replaceUnusuableObjects,
    replaceFireEvent,
    replaceContainerQueries,
    makeStringQueriesToExactQueries,
    addQueryToAssertions,
  ];

  const reactTestTransformersTraversal =
    (replacer: (str: string) => string) =>
    (str: string): [(str: string) => string, string] => {
      return [replacer, replacer(str)];
    };

  const traversal = traverseArray(reactTestTransformersTraversal)(replacers);
  const fileReplacementTuples: Array<[string, string]> = [];

  const commentDescribeBlock = (blockNodes: NonEmptyArray<Statement>): void => {
    const [startNode, endNode]: NonEmptyArray<Statement> = flap(blockNodes)([
      headForNonEmpty,
      last,
    ]);
    const sourceFileText: string = sourceFile.getFullText();
    const startPos: number = startNode.getPos();
    const endPos: number = endNode.getEnd();
    const describeText: string = sourceFileText.substring(startPos, endPos);

    const commentedBlock: string = pipe(
      describeText,
      split("\n"),
      map((x: string): string => `// ${x}`),
      join("\n"),
    );

    fileReplacementTuples.push([describeText, commentedBlock]);
  };

  const recurse = (node: Node): void => {
    node.forEachChild((child: Node) => {
      if (!Node.isExpressionStatement(child)) {
        return;
      }

      if (child.getText().startsWith("test(")) {
        const block = child.getFirstDescendantByKindOrThrow(SyntaxKind.Block);
        block.insertStatements(
          0,
          "const [{ screen, user }, store] = await testOrgFileRenderer();",
        );
        const blockReplacementTuples: Array<[string, string]> = [];
        block.forEachChild((stmtNode: Node): void => {
          if (!Node.isStatement(stmtNode)) {
            return;
          }
          const originalText: string = stmtNode.getText();
          const replacement: string = execute(originalText)(traversal);
          if (replacement == originalText) {
            return;
          }
          stmtNode;
          blockReplacementTuples.push([originalText, replacement]);
        });

        const oldBlockText = block.getText();
        const newBlockText: string = reduceReplace(
          blockReplacementTuples,
          oldBlockText,
        );
        const commentedBlock = commentBlockOfCode(newBlockText);

        fileReplacementTuples.push([oldBlockText, commentedBlock]);
        return;
      }

      const describeBlock = child.getFirstDescendantByKind(SyntaxKind.Block);
      if (child.getText().startsWith("describe(") && describeBlock) {
        pipe(
          describeBlock.getStatements(),
          takeLeftWhile((blockDesc: Statement) => {
            return (
              !blockDesc.getText().startsWith("test(") &&
              !blockDesc.getText().startsWith("describe(")
            );
          }),
          matchArray((): void => {}, commentDescribeBlock),
        );

        return recurse(describeBlock);
      }
    });
  };

  recurse(sourceFile);

  const newSourceFile: SourceFile = reduceReplaceAllInSourceFile(
    fileReplacementTuples,
    sourceFile,
  );
  const formattedSourceFile = await formatSourceFileText(newSourceFile);
  await formattedSourceFile.save();
};

//await runReactTestUpdaters("src/components/OrgFile/OrgFile.integration.test.tsx")

const recursivelyVisitDescribeBlocksForTodos = (
  node: Node,
  startLevel: number,
): string => {
  return pipe(
    node.getChildrenOfKind(SyntaxKind.ExpressionStatement),
    curriedFilterMap((expr: ExpressionStatement): undefined | string => {
      if (
        !(
          expr.getText().startsWith("describe(") ||
          expr.getText().startsWith("test(")
        )
      ) {
        return undefined;
      }
      const heading: string = expr
        .getFirstDescendantByKindOrThrow(SyntaxKind.StringLiteral)
        .getLiteralValue();
      // don't recurse into tests
      const isDescribeBlock = expr.getText().startsWith("describe(");
      const testBlock = expr.getFirstDescendantByKind(SyntaxKind.Block);
      const newStr: string = isDescribeBlock
        ? `${repeat(startLevel, "*")} TODO ${heading} [/]`
        : `${repeat(startLevel, "*")} TODO ${heading}`;
      if (isDescribeBlock && testBlock) {
        return (
          newStr +
          "\n" +
          recursivelyVisitDescribeBlocksForTodos(testBlock, startLevel + 1)
        );
      }
      return newStr + "\n";
    }),
    join(""),
  );
};

const createTodosForTestsInFile = (
  filePath: string,
  startLevel: number,
): void => {
  const project = new Project({});
  const sourceFile: SourceFile = project.addSourceFileAtPath(filePath);
  const todos: string = recursivelyVisitDescribeBlocksForTodos(
    sourceFile,
    startLevel,
  );
  // ExpressionStatement -> CallExpression -> ArrowFunction -> Block
  console.log(todos);
};

// createTodosForTestsInFile(
//   "src/components/OrgFile/OrgFile.integration.test.tsx",
//   3,
// );

const replaceClassListContains = (nodeText: string): string => {
  if (!nodeText.includes("element().classList")) {
    return nodeText;
  }

  const copiedNode = copyStatement(nodeText);
  // get value of contains
  // get everything before classListContains
  const originalGetter: CallExpression = copiedNode.getFirstDescendantOrThrow(
    (desc: Node): desc is CallExpression =>
      Node.isCallExpression(desc) && desc.getText().startsWith("screen"),
  );
  const className: string = originalGetter
    .getArguments()[0]
    .asKindOrThrow(SyntaxKind.StringLiteral)
    .getLiteralValue();
  const blockReplacementTuples: Array<[string, string]> = [
    [`.element().classList.contains("${className}"),`, ""], // just in case there is a comma
    [`.element().classList.contains("${className}")`, ""],
    ["toBe(false)", `not.toHaveClass("${className}")`],
    ["toBe(true)", `toHaveClass("${className}")`],
  ];

  return reduceReplace(blockReplacementTuples, nodeText);
};

const correctAwaitExpect = (nodeText: string): string => {
  if (!nodeText.includes("await expect")) {
    return nodeText;
  }

  const blockReplacementTuples: Array<[string, string]> = [
    [".query()", ""],
    [".toBeFalsy()", ".not.toBeInTheDocument()"],
    [".toBeTruthy()", ".toBeInTheDocument()"],
  ];

  return reduceReplace(blockReplacementTuples, nodeText);
};

const runTestStatementsTransformer = async (
  transformer: (nodeText: string) => string,
  filePath: string,
): Promise<void> => {
  const project = new Project({});
  const sourceFile: SourceFile = project.addSourceFileAtPath(filePath);
  const fileReplacementTuples: Array<[string, string]> = [];

  const recurse = (node: Node): void => {
    node.forEachChild((child: Node) => {
      if (!Node.isExpressionStatement(child)) {
        return;
      }

      if (
        overSome([
          startsWith("test("),
          startsWith("testWithMainTestFile("),
          startsWith("testWithLargeTableFile("),
          startsWith("test.skip("),
        ])(child.getText())
      ) {
        const block = child.getFirstDescendantByKindOrThrow(SyntaxKind.Block);
        const blockReplacementTuples: Array<[string, string]> = [];
        block.forEachChild((stmtNode: Node): void => {
          if (!Node.isStatement(stmtNode)) {
            return;
          }
          const originalText: string = stmtNode.getText();

          const replacement: string = transformer(originalText);
          if (replacement == originalText) {
            return;
          }

          blockReplacementTuples.push([originalText, replacement]);
        });

        const oldBlockText = block.getText();
        const newBlockText: string = reduceReplace(
          blockReplacementTuples,
          oldBlockText,
        );

        fileReplacementTuples.push([oldBlockText, newBlockText]);
        return;
      }

      const describeBlock = child.getFirstDescendantByKind(SyntaxKind.Block);
      if (child.getText().startsWith("describe(") && describeBlock) {
        return recurse(describeBlock);
      }
    });
  };

  recurse(sourceFile);

  const newSourceFile: SourceFile = reduceReplaceAllInSourceFile(
    fileReplacementTuples,
    sourceFile,
  );
  const formattedSourceFile = await formatSourceFileText(newSourceFile);
  await formattedSourceFile.save();
};

await runTestStatementsTransformer(
  correctAwaitExpect,
  "src/components/OrgFile/OrgFile.browser.test.tsx",
);
