/* eslint jest/expect-expect: ["error", { "assertFunctionNames": ["expect", "expectNewSetFromLine", "expectType"] }] */
import { describe, expect } from "vitest";
import { test, fc } from "@fast-check/vitest";
import { forEach } from "lodash/fp";
import { isRecord, getIn } from "immutable";
import type { OrgElement, OrgTimestampPart } from "../../Types";
import readFixture from "../../../test_helpers/NodeTestingHelpers";
import { TIMESTAMPCREATIONTESTCASES } from "./TestConstants.ts";
import {
  fcGenRandomInteger,
  fcGenRandomStringGenerator,
  fcNLengthNonSpaceCharactersArrayGenerator,
  fcGenOrgHeadingAsString,
  fcGenRandomInBufferSetting,
  fcGenRandomAlphaString,
  fcGenRandomOrgHeadingAsString,
  fcGenOrgTimestampPartRecord,
  fcGenRandomOrgTimestampPartObject,
  defaultFCGenRandomOrgTableWithHlines,
  defaultFCGenRandomOrgTableWithoutHlines,
  fcGenRandomOrgTimestampPartRecord,
  fcGenRandomOrgTimestampType,
  defaultFCGenRandomOrgTable,
  fcGenRandomOrgLinkWithDescription,
  fcGenRandomOrgLinkWithoutDescription,
} from "../../../test_helpers/TestDataGenerators";
import { createHeadingStars } from "../org_utils";
import {
  parseOrg,
  parseTodoKeywordConfig,
  parseRawText,
  _parsePlanningItems,
  _parseLogNotes,
  parseMarkupAndCookies,
  computeNestingLevel,
  createOrUpdateTimestamp,
} from "../parse_org";
import { getFromRecord } from "../../util/transformers.ts";

const expectType = (result: Array<OrgElement>) =>
  expect(result.map((x: OrgElement) => x.type));

const parseFirstHeaderFromOrg = (x: string) => parseOrg(x).toJS().headers[0];

const testTimestamp = (
  actual: OrgTimestampPart,
  expected: OrgTimestampPart,
) => {
  if (expected == null) expect(actual).toBeNull();
  else {
    // Every key in expected should be present in actual and the values should match
    Object.keys(expected).forEach((key) =>
      expect(actual[key]).toEqual(expected[key]),
    );
    // Keys in actual that are not in expected must map to undefined
    Object.keys(actual).forEach(
      (key) =>
        Object.prototype.hasOwnProperty.call(expected, key) ||
        expect(actual[key]).toBeUndefined(),
    );
  }
};
const testTimestampText = (
  text: string,
  expectedFirstTimestamp: OrgTimestampPart,
  expectedSecondTimestamp?: OrgTimestampPart,
) => {
  // eslint-disable-next-line jest/expect-expect
  test(`Parse ${text}`, () => {
    const [{ firstTimestamp, secondTimestamp }] = parseRawText(text).toJS();
    testTimestamp(firstTimestamp, expectedFirstTimestamp);
    testTimestamp(secondTimestamp, expectedSecondTimestamp);
  });
};

describe("Test the parser", () => {
  describe("Timestamps and Planning Items", () => {
    test.skip.prop([fc.gen()])("createOrUpdateTimestamp", (fcGen) => {
      const [testTimestampPartRecord] =
        fcGenRandomOrgTimestampPartRecord(fcGen);

      const testID = fcGenRandomInteger(fcGen);
      const testType = fcGenRandomOrgTimestampType(fcGen);
      const actualTimestamp = createOrUpdateTimestamp({
        type: testType,
        timestamp: testTimestampPartRecord,
        id: testID,
      });
      expect(isRecord(actualTimestamp)).toBeTruthy();
      expect(actualTimestamp.toJS()).toStrictEqual({
        type: testType,
        timestamp: testTimestampPartRecord.toJS(),
        id: testID,
      });
    });

    describe("timestampFromRegexMatch", () => {
      const testRunner =
        (fcGen: fc.GeneratorValue) =>
        (timestampArgs: Record<string, boolean>) => {
          const [expectedTimestampPartRecord, _, testText] =
            fcGenOrgTimestampPartRecord(timestampArgs, fcGen);

          const actualParse = parseRawText(testText);
          const firstTimestampPart = getIn(actualParse, [0, "firstTimestamp"]);
          expect(isRecord(firstTimestampPart)).toBeTruthy();
          expect(firstTimestampPart.toJS()).toStrictEqual(
            expectedTimestampPartRecord.toJS(),
          );
        };

      test.skip.prop([fc.gen()])("runner", (fcGen) => {
        forEach(testRunner(fcGen))(TIMESTAMPCREATIONTESTCASES);
      });
    });
  });

  describe("parseTable", () => {
    describe("with text only", () => {
      // this doesn't work because we don't keep hlines
      test.skip.prop([fc.gen()])("table with hlines", (fcGen) => {
        const [testText, expectedTableRecord] =
          defaultFCGenRandomOrgTableWithHlines(fcGen);
        const actualParse = parseRawText(testText);
        const actualTableRecord = getFromRecord(0, actualParse);
        const expectedTableObject = expectedTableRecord.toJS();
        //
        //expectedTableObject.contents

        expect(actualTableRecord.toJS()).toMatchObject({
          id: expect.any(Number),
          type: "table",
          contents: expect.any(Array),
          rawContents: expect.any(String),
          columnProperties: expect.any(Array),
        });
      });
      // this doesn't work because tables are not parsed correctly
      test.skip.prop([fc.gen()])("table without hlines", (fcGen) => {
        const [testText, expectedTableRecord] =
          defaultFCGenRandomOrgTableWithoutHlines(fcGen);
        const actualParse = parseRawText(testText);
        const actualTableRecord = getFromRecord(0, actualParse);
        const expectedTableObject = expectedTableRecord.toJS();

        expect(actualTableRecord.toJS()).toMatchObject({
          type: "table",
          contents: expectedTableObject.contents,
          rawContents: expectedTableObject.rawContents,
        });
      });
    });
  });

  describe("Links", () => {
    test.prop([fc.gen()])("Parsing links", (fcGen) => {
      const [testLink, expectedElement] =
        fcGenRandomOrgLinkWithDescription(fcGen);
      const actualParse = parseRawText(testLink);
      const actualElement = getFromRecord(0, actualParse);
      console.log(actualParse.toJS(), testLink);
      const rawContents = expectedElement.get("rawContents");
      expect(actualElement.toJS()).toMatchObject({
        id: expect.any(Number),
        type: "link",
        uri: expectedElement.get("uri"),
        ///description: expectedElement.get("description"),
        //rawContents: expectedElement.get("rawContents")
      });
    });
  });

  describe("computeNestingLevel", () => {
    test.skip.prop([fc.integer({ min: 1, max: 15 }), fc.gen()])(
      "test with normal headline",
      (expectedNestingLevel, fcGen) => {
        const [testHeadline] = fcGenOrgHeadingAsString(
          expectedNestingLevel,
          fcGen,
        );
        expect(computeNestingLevel(testHeadline)).toEqual(expectedNestingLevel);
      },
    );

    test.skip.prop([fc.integer({ min: 1, max: 15 })])(
      "test with stars only",
      (expectedNestingLevel) => {
        const testHeadline = createHeadingStars(expectedNestingLevel);
        expect(computeNestingLevel(testHeadline)).toEqual(expectedNestingLevel);
      },
    );
  });

  describe("Parsing inline-markup", () => {
    test.skip.prop([fc.gen()])(
      "Parses inline-markup where closing delim is followed by ;",
      (fcGen) => {
        const testString: string = fcGenRandomAlphaString(fcGen);
        const testMarkup = ` *${testString}*;`;
        const result = parseMarkupAndCookies(testMarkup);
        expectType(result).toEqual(["text", "inline-markup", "text"]);
      },
    );
  });

  describe("Parse an header with empty description", () => {
    test.skip.prop([fc.gen()])(
      "Parse headline without trailing newline",
      (fcGen) => {
        const testString: string = fcGenRandomStringGenerator(fcGen);
        const testHeadline: string = `* ${testString}`;
        const result = parseFirstHeaderFromOrg(testHeadline);
        expect(result.description).toEqual([]);
        expect(result.rawDescription).toEqual("");
      },
    );
    test.skip.prop([fc.gen()])(
      "Parse headline with trailing newline but no description",
      (fcGen) => {
        const testHeadline: string = `${fcGenRandomOrgHeadingAsString(fcGen)}\n`;
        const result = parseFirstHeaderFromOrg(testHeadline);
        expect(result.description).toEqual([]);
        expect(result.rawDescription).toEqual("");
      },
    );
    test.skip.prop([fc.gen()])(
      "Parse headline with an empty line of description",
      (fcGen) => {
        const testHeadline: string = `${fcGenRandomOrgHeadingAsString(fcGen)}\n\n`;
        const result = parseFirstHeaderFromOrg(testHeadline);
        expect(result.description.length).toEqual(1);
        expect(result.rawDescription).toEqual("\n");
      },
    );
    test.skip.prop([fc.gen()])(
      "Parse headline directly followed by next headline",
      (fcGen) => {
        const [testHeadlineOne, testHeadlineTwo]: Array<string> =
          fcNLengthNonSpaceCharactersArrayGenerator(fcGen, 2);
        const testHeadlines: string = `* ${testHeadlineOne}\n* ${testHeadlineTwo} 2`;
        const result = parseFirstHeaderFromOrg(testHeadlines);
        expect(result.description).toEqual([]);
        expect(result.rawDescription).toEqual("");
      },
    );
  });
});

test("Planning items should contain active timestamps from title and description as well", () => {
  const testOrgFile = readFixture("schedule_and_timestamps");
  const parsedFile = parseOrg(testOrgFile);
  const headers = parsedFile.get("headers")?.toJS();
  const header = headers[0];

  expect(header.planningItems.length).toEqual(3);
});

describe("Test parsing of log notes", () => {
  test("Parses notes when followed by logbook", () => {
    const result = _parseLogNotes("- a note\n  two lines\n:LOGBOOK:\n...");
    expect(result.rawLogNotes).toEqual("- a note\n  two lines");
    expect(result.strippedDescription).toEqual(":LOGBOOK:\n...");
  });
  test("Does not parse notes when no logbook exists (they will go into description)", () => {
    const text = "- a note\n  two lines\n\nrest";
    const result = _parseLogNotes(text);
    expect(result.rawLogNotes).toEqual("");
    expect(result.strippedDescription).toEqual(text);
  });
});

describe("Parse raw text", () => {
  test("Parses empty string", () => {
    expect(parseRawText("").toJS()).toEqual([]);
  });

  test.skip.prop([fc.gen()])("Parses simple line", (fcGen) => {
    const testString: string = fcGenRandomAlphaString(fcGen);
    expect(parseRawText(testString).toJS()).toEqual([
      { type: "text", contents: testString },
    ]);
  });
});

describe("Parse in-buffer TODO keyword settings", () => {
  describe("Parse in-buffer TODO keyword settings", () => {
    test.skip.prop([fc.gen(), fc.integer({ min: 1, max: 15 })])(
      "Normal headline",
      (fcGen, testStarCount) => {
        const [testHeadline] = fcGenOrgHeadingAsString(testStarCount, fcGen);
        const result = parseTodoKeywordConfig(testHeadline);
        expect(result).toBeNull();
      },
    );

    test.skip.prop([fc.gen()])("Normal text line", (fcGen) => {
      const testString = fcGenRandomStringGenerator(fcGen);
      const result = parseTodoKeywordConfig(testString);
      expect(result).toBeNull();
    });
  });

  test.skip.prop([fc.gen()])("Other InBuffer Settings", (fcGen) => {
    const testInBufferSetting: string = fcGenRandomInBufferSetting(fcGen);
    const result = parseTodoKeywordConfig(`#+STARTUP: ${testInBufferSetting}`);
    expect(result).toBeNull();
  });
});

// Transition to fast-check later
describe("Parse headline with planning items and active timestamps", () => {
  ["#+TODO", "#+TYP_TODO"].forEach((t) => {
    describe(t, () => {
      const expectNewSetFromLine = (line: string) => {
        const result = parseTodoKeywordConfig(line);
        const expectedNewSet = {
          completedKeywords: ["FINISHED"],
          configLine: line,
          default: false,
          keywords: ["START", "INPROGRESS", "STALLED", "FINISHED"],
        };
        expect(result.toJS()).toEqual(expectedNewSet);
      };

      test("no parentheses", () => {
        const line = `${t}: START INPROGRESS STALLED | FINISHED`;
        expectNewSetFromLine(line);
      });

      test("some (x) keyboard shortcuts", () => {
        const line = `${t}: START INPROGRESS(i) STALLED(.) | FINISHED(f)`;
        expectNewSetFromLine(line);
      });

      test("recording timestamp / note on entry", () => {
        const line = `${t}: START INPROGRESS(!) STALLED | FINISHED(@)`;
        expectNewSetFromLine(line);
      });

      test("shortcut plus recording timestamp / note on entry", () => {
        const line = `${t}: START(s) INPROGRESS(i!) STALLED(.) | FINISHED(f@)`;
        expectNewSetFromLine(line);
      });

      test("recording timestamp / note on exit", () => {
        const line = `${t}: START(s) INPROGRESS(/!) STALLED | FINISHED(/@)`;
        expectNewSetFromLine(line);
      });

      test("shortcut plus recording timestamp / note on exit", () => {
        const line = `${t}: START(s) INPROGRESS(i/!) STALLED(.) | FINISHED(f/@)`;
        expectNewSetFromLine(line);
      });

      test("recording timestamp / note on entry and exit", () => {
        const line = `${t}: START(s) INPROGRESS(/!) STALLED | FINISHED(/@)`;
        expectNewSetFromLine(line);
      });

      test("shortcut plus recording timestamp / note on entry and exit", () => {
        const line = `${t}: START(s@/@) INPROGRESS(i!/!) STALLED(.@/!) | FINISHED(f!/@)`;
        expectNewSetFromLine(line);
      });
    });
  });

  test("TODO keywords at EOF parsed correctly", () => {
    const testOrgFile = readFixture("todo_keywords_interspersed");
    const parsedFile = parseOrg(testOrgFile);
    const headers = parsedFile.get("headers").toJS();
    expect(headers.length).toEqual(15);
    expect(headers[7].titleLine.rawTitle).toEqual(
      "orgmode settings in middle of file",
    );
    expect(headers[14].titleLine.rawTitle).toEqual(
      "orgmode settings at end of file",
    );
    const todoKeywordSets = parsedFile.get("todoKeywordSets").toJS();
    expect(todoKeywordSets.length).toEqual(3);
    expect(todoKeywordSets[0].keywords).toEqual(["NEXT", "DONE"]);
    expect(todoKeywordSets[0].completedKeywords).toEqual(["DONE"]);
    expect(todoKeywordSets[1].keywords).toEqual(["START", "FINISHED"]);
    expect(todoKeywordSets[1].completedKeywords).toEqual(["FINISHED"]);
    expect(todoKeywordSets[2].keywords).toEqual(["PROJECT", "PROJDONE"]);
    expect(todoKeywordSets[2].completedKeywords).toEqual(["PROJDONE"]);
  });
});
