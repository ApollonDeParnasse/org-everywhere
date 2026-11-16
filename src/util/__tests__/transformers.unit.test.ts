import { join, zipAll, constant } from "lodash/fp";
import { pipe } from "fp-ts/function";
import { test, fc } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { get, isImmutable } from "immutable";
import { map, type ReadonlyNonEmptyArray } from "fp-ts/ReadonlyNonEmptyArray";
import {
  fcGenRandomUpperAlphaChar,
  fcGenRandomLowerAlphaChar,
  fcGenRandomItemFromArray,
  fcShuffledArray,
  fcGenRandomImmutableRecord,
  fcGenRandomListOfObjectKeys,
  fcGenRandomListOfObjectKeyValuePairs,
  fcGenRandomArrayOfStringsGenerator,
  fcGenRandomItemFromArrayWithIndex,
  curriedFCShuffledArray,
  fcGenUniqueRandomArrayChunkOfRandomSize,
} from "../../../test_helpers/TestDataGenerators";
import { convertArraysToSetsAndAssertStrictEqual } from "../../../test_helpers/Asserters";
import {
  isUpperAlphaCharacter,
  reduceRemoveAll,
  getAllFromRecord,
  setAllForRecord,
  updateAllForRecord,
  reduceReplaceAll,
} from "../transformers";

describe("transformers test suite", () => {
  describe("Strings", () => {
    describe("isUpperAlphaCharacter", () => {
      test.prop([fc.gen()])("true", (fcGen) => {
        const char = fcGenRandomUpperAlphaChar(fcGen);
        expect(isUpperAlphaCharacter(char)).toBeTruthy();
      });

      test.prop([fc.gen()])("false - lowercase", (fcGen) => {
        const char = fcGenRandomLowerAlphaChar(fcGen);
        expect(isUpperAlphaCharacter(char)).toBeFalsy();
      });

      test.prop([fc.nat({ max: 9 })])("false - not a letter", (testNum) => {
        const char = testNum.toString();
        expect(isUpperAlphaCharacter(char)).toBeFalsy();
      });
    });

    describe("reduceRemoveAll", () => {
      test.prop([fc.gen()])("string contains replaceable values", (fcGen) => {
        const testStrings: ReadonlyNonEmptyArray<string> =
          fcGenRandomArrayOfStringsGenerator(fcGen);
        const testStrToEdit: string = join(" ", testStrings);
        const [testValuesToRemove, testRandomValue] = pipe(
          fcGenUniqueRandomArrayChunkOfRandomSize(fcGen, testStrings),
          (
            x: ReadonlyNonEmptyArray<string>,
          ): [ReadonlyNonEmptyArray<string>, string] => [
            x,
            fcGenRandomItemFromArray(fcGen, x),
          ],
        );

        const actualEditedStr: string = reduceRemoveAll(
          testValuesToRemove,
          testStrToEdit,
        );
        expect(actualEditedStr).not.toContain(testRandomValue);
      });

      test.prop([fc.gen()])(
        "string does not contains replaceable values",
        (fcGen) => {
          const allTestStrings: ReadonlyNonEmptyArray<string> =
            fcGenRandomArrayOfStringsGenerator(fcGen);
          const testValuesToRemove: ReadonlyNonEmptyArray<string> =
            fcGenUniqueRandomArrayChunkOfRandomSize(fcGen, allTestStrings);
          const testStrings: Array<string> = Array.from(
            new Set(allTestStrings).difference(new Set(testValuesToRemove)),
          );
          const testStrToEdit: string = join(" ", testStrings);

          const actualEditedStr: string = reduceRemoveAll(
            testValuesToRemove,
            testStrToEdit,
          );
          expect(actualEditedStr).toEqual(testStrToEdit);
        },
      );
    });

    describe("reduceReplaceAll", () => {
      describe("with strings", () => {
        test.prop([fc.gen()])("string contains replaceable values", (fcGen) => {
          const testStrings: ReadonlyNonEmptyArray<string> =
            fcGenRandomArrayOfStringsGenerator(fcGen);
          const testStrToEdit: string = join(" ", testStrings);
          const testCaseCreator = (strToReplace: string): [string, string] => [
            strToReplace,
            `(${strToReplace})`,
          ];
          const [testReplacmentTuples, randomValueToReplace] = pipe(
            fcGenUniqueRandomArrayChunkOfRandomSize(fcGen, testStrings),
            (
              x: ReadonlyNonEmptyArray<string>,
            ): [ReadonlyNonEmptyArray<[string, string]>, string] => [
              map(testCaseCreator)(x),
              fcGenRandomItemFromArray(fcGen, x),
            ],
          );

          const actualEditedStr: string = reduceReplaceAll(
            testReplacmentTuples,
            testStrToEdit,
          );
          const actualEditedStrParts = actualEditedStr.split(" ");
          expect(actualEditedStrParts).not.toContain(randomValueToReplace);
          expect(actualEditedStrParts).toContain(`(${randomValueToReplace})`);
        });

        test.prop([fc.gen()])(
          "string does not contains replaceable values",
          (fcGen) => {
            const allTestStrings: ReadonlyNonEmptyArray<string> =
              fcGenRandomArrayOfStringsGenerator(fcGen);
            const testChunkToRemove = fcGenUniqueRandomArrayChunkOfRandomSize(
              fcGen,
              allTestStrings,
            );
            const testStrings = Array.from(
              new Set(allTestStrings).difference(new Set(testChunkToRemove)),
            );
            const testStrToEdit: string = join(" ", testStrings);
            const testCaseCreator = (
              strToReplace: string,
            ): [string, string] => [strToReplace, `(${strToReplace})`];
            const testReplacmentTuples =
              map(testCaseCreator)(testChunkToRemove);

            const actualEditedStr: string = reduceReplaceAll(
              testReplacmentTuples,
              testStrToEdit,
            );
            expect(actualEditedStr).toEqual(testStrToEdit);
          },
        );
      });

      describe("with functions", () => {
        test.prop([fc.gen()])("string contains replaceable values", (fcGen) => {
          const testStrings: ReadonlyNonEmptyArray<string> =
            fcGenRandomArrayOfStringsGenerator(fcGen);
          const testStrToEdit: string = join(" ", testStrings);
          const testCaseCreator = (
            x: string,
          ): [string, (strToReplace: string) => string] => [
            x,
            (strToReplace: string) => `(${strToReplace})`,
          ];
          const [testReplacmentTuples, testRandomValueToReplace] = pipe(
            fcGenUniqueRandomArrayChunkOfRandomSize(fcGen, testStrings),
            (
              x: ReadonlyNonEmptyArray<string>,
            ): [
              ReadonlyNonEmptyArray<[string, (strToReplace: string) => string]>,
              string,
            ] => [map(testCaseCreator)(x), fcGenRandomItemFromArray(fcGen, x)],
          );

          const actualEditedStr: string = reduceReplaceAll(
            testReplacmentTuples,
            testStrToEdit,
          );
          const actualEditedStrParts = actualEditedStr.split(" ");
          expect(actualEditedStrParts).not.toContain(testRandomValueToReplace);
          expect(actualEditedStrParts).toContain(
            `(${testRandomValueToReplace})`,
          );
        });

        test.prop([fc.gen()])(
          "string does not contains replaceable values",
          (fcGen) => {
            const allTestStrings: ReadonlyNonEmptyArray<string> =
              fcGenRandomArrayOfStringsGenerator(fcGen);
            const testChunkToRemove = fcGenUniqueRandomArrayChunkOfRandomSize(
              fcGen,
              allTestStrings,
            );
            const testStrings = Array.from(
              new Set(allTestStrings).difference(new Set(testChunkToRemove)),
            );
            const testStrToEdit: string = join(" ", testStrings);
            const testCaseCreator = (
              x: string,
            ): [string, (strToReplace: string) => string] => [
              x,
              (strToReplace: string) => `(${strToReplace})`,
            ];
            const testReplacmentTuples =
              map(testCaseCreator)(testChunkToRemove);
            const testRandomValue = fcGenRandomItemFromArray(
              fcGen,
              testChunkToRemove,
            );

            const actualEditedStr: string = reduceReplaceAll(
              testReplacmentTuples,
              testStrToEdit,
            );
            expect(actualEditedStr).toEqual(testStrToEdit);
          },
        );
      });
    });
  });

  // describe("Arrays", () => {
  // })

  describe("for immutable", () => {
    const getActualJSValue = (x: unknown) => {
      return isImmutable(x) ? x.toJS() : x;
    };
    const getActualArrayOfJSValues = map(getActualJSValue);

    test.prop([fc.gen()])("getAllFromRecord", (fcGen) => {
      const [testRecord, testObj] = fcGenRandomImmutableRecord(fcGen);
      const [testKeys, expectedValues] = pipe(
        fcGenRandomListOfObjectKeyValuePairs(fcGen, testObj),
        zipAll,
      );
      const actualImmutableValues = getAllFromRecord(testKeys, testRecord);
      const actualValues = getActualArrayOfJSValues(actualImmutableValues);
      convertArraysToSetsAndAssertStrictEqual([actualValues, expectedValues]);
    });

    test.prop([fc.gen()])("setAllForRecord", (fcGen) => {
      const [testRecord, testObj] = fcGenRandomImmutableRecord(fcGen);
      const testSetters = pipe(
        fcGenRandomListOfObjectKeys(fcGen, testObj),
        (x: ReadonlyNonEmptyArray<string>) => [x, fcShuffledArray(fcGen, x)],
        zipAll,
      );
      const actualUpdatedMap = setAllForRecord(testSetters, testRecord);
      const [randomKey, expectedValue] = fcGenRandomItemFromArray(
        fcGen,
        testSetters,
      );
      const actualImmutableValue = get(actualUpdatedMap, randomKey);
      expect(getActualJSValue(actualImmutableValue)).toBe(expectedValue);
    });

    test.prop([fc.gen()])("updateAllForRecord", (fcGen) => {
      const [testRecord, testObj] = fcGenRandomImmutableRecord(fcGen);
      const testUpdaters = pipe(
        fcGenRandomListOfObjectKeys(fcGen, testObj),
        (x: ReadonlyNonEmptyArray<string>) => [
          x,
          pipe(x, curriedFCShuffledArray(fcGen), map(constant)),
        ],
        zipAll,
      );

      const actualUpdatedMap = updateAllForRecord(testUpdaters, testRecord);

      const [randomKey, expectedValueFunc] = fcGenRandomItemFromArray(
        fcGen,
        testUpdaters,
      );
      const actualImmutableValue = get(actualUpdatedMap, randomKey);
      expect(getActualJSValue(actualImmutableValue)).toBe(expectedValueFunc());
    });

    // test.prop([fc.gen()])("updateAllInForRecord", (fcGen) => {
    //   const [testRecord, testObj] = fcGenRandomImmutableRecord(fcGen);
    //   const testUpdaters = pipe([
    //     fcGenRandomListOfObjectKeys,
    //     over([map(ensureArray), pipe([fcShuffledArray(fcGen), map(constant)])]),
    //     zipAll,
    //   ])(fcGen, testObj);
    //   const actualUpdatedMap = updateAllInForRecord(testUpdaters, testRecord);

    //   const [[randomKey], expectedValueFunc] = fcGenRandomItemFromArray(
    //     fcGen,
    //     testUpdaters,
    //   );
    //   const actualImmutableValue = get(actualUpdatedMap, randomKey);
    //   expect(getActualJSValue(actualImmutableValue)).toBe(expectedValueFunc());
    // });
  });
});
