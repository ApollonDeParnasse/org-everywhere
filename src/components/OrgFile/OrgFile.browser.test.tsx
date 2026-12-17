import React from "react";
import { describe, test, expect } from "vitest";
import { type UserEvent } from "vitest/browser";
import { type RenderResult, cleanup } from "vitest-browser-react";
import { type MapOf } from "immutable";
import thunk from "redux-thunk";
import { MemoryRouter } from "react-router-dom";
import { Provider } from "react-redux";
import { createStore, applyMiddleware } from "redux";
import { curry, times } from "lodash/fp";
import { pipe } from "fp-ts/function";
import { format } from "date-fns/fp";
import { flap } from "fp-ts/Array";
import type { OrgTable, OrgTableCell } from "../../Types.ts";
import OrgFile from "./";
import HeaderBar from "../HeaderBar";
import tableWithTimestamps from "../../../test_helpers/fixtures/table_with_timestamps.org?raw";
import mainTestFile from "../../../test_helpers/fixtures/main_test_file.org?raw";
import emptyFile from "../../../test_helpers/fixtures/empty_file.org?raw";
import largeTable from "../../../test_helpers/fixtures/large_table.org?raw";
import {
  renderWithRouter,
  sleep,
} from "../../../test_helpers/BrowserTestingHelpers";
import {
  TESTBASESTATE,
  TESTFILEPATH,
  TESTINITIALENTRIES,
} from "../../../test_helpers/Constants";
import {
  getTable,
  getContentsOfTableRow,
  getContentsOfTableColumn,
  getTableTotalColumnsCount,
  getTableTotalRowsCount,
} from "../../lib/org_utils";
import rootReducer from "../../reducers/";
import { setShouldLogIntoDrawer } from "../../actions/base";
import { setPath, parseFile } from "../../actions/org";
import { formatDistanceToNow } from "date-fns";

const testOrgFileRenderer = async (
  testOrgFile: string = mainTestFile,
): Promise<[{ user: UserEvent; screen: RenderResult }, any]> => {
  const testStore = createStore(
    rootReducer,
    TESTBASESTATE,
    applyMiddleware(thunk),
  );

  testStore.dispatch(parseFile(TESTFILEPATH, testOrgFile));

  testStore.dispatch(setPath(TESTFILEPATH));

  const setupObj = await renderWithRouter(
    <MemoryRouter keyLength={0} initialEntries={[TESTINITIALENTRIES]}>
      <Provider store={testStore}>
        <HeaderBar />
        <OrgFile path={TESTFILEPATH} />
      </Provider>
    </MemoryRouter>,
  );

  return [setupObj, testStore];
};

const testWithMainTestFile = test.extend("setup", async ({}, { onCleanup }) => {
  onCleanup(async () => {
    await cleanup();
  });
  return await testOrgFileRenderer();
});

const testWithEmptyTestFile = test.extend(
  "setup",
  async ({}, { onCleanup }) => {
    onCleanup(async () => {
      await cleanup();
    });
    return await testOrgFileRenderer(emptyFile);
  },
);

const testWithLargeTableFile = test.extend(
  "setup",
  async ({}, { onCleanup }) => {
    onCleanup(async () => {
      await cleanup();
    });
    return await testOrgFileRenderer(largeTable);
  },
);

const testWithLinks = test.extend("setup", async ({}, { onCleanup }) => {
  onCleanup(async () => {
    await cleanup();
  });
  const [{ screen, user }, store] = await testOrgFileRenderer(mainTestFile);
  await user.click(
    screen.getByText("A header with various links as content", {
      exact: true,
    }),
  );

  return [{ screen, user }, store];
});

describe("Render all views", async () => {
  const CHANGETIMESTAMPDATE: string = "change-date";
  describe("Org Functionality", async () => {
    describe("Works with Org files without headlines", async () => {
      testWithEmptyTestFile(
        "Works with a completely empty files",
        async ({ setup: [{ screen }] }) => {
          await expect
            .element(
              screen.getByText("This file has no headlines", { exact: true }),
            )
            .toBeInTheDocument();
          expect(
            screen.getByText("Yes, your file has content.", { exact: true })
              .length,
          ).toEqual(0);
          // Sanity check, ensure that not the regular test file is loaded.
          await expect
            .element(screen.getByText("Top level header", { exact: true }))
            .not.toBeInTheDocument();
        },
      );
    });

    describe("Actions within an Org file", async () => {
      testWithMainTestFile(
        "Can select a header in an org file",
        async ({ setup: [{ screen, user }] }) => {
          await expect
            .element(screen.getByTestId("org-clock-in"))
            .not.toBeInTheDocument();

          await user.click(
            screen.getByText("Top level header", { exact: true }),
          );

          await expect
            .element(screen.getByTestId("org-clock-in"))
            .toBeInTheDocument();
        },
      );

      // Org Mode has keywords as workflow states and can cycle through
      // them: https://orgmode.org/manual/Workflow-states.html
      // In org-everywhere, we can cycle through them by swiping or by clicking
      // (if enabled). This test checks for the latter.
      testWithMainTestFile(
        "Can advance todo state for selected header in an org file",
        async ({ setup: [{ screen, user }] }) => {
          // In the very beginning, the TODO is hidden, because the file
          // starts folded down to the top level
          await expect
            .element(screen.getByText("TODO", { exact: true }))
            .not.toBeInTheDocument();

          // Cycle the top header (which will make the next headers
          // [including the TODO] visible
          await user.click(
            screen.getByText("Top level header", { exact: true }),
          );

          // In the beginning, the TODO is not DONE
          await expect
            .element(screen.getByText("TODO", { exact: true }))
            .toBeInTheDocument();
          await expect
            .element(screen.getByText("DONE", { exact: true }))
            .not.toBeInTheDocument();

          // Toggle the TODO
          await user.click(screen.getByText("TODO", { exact: true }));

          // Then the TODO is DONE
          await expect
            .element(screen.getByText("TODO", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(screen.getByText("DONE", { exact: true }))
            .toBeInTheDocument();
        },
      );

      // Same behaviour has `S-C-RET` in Emacs Org mode.
      test.skip("Can create a new header with an inherited todoKeyword", async () => {
        const [{ screen, user }] = await testOrgFileRenderer();
        await user.click(screen.getByText("Top level header", { exact: true }));
        // Click 'plus' on the first header which is _not_ a todoKeyword header
        await user.click(screen.getByTestId("header-action-plus").first());
        // "edit title" view has buttons to choose TODO or DONE
        let drawerElem = screen.getByTestId("draggable-drawer");
        await expect.element(drawerElem).toHaveTextContent("DONE");
        // switch to "edit full title", which has no such buttons

        await user.click(screen.getByTitle("Edit title"));
        drawerElem = screen.getByTestId("draggable-drawer");
        await expect.element(drawerElem).not.toHaveTextContent("DONE");
        await expect
          .element(screen.getByTestId("titleLineInput"))
          .toHaveTextContent("");

        // switch back to "edit title"
        // TODO: Find out why resetting "editRawValues" is broken here
        // maybe the popup is not closed properly? how to simulate that?
        // clicking the top of the screen with
        // fireEvent.click(container.querySelector('.header-bar__title'));
        // crashes the tests
        await user.click(screen.getByTitle("Edit title"));

        // Click 'plus' on the second header which _is_ a todoKeyword header
        await user.click(
          screen.getByText("A todo item with schedule and deadline", {
            exact: true,
          }),
        );

        await user.click(screen.getByTestId("header-action-plus").nth(1));
        await expect
          .element(screen.getByTestId("titleLineInput"))
          .toHaveTextContent("");
        // switch to "edit full title"
        await user.click(screen.getByTitle("Edit title"));
        await expect
          .element(screen.getByTestId("titleLineInput"))
          .toHaveTextContent("TODO ");
      });

      test("Can clock in & out of an event", async () => {
        const [{ screen, user }] = await testOrgFileRenderer();
        await expect
          .element(screen.getByText("Clock In", { exact: true }))
          .not.toBeInTheDocument();
        await expect
          .element(screen.getByText("Clock Out", { exact: true }))
          .not.toBeInTheDocument();

        await user.click(screen.getByText("Top level header", { exact: true }));

        await expect
          .element(screen.getByTestId("org-clock-in"))
          .toBeInTheDocument();
        await expect
          .element(screen.getByTestId("org-clock-out"))
          .not.toBeInTheDocument();
        await expect
          .element(screen.getByText(":LOGBOOK:...", { exact: true }))
          .not.toBeInTheDocument();

        await user.click(screen.getByTestId("org-clock-in"));

        await expect
          .element(screen.getByTestId("org-clock-in"))
          .not.toBeInTheDocument();
        await expect
          .element(screen.getByTestId("org-clock-out"))
          .toBeInTheDocument();
        await expect
          .element(screen.getByText(":LOGBOOK:...", { exact: true }))
          .toBeInTheDocument();

        await user.click(screen.getByTestId("org-clock-out"));

        await expect
          .element(screen.getByTestId("org-clock-in"))
          .toBeInTheDocument();
        await expect
          .element(screen.getByTestId("org-clock-out"))
          .not.toBeInTheDocument();
        await expect
          .element(screen.getByText(":LOGBOOK:...", { exact: true }))
          .toBeInTheDocument();

        await user.click(screen.getByText(":LOGBOOK:...", { exact: true }));

        await expect
          .element(screen.getByText("CLOCK:", { exact: true }))
          .toBeInTheDocument();
        await expect
          .element(screen.getByText("=> 0:00", { exact: true }))
          .toBeInTheDocument();
      });
    });

    describe("List item manipulation", async () => {
      testWithMainTestFile.skip(
        "Can create a new list item of same type in the middle of an existing list",
        async ({ setup: [{ screen, user }, store] }) => {
          const header = screen.getByText("A header with plain list items", {
            exact: true,
          });
          await user.click(header);
          await user.click(
            screen.getByText("Plain list item 1", { exact: true }),
          );
          await user.click(screen.getByTestId("list-item-action-plus").first());

          const input = screen.getByTestId("list-item-edit");
          user.fill(input, "Plain list item 2a");

          // // Close the modal by clicking on the outside
          // await user.click(screen.getByText("Top level header", { exact: true }));

          // // New list item has the same UX
          // await user.click(
          //   screen.getByText("Plain list item 2a", { exact: true }),
          // );
          await expect
            .element(screen.getByTestId("list-item-action-plus"))
            .toBeInTheDocument();

          // The new item is inserted in the middle of 'item 1' and 'item 2'
          await expect
            .element(
              store
                .getState()
                .org.present.getIn(["files", TESTFILEPATH, "headers"])
                .get(12)
                .get("rawDescription"),
            )
            .toContain(
              "- Plain list item 1\n- Plain list item 2a\n- Plain list item 2",
            );
        },
      );
    });

    describe("Tracking TODO state changes", async () => {
      describe("Default settings", async () => {
        test("shouldLogIntoDrawer enabled", async () => {
          const [{ screen, user }, store] = await testOrgFileRenderer();
          await expect
            .element(screen.getByText(":LOGBOOK:...", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(store.getState().base.toJS().shouldLogIntoDrawer)
            .not.toBeInTheDocument();
          store.dispatch(setShouldLogIntoDrawer(true));

          await user.click(
            screen.getByText("Another top level header", { exact: true }),
          );
          await user.click(
            screen.getByText("A repeating todo", { exact: true }),
          );

          await user.click(screen.getByText("TODO", { exact: true }));
          await user.click(
            screen.getByText("A repeating todo", { exact: true }),
          );

          // After the TODO is toggled, it's still just TODO, because
          // the state got tracked
          await expect
            .element(screen.getByText("DONE", { exact: true }))
            .not.toBeInTheDocument();
          // TODO has been scheduled one day into the future
          await expect
            .element(screen.getByText("<2020-04-05 Sun +1d>", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(screen.getByText("<2020-04-06 Mon +1d>", { exact: true }))
            .toBeInTheDocument();

          await expect
            .element(screen.getByText(":LOGBOOK:...", { exact: true }))
            .toBeInTheDocument();
        });
        test("shouldLogIntoDrawer disabled", async () => {
          const [{ screen, user }, store] = await testOrgFileRenderer();
          await expect
            .element(screen.getByText(":LOGBOOK:...", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(store.getState().base.toJS().shouldLogIntoDrawer)
            .not.toBeInTheDocument();

          await user.click(
            screen.getByText("Another top level header", { exact: true }),
          );
          await user.click(
            screen.getByText("A repeating todo", { exact: true }),
          );

          await user.click(screen.getByText("TODO", { exact: true }));
          await user.click(
            screen.getByText("A repeating todo", { exact: true }),
          );

          // After the TODO is toggled, it's still just TODO, because
          // the state got tracked
          await expect
            .element(screen.getByText("DONE", { exact: true }))
            .not.toBeInTheDocument();
          // TODO has been scheduled one day into the future
          await expect
            .element(screen.getByText("<2020-04-05 Sun +1d>", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(screen.getByText("<2020-04-06 Mon +1d>", { exact: true }))
            .toBeInTheDocument();

          await expect
            .element(screen.getByText(":LOGBOOK:...", { exact: true }))
            .not.toBeInTheDocument();
        });
      });
    });

    describe("Renders everything starting from an Org file", async () => {
      testWithMainTestFile(
        "renders an Org file",
        async ({ setup: [{ screen }] }) => {
          await expect
            .element(screen.getByText(/\*/, { exact: true }))
            .toHaveLength(8);
        },
      );

      describe("Custom todo sequences", async () => {
        testWithMainTestFile(
          "It recognizes custom todo sequences and their DONE state",
          async ({ setup: [{ screen, user }] }) => {
            await user.click(
              screen.getByText("Top level header", { exact: true }),
            );
            await expect
              .element(screen.getByText("TODO", { exact: true }))
              .not.toHaveClass("todo-keyword--done-state");
            await user.click(screen.getByText("TODO", { exact: true }));
            await expect
              .element(screen.getByText("DONE", { exact: true }))
              .toHaveClass("todo-keyword--done-state");
            await expect
              .element(screen.getByText("FINISHED", { exact: true }))
              .toHaveClass("todo-keyword--done-state");
          },
        );
      });

      describe("Undo / Redo", async () => {
        testWithMainTestFile(
          "On loading an Org file, both are disabled",
          async ({ setup: [{ screen }] }) => {
            await expect
              .element(screen.getByTestId("undo"))
              .toHaveClass("header-bar__actions__item--disabled");

            await expect
              .element(screen.getByTestId("redo"))
              .toHaveClass("header-bar__actions__item--disabled");
          },
        );

        testWithMainTestFile(
          'Undo becomes available on "edit header"',
          async ({ setup: [{ screen, user }] }) => {
            await user.click(
              screen.getByText("Top level header", { exact: true }),
            );
            await user.click(screen.getByText("TODO", { exact: true }));

            // Open the the title edit textarea
            await user.click(screen.getByTestId("edit-header-title").nth(1));

            // Undo should become available
            await expect
              .element(screen.getByTestId("undo"))
              .not.toHaveClass("header-bar__actions__item--disabled");
          },
        );
      });

      describe("Planning items", async () => {
        testWithMainTestFile.skip(
          "deletes planning items",
          async ({ setup: [{ screen, user }, store] }) => {
            await user.click(
              screen.getByText("Top level header", { exact: true }),
            );
            await user.click(
              screen.getByText("A todo item with schedule and deadline", {
                exact: true,
              }),
            );
            await user.click(
              screen.getByText("<2019-09-19 Thu>", { exact: true }),
            );

            await expect
              .element(screen.getByText("SCHEDULED:", { exact: true }))
              .toBeInTheDocument();
            await expect
              .element(screen.getByText("DEADLINE:", { exact: true }))
              .toBeInTheDocument();

            // First: Delete "Scheduled" time

            // The <input type="date"> field exposes a 'x' button to
            // delete the time. There's no direct API to trigger it.
            // Hence, get the element, remove the time and fire the
            // 'change' event manually.
            let timePicker = screen.getByTestId("timestamp-selector");
            await user.fill(timePicker, "");

            // await expect
            //   .element(screen.getByText("SCHEDULED:", { exact: true }))
            //   .not.toBeInTheDocument();
            // await expect
            //   .element(screen.getByText("DEADLINE:", { exact: true }))
            //   .toBeInTheDocument();

            // // Second: Delete "Deadline" time

            // await user.click(
            //   screen.getByText("<2018-10-05 Fri>", { exact: true }),
            // );
            // // timePicker = screen.getByTestId("timestamp-selector");
            // // timePicker.value = null;
            // // await user.change(timePicker);

            // await expect
            //   .element(screen.getByText("SCHEDULED:", { exact: true }))
            //   .not.toBeInTheDocument();
            // await expect
            //   .element(screen.getByText("DEADLINE:", { exact: true }))
            //   .not.toBeInTheDocument();
          },
        );
      });

      describe("Search", async () => {
        test("renders Search for an Org file", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await expect
            .element(screen.getByText("Search", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(
              screen.getByText("A todo item with schedule and deadline", {
                exact: true,
              }),
            )
            .not.toBeInTheDocument();

          await user.click(screen.getByTitle("Show Search / Task List"));
          const drawerElem = screen.getByTestId("draggable-drawer");
          await expect
            .element(drawerElem)
            .toHaveTextContent("A todo item with schedule and deadline");
        });

        test("searches in all headers", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await user.click(screen.getByTitle("Show Search / Task List"));
          const drawerElem = screen.getByTestId("draggable-drawer");
          const input = screen.getByPlaceholder(
            "e.g. -DONE doc|man :simple|easy :assignee:nobody|none",
          );

          // All kinds of headers are visible
          await expect
            .element(drawerElem)
            .toHaveTextContent("A todo item with schedule and deadline");
          await expect
            .element(drawerElem)
            .toHaveTextContent("A header with tags");
          await expect
            .element(drawerElem)
            .toHaveTextContent("Another top level header");

          // Filter down to headers with tag :tag1:
          await user.fill(input, ":tag1");

          await expect
            .element(drawerElem)
            .toHaveTextContent("A header with tags");
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("Another top level header");
        });

        test("searches in sub-headers when narrowed", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          // Click 'narrow' on the first header
          await user.click(
            screen.getByText("Top level header", { exact: true }),
          );
          await user.click(screen.getByTestId("header-action-narrow").first());

          await user.click(screen.getByTitle("Show Search / Task List"));
          const drawerElem = screen.getByTestId("draggable-drawer");

          // Only sub-headers are visible
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("A header with tags");
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("Another top level header");
          await expect.element(drawerElem).toHaveTextContent("A nested header");
          await expect
            .element(drawerElem)
            .toHaveTextContent("A todo item with schedule and deadline");
        });
      });

      describe("Refile", async () => {
        test("removes selected header and subheader from search", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await user.click(
            screen.getByText("Top level header", { exact: true }),
          );
          await user.click(screen.getByTestId("org-refile"));

          const drawerElem = screen.getByTestId("draggable-drawer");
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("Top level header");
          await expect
            .element(drawerElem)
            .toHaveTextContent("Another top level header");
        });
      });

      describe("TaskList", async () => {
        test("renders TaskList for an Org file", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await expect
            .element(screen.getByText("Task list", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(
              screen.getByText("A todo item with schedule and deadline", {
                exact: true,
              }),
            )
            .not.toBeInTheDocument();

          await user.click(screen.getByTitle("Show Search / Task List"));
          await user.click(screen.getByText("Task List", { exact: true }));
          const drawerElem = screen.getByTestId("draggable-drawer");
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("Top level header");
          await expect
            .element(drawerElem)
            .toHaveTextContent("A todo item with schedule and deadline");
        });

        test("search in TaskList filters headers (by default only with todoKeywords)", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await user.click(screen.getByTitle("Show Search / Task List"));
          const drawerElem = screen.getByTestId("draggable-drawer");
          const input = screen.getByPlaceholder(
            "e.g. -DONE doc|man :simple|easy :assignee:nobody|none",
          );
          await user.fill(input, "a search with no results");

          await expect
            .element(drawerElem)
            .not.toHaveTextContent("A todo item with schedule and deadline");
          await user.fill(input, "todo item");

          await expect
            .element(drawerElem)
            .toHaveTextContent("A todo item with schedule and deadline");
        });

        // More rigorous testing of the search parser is here:
        // headline_filter_parser.unit.test.js
        test("search in TaskList filters headers (on demand without todoKeywords)", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await user.click(screen.getByTitle("Show Search / Task List"));
          await user.click(screen.getByText("Task List", { exact: true }));
          const drawerElem = screen.getByTestId("draggable-drawer");
          screen.getByPlaceholder(
            "e.g. -DONE doc|man :simple|easy :assignee:nobody|none",
          );

          // Is a regular header without TODO keyword
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("Another top level header");
          // Is a header with TODO keyword
          await expect
            .element(drawerElem)
            .toHaveTextContent("A repeating todo");
        });
      });

      describe("Agenda", async () => {
        test("renders Agenda for an Org file", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          // Agenda is not visible by default
          await expect
            .element(screen.getByText("Agenda", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(screen.getByText("Day", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(screen.getByText("Month", { exact: true }))
            .not.toBeInTheDocument();
          await expect
            .element(screen.getByText("A scheduled todo item", { exact: true }))
            .not.toBeInTheDocument();

          await user.click(screen.getByTitle("Show agenda"));

          await expect
            .element(screen.getByText("Agenda", { exact: true }))
            .toBeInTheDocument();
          await expect
            .element(screen.getByText("Day", { exact: true }))
            .toBeInTheDocument();
          await expect
            .element(screen.getByText("Month", { exact: true }))
            .toBeInTheDocument();

          // There should be two elements on the screen, one in the agenda and the original headline
          expect(
            screen.getByText("A todo item with schedule and deadline", {
              exact: true,
            }).length,
          ).toBe(2);
        });

        testWithMainTestFile(
          "Agenda starts on Monday by default",
          async ({ setup: [{ screen, user }] }) => {
            await user.click(screen.getByTitle("Show agenda"));
            await expect
              .element(screen.getByTestId("agenda-day").nth(0))
              .toHaveTextContent("Monday");
          },
        );

        testWithMainTestFile(
          "Clicking a TODO within the agenda highlights it in the main view",
          async ({ setup: [{ screen, user }] }) => {
            await expect
              .element(
                screen.getByText("A todo item with schedule and deadline", {
                  exact: true,
                }),
              )
              .not.toBeInTheDocument();
            await user.click(screen.getByTitle("Show agenda"));
            await expect
              .element(screen.getByText("Agenda", { exact: true }))
              .toBeVisible();
            await user.click(
              screen
                .getByText("A todo item with schedule and deadline", {
                  exact: true,
                })
                .first(),
            );
            await expect
              .element(
                screen.getByText("Agenda", {
                  exact: true,
                }),
              )
              .not.toBeInTheDocument();
            await expect
              .element(
                screen.getByText("A todo item with schedule and deadline", {
                  exact: true,
                }),
              )
              .toBeVisible();
          },
        );

        test("Clicking the Timestamp in a TODO within the agenda toggles from the date to the time", async () => {
          const [{ screen, user }, store] = await testOrgFileRenderer();
          const expectedElementedDate = new Date(2019, 8, 19, 12, 0);
          await user.click(screen.getByTitle("Show agenda"));
          const timeSinceScheduled = formatDistanceToNow(expectedElementedDate);
          await expect
            .element(screen.getByText(timeSinceScheduled, { exact: true }))
            .not.toBeInTheDocument();
          await expect.element(screen.getByText("09/19")).toBeVisible();
          await user.click(screen.getByText("09/19"));
          await expect
            .element(screen.getByText("09/19"))
            .not.toBeInTheDocument();
          await expect
            .element(screen.getByText(`${timeSinceScheduled} ago`))
            .toBeInTheDocument();
        });

        test("Agenda shows only actionable TODOs, not with a DONE state", async () => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await user.click(screen.getByTitle("Show agenda"));

          const drawerElem = screen.getByTestId("draggable-drawer");
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("A headline that's done since a loong time");
          await expect
            .element(drawerElem)
            .not.toHaveTextContent("A headline that's done a day earlier even");

          await expect
            .element(drawerElem)
            .toHaveTextContent("A todo item with schedule and deadline");
          await expect
            .element(drawerElem)
            .toHaveTextContent("A repeating todo");
        });
      });

      describe("TableEditor", async () => {
        const TABLEDRAWER: string = "table-drawer";
        const EDITCELLBUTTONID: string = "edit-cell-button";
        const EDITCELLCONTAINERID: string = "edit-cell-container";
        const CLOSEBUTTON: string = "table-drawer-close-button";
        const UPBUTTON: string = "up-button";
        const LEFTBUTTON: string = "left-button";
        const RIGHTBUTTON: string = "right-button";
        const DOWNBUTTON: string = "down-button";
        const ADDROWBUTTON: string = "add-row-button";
        const DELETEROWBUTTON: string = "delete-row-button";
        const DELETECOLUMNBUTTON: string = "delete-column-button";

        const getTestTable = getTable({
          filePath: TESTFILEPATH,
          headerIndex: 0,
          descriptionItemIndex: 0,
        });

        const getContentsOfTestTableRow = curry(
          (rowIndex: number, table: MapOf<OrgTable>): Array<OrgTableCell> => {
            const data = getContentsOfTableRow(rowIndex, table);
            return data.toJS();
          },
        );

        const getContentsOfTestTableColumn = curry(
          (
            columnIndex: number,
            table: MapOf<OrgTable>,
          ): Array<OrgTableCell> => {
            const data = getContentsOfTableColumn(columnIndex, table);
            return data.toJS();
          },
        );

        const getAllTableColumnsAsListOfLists = (
          table: MapOf<OrgTable>,
        ): Array<Array<OrgTableCell>> => {
          return pipe(
            table,
            getTableTotalColumnsCount,
            times((columnNumber: number) =>
              getContentsOfTestTableColumn(columnNumber, table),
            ),
          );
        };

        const getAllTableRowsAsListOfLists = (
          table: MapOf<OrgTable>,
        ): Array<Array<OrgTableCell>> => {
          return pipe(
            table,
            getTableTotalRowsCount,
            times((rowNumber: number) =>
              getContentsOfTestTableRow(rowNumber, table),
            ),
          );
        };

        testWithLargeTableFile(
          "opens when a table cell is clicked on",
          async ({ setup: [{ screen, user }] }) => {
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));
            // click cell to open table ediotr
            await user.click(screen.getByText("Argos", { exact: true }));
            // assert edit table component
            await expect
              .element(screen.getByTestId(TABLEDRAWER))
              .toHaveTextContent("Edit Table");
          },
        );

        testWithLargeTableFile(
          "can edit cell value",
          async ({ setup: [{ screen, user }] }) => {
            const cellToClick = "Bauschan";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));
            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert pencil edit button exists
            await expect
              .element(screen.getByTestId(EDITCELLBUTTONID))
              .toBeInTheDocument();

            // click cell again
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // // click pencil to edit cell
            await user.click(screen.getByTestId(EDITCELLBUTTONID));

            await expect
              .element(screen.getByTestId(EDITCELLCONTAINERID))
              .toBeInTheDocument();

            const newValue = "Motz";
            await user.fill(screen.getByTestId(EDITCELLCONTAINERID), newValue);
            await user.click(screen.getByText("Edit Table", { exact: true }));
            await expect
              .element(screen.getByText(newValue, { exact: true }))
              .toBeInTheDocument();
          },
        );

        testWithLargeTableFile(
          "can insert timestamp in a cell",
          async ({ setup: [{ screen, user }] }) => {
            const cellToClick = "Luster";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));
            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert pencil edit button exists
            await expect
              .element(screen.getByTestId(EDITCELLBUTTONID))
              .toBeInTheDocument();

            const cellToEdit = screen
              .getByText(cellToClick, { exact: true })
              .nth(1);
            // click cell again
            await user.click(cellToEdit);
            // click pencil to edit cell

            await user.click(screen.getByTestId(EDITCELLBUTTONID));

            const expectedDate = format("yyyy-MM-dd EEE HH:mm", new Date());

            // click insert timestamp
            await user.click(
              screen.getByText("Insert timestamp", { exact: true }),
            );
            await user.click(screen.getByText("Edit Table", { exact: true }));

            await expect
              .element(screen.getByText(expectedDate))
              .toBeInTheDocument();
          },
        );

        testWithLargeTableFile(
          "Can choose another cell in the middle of edit and last edit will be saved",
          async ({ setup: [{ screen, user }] }) => {
            const cellToClick = "190";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));
            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));

            // click cell again
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // // click pencil to edit cell
            await user.click(screen.getByTestId(EDITCELLBUTTONID));

            const newValue = "325";
            await user.fill(screen.getByTestId(EDITCELLCONTAINERID), newValue);

            const secondCellToClick = "Jip";

            await user.click(
              screen.getByText(secondCellToClick, { exact: true }).nth(1),
            );

            // element will appear twice, in the TableEditorModal
            // and the table in the header description
            expect(screen.getByText(newValue, { exact: true }).length).toBe(2);

            await expect
              .element(screen.getByText(cellToClick, { exact: true }))
              .not.toBeInTheDocument();
          },
        );

        testWithLargeTableFile(
          "Can close table in the middle of edit and the edit will still be saved",
          async ({ setup: [{ screen, user }] }) => {
            const cellToClick = "unknown";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));
            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));

            // click cell again
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // // click pencil to edit cell
            await user.click(screen.getByTestId(EDITCELLBUTTONID));

            const newValue = "Dora Spenlow";
            await user.fill(screen.getByTestId(EDITCELLCONTAINERID), newValue);

            await user.click(screen.getByTestId(CLOSEBUTTON));

            await expect
              .element(screen.getByText(newValue, { exact: true }))
              .toBeInTheDocument();

            await expect
              .element(screen.getByText(cellToClick, { exact: true }))
              .not.toBeInTheDocument();
          },
        );

        testWithLargeTableFile(
          "can move row up",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "6";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));

            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the move right button exists
            await expect
              .element(screen.getByTestId(UPBUTTON))
              .toBeInTheDocument();

            const tableBeforeMove = getTestTable(store.getState());

            const [firstTestRowBeforeEdit, secondTestRowBeforeEdit] = flap(
              tableBeforeMove,
            )([getContentsOfTestTableRow(4), getContentsOfTestTableRow(5)]);

            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // move row up
            await user.click(screen.getByTestId(UPBUTTON));
            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const [firstTestRowAfterEdit, secondTestRowAfterEdit] = flap(
              tableAfterMove,
            )([getContentsOfTestTableRow(4), getContentsOfTestTableRow(5)]);

            expect(firstTestRowBeforeEdit).toStrictEqual(
              secondTestRowAfterEdit,
            );
            expect(secondTestRowBeforeEdit).toStrictEqual(
              firstTestRowAfterEdit,
            );
          },
        );

        testWithLargeTableFile(
          "can move row down",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "17";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));

            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the move right button exists
            await expect
              .element(screen.getByTestId(DOWNBUTTON))
              .toBeInTheDocument();

            const tableBeforeMove = getTestTable(store.getState());

            const [firstTestRowBeforeEdit, secondTestRowBeforeEdit] = flap(
              tableBeforeMove,
            )([getContentsOfTestTableRow(9), getContentsOfTestTableRow(10)]);

            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // move row down
            await user.click(screen.getByTestId(DOWNBUTTON));
            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const [firstTestRowAfterEdit, secondTestRowAfterEdit] = flap(
              tableAfterMove,
            )([getContentsOfTestTableRow(9), getContentsOfTestTableRow(10)]);

            expect(firstTestRowBeforeEdit).toStrictEqual(
              secondTestRowAfterEdit,
            );
            expect(secondTestRowBeforeEdit).toStrictEqual(
              firstTestRowAfterEdit,
            );
          },
        );

        testWithLargeTableFile(
          "can move column to the right",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "Rufus";

            await user.click(screen.getByText("Dogs", { exact: true }));

            const tableBeforeMove = getTestTable(store.getState());
            // get the first column

            const [firstTestColumnBeforeEdit, secondTestColumnBeforeEdit] =
              flap(tableBeforeMove)([
                getContentsOfTestTableColumn(0),
                getContentsOfTestTableColumn(1),
              ]);

            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the move right button exists
            await expect
              .element(screen.getByTestId(RIGHTBUTTON))
              .toBeInTheDocument();
            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // move column to the right
            await user.click(screen.getByTestId(RIGHTBUTTON));

            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const [firstTestColumnAfterEdit, secondTestColumnAfterMove] = flap(
              tableAfterMove,
            )([
              getContentsOfTestTableColumn(0),
              getContentsOfTestTableColumn(1),
            ]);

            expect(firstTestColumnBeforeEdit).toStrictEqual(
              secondTestColumnAfterMove,
            );
            expect(secondTestColumnBeforeEdit).toStrictEqual(
              firstTestColumnAfterEdit,
            );
          },
        );

        testWithLargeTableFile(
          "can move column to the left",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "Edward Rochester";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));

            const tableBeforeMove = getTestTable(store.getState());

            const [firstTestColumnBeforeEdit, secondTestColumnBeforeEdit] =
              flap(tableBeforeMove)([
                getContentsOfTestTableColumn(2),
                getContentsOfTestTableColumn(3),
              ]);

            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the move right button exists
            await expect
              .element(screen.getByTestId(LEFTBUTTON))
              .toBeInTheDocument();
            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // move column to the left
            await user.click(screen.getByTestId(LEFTBUTTON));
            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const [firstTestColumnAfterEdit, secondTestColumnAfterMove] = flap(
              tableAfterMove,
            )([
              getContentsOfTestTableColumn(2),
              getContentsOfTestTableColumn(3),
            ]);

            expect(firstTestColumnBeforeEdit).toStrictEqual(
              secondTestColumnAfterMove,
            );
            expect(secondTestColumnBeforeEdit).toStrictEqual(
              firstTestColumnAfterEdit,
            );
          },
        );

        testWithLargeTableFile(
          "can add row",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "Anika R.";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));

            const tableBeforeMove = getTestTable(store.getState());

            const [firstTestRowBeforeEdit, secondTestRowBeforeEdit] = flap(
              tableBeforeMove,
            )([getContentsOfTestTableRow(7), getContentsOfTestTableRow(8)]);

            const rowCountBeforeEdit = getTableTotalRowsCount(tableBeforeMove);

            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the add row button exists
            await expect
              .element(screen.getByTestId(ADDROWBUTTON))
              .toBeInTheDocument();
            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // add row
            await user.click(screen.getByTestId(ADDROWBUTTON));
            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const [
              firstTestRowAfterEdit,
              secondTestRowAfterEdit,
              thirdTestRowAfterEdit,
            ] = flap(tableAfterMove)([
              getContentsOfTestTableRow(7),
              getContentsOfTestTableRow(8),
              getContentsOfTestTableRow(9),
            ]);

            const rowCountAfterEdit = getTableTotalRowsCount(tableAfterMove);

            expect(rowCountAfterEdit).toEqual(rowCountBeforeEdit + 1);
            expect(firstTestRowAfterEdit).toStrictEqual(firstTestRowBeforeEdit);
            expect(thirdTestRowAfterEdit).toStrictEqual(
              secondTestRowBeforeEdit,
            );
          },
        );

        testWithLargeTableFile(
          "can add column",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "45";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));

            const tableBeforeMove = getTestTable(store.getState());

            const [firstTestColumnBeforeEdit, secondTestColumnBeforeEdit] =
              flap(tableBeforeMove)([
                getContentsOfTestTableColumn(2),
                getContentsOfTestTableColumn(3),
              ]);

            const columnCountBeforeEdit =
              getTableTotalColumnsCount(tableBeforeMove);
            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the add column button exists
            await expect
              .element(screen.getByTestId("add-column-button"))
              .toBeInTheDocument();
            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // add column
            await user.click(screen.getByTestId("add-column-button"));
            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const [
              firstTestColumnAfterEdit,
              secondTestColumnAfterEdit,
              thirdTestColumnAfterEdit,
            ] = flap(tableAfterMove)([
              getContentsOfTestTableColumn(2),
              getContentsOfTestTableColumn(3),
              getContentsOfTestTableColumn(4),
            ]);

            const columnCountAfterEdit =
              getTableTotalColumnsCount(tableAfterMove);

            expect(columnCountAfterEdit).toEqual(columnCountBeforeEdit + 1);
            expect(firstTestColumnAfterEdit).toStrictEqual(
              firstTestColumnBeforeEdit,
            );
            expect(thirdTestColumnAfterEdit).toStrictEqual(
              secondTestColumnBeforeEdit,
            );
            expect(secondTestColumnAfterEdit.length).toEqual(
              firstTestColumnBeforeEdit.length,
            );
            expect(secondTestColumnAfterEdit).not.toEqual(
              secondTestColumnBeforeEdit,
            );
          },
        );

        testWithLargeTableFile(
          "can delete row",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "Gyp";
            // click table
            await user.click(screen.getByText("Dogs", { exact: true }));

            const tableBeforeMove = getTestTable(store.getState());

            const testRowToDelete = getContentsOfTestTableRow(
              6,
              tableBeforeMove,
            );
            const rowCountBeforeEdit = getTableTotalRowsCount(tableBeforeMove);

            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the delete row button exists
            await expect
              .element(screen.getByTestId(DELETEROWBUTTON))
              .toBeInTheDocument();
            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // delete row
            await user.click(screen.getByTestId(DELETEROWBUTTON));
            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const tableRowsAfterEdit =
              getAllTableRowsAsListOfLists(tableAfterMove);
            const rowCountAfterEdit = getTableTotalRowsCount(tableAfterMove);

            const setOfTableRowsAfterEdit = new Set(tableRowsAfterEdit);

            expect(rowCountAfterEdit).toEqual(rowCountBeforeEdit - 1);
            expect(setOfTableRowsAfterEdit.has(testRowToDelete)).toBeFalsy();
          },
        );

        testWithLargeTableFile(
          "can delete column",
          async ({ setup: [{ screen, user }, store] }) => {
            const cellToClick = "Score";
            // click tablep
            await user.click(screen.getByText("Dogs", { exact: true }));

            const tableBeforeMove = getTestTable(store.getState());

            const testColumnToDelete = getContentsOfTestTableColumn(
              4,
              tableBeforeMove,
            );
            const columnCountBeforeEdit =
              getTableTotalColumnsCount(tableBeforeMove);

            // click cell to open table editor
            await user.click(screen.getByText(cellToClick, { exact: true }));
            // assert the delete column button exists
            await expect
              .element(screen.getByTestId(DELETECOLUMNBUTTON))
              .toBeInTheDocument();
            // click cell in table editor
            await user.click(
              screen.getByText(cellToClick, { exact: true }).nth(1),
            );
            // delete column
            await user.click(screen.getByTestId(DELETECOLUMNBUTTON));
            // exit table editor
            await user.click(screen.getByTestId(CLOSEBUTTON));

            const tableAfterMove = getTestTable(store.getState());

            const tableColumnsAfterEdit =
              getAllTableColumnsAsListOfLists(tableAfterMove);
            const columnCountAfterEdit =
              getTableTotalColumnsCount(tableAfterMove);

            const setOfTableColumnsAfterEdit = new Set(tableColumnsAfterEdit);
            expect(columnCountAfterEdit).toEqual(columnCountBeforeEdit - 1);
            expect(
              setOfTableColumnsAfterEdit.has(testColumnToDelete),
            ).toBeFalsy();
          },
        );

        test("Render table cells, edit a timestamp, then exit all popups", async () => {
          const [{ user, screen }] =
            await testOrgFileRenderer(tableWithTimestamps);
          await user.click(screen.getByText("Deadlift"));
          await user.click(screen.getByText("[2025-10-31 Fri 23:34]"));
          const tableEditorModalLocator = screen.getByTestId(TABLEDRAWER);
          await user.click(
            tableEditorModalLocator.getByText("[2025-10-31 Fri 23:34]"),
          );
          // change date
          await user.fill(
            screen.getByTestId(CHANGETIMESTAMPDATE),
            "2026-12-14",
          );
          // click outside of timestamp modal to exit
          // exit tableEditor
          // confirm edit was saved
        });
      });

      describe("Link recognition", async () => {
        testWithMainTestFile(
          "recognizes canonical format +xxxxxxxxx phone numbers",
          async ({ setup: [{ screen, user }] }) => {
            await user.click(
              screen.getByText(
                "A header with a URL, mail address and phone number as content",
                { exact: true },
              ),
            );
            const elem = screen.getByText("+49123456789", { exact: true });
            // There's exactly one phone number
            expect(elem.length).toEqual(1);
            // And it renders as such
            await expect
              .element(elem)
              .toHaveAttribute("href", "tel:+49123456789");
            await expect.element(elem).toHaveTextContent("+49123456789");
          },
        );

        test.for([
          // US
          "123-456-7890",
          "(123) 456-7890",
          "123 456 7890",
          "123.456.7890",
          "+91 (123) 456-7890",
          // Swiss
          "0783268674",
          "078 326 86 74",
          "041783268675",
          "0041783268674",
          "+41783268676",
          "+41783268677",
        ])("recognizes %i as a phone number", async (phoneNumber) => {
          const [{ screen, user }] = await testOrgFileRenderer();
          await user.click(
            screen.getByText(
              "A header with a URL, mail address and phone number as content",
              { exact: true },
            ),
          );

          const elem = screen.getByText(phoneNumber, { exact: true });
          expect(elem.length).toEqual(1);
          await expect
            .element(elem)
            .toHaveAttribute("href", `tel:${phoneNumber}`);
          await expect.element(elem).toHaveTextContent(phoneNumber);
        });

        testWithMainTestFile(
          "does not recognize random numbers as phone numbers",
          async ({ setup: [{ screen, user }] }) => {
            await user.click(
              screen.getByText(
                "A header with a URL, mail address and phone number as content",
                { exact: true },
              ),
            );

            const number: string = "05 05 05";
            const elem = screen.getByText(number, { exact: true });
            expect(elem.length).toEqual(1);
            await expect
              .element(elem)
              .not.toHaveAttribute("href", `tel:${number}`);
            await expect.element(elem).toHaveTextContent(number);
          },
        );

        testWithMainTestFile(
          "recognizes URLs",
          async ({ setup: [{ screen, user }] }) => {
            await user.click(
              screen.getByText(
                "A header with a URL, mail address and phone number as content",
                { exact: true },
              ),
            );
            const elem = screen.getByText("https://foo.bar.baz/xyz?a=b&d#foo", {
              exact: true,
            });
            // There's exactly one such URL
            expect(elem.length).toEqual(1);
            // And it renders as such
            await expect
              .element(elem)
              .toHaveAttribute("href", "https://foo.bar.baz/xyz?a=b&d#foo");
            await expect
              .element(elem)
              .toHaveTextContent("https://foo.bar.baz/xyz?a=b&d#foo");
          },
        );

        describe("recognizes file: links", async () => {
          testWithLinks(
            "relative link to .org file",
            async ({ setup: [{ screen, user }] }) => {
              const elem = screen.getByText(
                "an existing .org file in the same directory",
                { exact: true },
              );

              // There's exactly one such URL
              expect(elem.length).toEqual(1);
              // And it renders as such
              await expect
                .element(elem)
                .toHaveAttribute(
                  "data-target",
                  "/dir1/dir2/schedule_and_timestamps.org",
                );
              await expect
                .element(elem)
                .toHaveTextContent(
                  "an existing .org file in the same directory",
                );
            },
          );

          testWithLinks(
            "relative link to subdir",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText("subdir", { exact: true });
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("href", "/files/dir1/dir2/subdir");
              await expect.element(elem).toHaveTextContent("subdir");
            },
          );

          testWithLinks(
            "relative link to subdir/",
            async ({ setup: [{ screen }] }) => {
              const elem = screen.getByText("subdir/", { exact: true });
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("href", "/files/dir1/dir2/subdir/");
              await expect.element(elem).toHaveTextContent("subdir/");
            },
          );

          testWithLinks(
            "relative link to fictitious .org file in subdir",
            async ({ setup: [{ screen }] }) => {
              const elem = screen.getByText(
                "a fictitious .org file in a sub-directory",
                { exact: true },
              );

              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("data-target", "/dir1/dir2/subdir/foo.org");
              await expect
                .element(elem)
                .toHaveTextContent("a fictitious .org file in a sub-directory");
            },
          );

          testWithLinks(
            "relative link to fictitious .org file in a parent directory",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText(
                "a fictitious .org file in a parent directory",
                { exact: true },
              );
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("data-target", "/dir1/foo.org_archive");
              await expect
                .element(elem)
                .toHaveTextContent(
                  "a fictitious .org file in a parent directory",
                );
            },
          );

          testWithLinks(
            "relative link to ../subdir",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText("../subdir", { exact: true });
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("href", "/files/dir1/subdir");
              await expect.element(elem).toHaveTextContent("../subdir");
            },
          );

          testWithLinks(
            "relative link to ../subdir/",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText("../subdir/", { exact: true });
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("href", "/files/dir1/subdir/");
              await expect.element(elem).toHaveTextContent("../subdir/");
            },
          );

          testWithLinks(
            "relative link to fictitious .org file in a grand-parent directory",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText(
                "a fictitious .org file in a grand-parent directory",
                { exact: true },
              );
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("data-target", "/foo.org");
              await expect
                .element(elem)
                .toHaveTextContent(
                  "a fictitious .org file in a grand-parent directory",
                );
            },
          );

          testWithLinks(
            "relative link to fictitious .org file in a too-high ancestor directory",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText(
                "a fictitious .org file in a too-high ancestor directory",
                { exact: true },
              );
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute(
                  "data-target",
                  "../../../../too-high-to-access-file.org",
                );
              await expect
                .element(elem)
                .toHaveTextContent(
                  "a fictitious .org file in a too-high ancestor directory",
                );
            },
          );

          testWithLinks(
            "relative link to too-high ancestor directory",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText("a too-high ancestor directory", {
                exact: true,
              });
              expect(elem.length).toEqual(1);
              // INFO: This file cannot be opened, because it is not
              //             // visible from within the share given to org-everywhere.
              await expect
                .element(elem)
                .toHaveAttribute(
                  "data-target",
                  "../../../../too-high-to-access-directory",
                );
              await expect
                .element(elem)
                .toHaveTextContent("a too-high ancestor directory");
            },
          );

          testWithLinks(
            "absolute link to fictitious .org file in home directory",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText(
                "a fictitious .org file in home directory",
                { exact: true },
              );
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("data-target", "~/foo/bar/baz.org");
              // INFO: This file cannot really be opened, because
              //             // org-everywhere doesn't know the directory structure of the
              //             // user. I.e. the file link might be
              //             // `file:~/Dropbox/org/things.org`. Then, org-everywhere would
              //             // have to remove the `Dropbox` folder and try and see if
              //             // it can find the file underneath.
              await expect
                .element(elem)
                .toHaveTextContent("a fictitious .org file in home directory");
            },
          );

          testWithLinks(
            "absolute link to fictitious .org file",
            async ({ setup: [{ screen, user }, store] }) => {
              const elem = screen.getByText("a fictitious .org file", {
                exact: true,
              });
              expect(elem.length).toEqual(1);
              await expect
                .element(elem)
                .toHaveAttribute("data-target", "/foo/bar/baz.org");
              await expect
                .element(elem)
                .toHaveTextContent("a fictitious .org file");
            },
          );
        });

        testWithMainTestFile(
          "recognizes email addresses",
          async ({ setup: [{ screen, user }] }) => {
            await user.click(
              screen.getByText(
                "A header with a URL, mail address and phone number as content",
                { exact: true },
              ),
            );
            const elem = screen.getByText("foo.bar@baz.org", { exact: true });
            // There's exactly one such email address
            expect(elem.length).toEqual(1);
            // And it renders as such
            await expect
              .element(elem)
              .toHaveAttribute("href", "mailto:foo.bar@baz.org");
            await expect.element(elem).toHaveTextContent("foo.bar@baz.org");
          },
        );
      });
    });
  });
});
