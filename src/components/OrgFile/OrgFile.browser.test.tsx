import React from "react";
import { describe, test, expect } from "vitest";
import thunk from "redux-thunk";
import { MemoryRouter } from "react-router-dom";
import { Provider } from "react-redux";
import { createStore, applyMiddleware } from "redux";
import OrgFile from "./";
import HeaderBar from "../HeaderBar";
import tableWithTimestamps from "../../../test_helpers/fixtures/table_with_timestamps.org?raw";
import mainTestFile from "../../../test_helpers/fixtures/main_test_file.org?raw";
import {
  renderWithRouter,
  sleep,
} from "../../../test_helpers/BrowserTestingHelpers";
import {
  TESTBASESTATE,
  TESTFILEPATH,
  TESTINITIALENTRIES,
} from "../../../test_helpers/Constants";
import rootReducer from "../../reducers/";
import { setShouldLogIntoDrawer } from "../../actions/base";
import { setPath, parseFile } from "../../actions/org";
import type { UserEvent, RenderResult } from "vitest/browser";

const testOrgFileRenderer = async (
  testOrgFile: string,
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

describe("OrgFile integration tests", async () => {
  const TABLEDRAWERCLOSEBUTTON: string = "table-drawer-close-button";
  const TABLEDRAWER: string = "table-drawer";
  const CHANGETIMESTAMPDATE: string = "change-date";

  describe("Tracking TODO state changes", async () => {
    describe("Default settings", async () => {
      test("shouldLogIntoDrawer enabled", async () => {
        const [{ user, screen }, store] =
          await testOrgFileRenderer(mainTestFile);
        expect(store.getState().base.toJS().shouldLogIntoDrawer).toBeFalsy();
        store.dispatch(setShouldLogIntoDrawer(true));
        expect(screen.getByText(":LOGBOOK:...").query()).toBeFalsy();

        await user.click(screen.getByText("Another top level header"));
        await user.click(screen.getByText("A repeating todo"));
        await user.click(screen.getByText("TODO", { exact: true }));

        expect(screen.getByText("TODO A repeating todo")).toBeTruthy();

        await user.click(screen.getByText("A repeating todo"));
        await user.click(screen.getByText("LOGBOOK:..."));
        expect(screen.getByText('State "DONE"')).toBeTruthy();

        // TODO has been scheduled one day into the future
        expect(screen.getByText("<2020-04-05 Sun +1d>").query()).toBeFalsy();
        expect(screen.getByText("<2020-04-06 Mon +1d>")).toBeTruthy();
      });

      test("shouldLogIntoDrawer disabled", async () => {
        const [{ user, screen }, store] =
          await testOrgFileRenderer(mainTestFile);
        expect(store.getState().base.toJS().shouldLogIntoDrawer).toBeFalsy();

        await user.click(screen.getByText("Another top level header"));
        await user.click(screen.getByText("A repeating todo"));

        await user.click(screen.getByText("TODO", { exact: true }));
        await user.click(screen.getByText("A repeating todo"));

        // After the TODO is toggled, it's still just TODO, because
        // the state got tracked
        expect(screen.getByText("TODO A repeating todo")).toBeTruthy();
        expect(screen.getByText('State "DONE"')).toBeTruthy();
        expect(screen.getByText(":LOGBOOK:...").query()).toBeFalsy();

        expect(screen.getByText("<2020-04-05 Sun +1d>").query()).toBeFalsy();
        expect(screen.getByText("<2020-04-06 Mon +1d>")).toBeTruthy();
      });
    });
  });

  // describe("Tables + timestamps", async () => {
  //   test("Render table cells, edit a timestamp, then exit all popups", async () => {
  //     const [{ user, screen }] = await testOrgFileRenderer(tableWithTimestamps);
  //     await user.click(screen.getByText("Deadlift"));
  //     await user.click(screen.getByText("[2025-10-31 Fri 23:34]"));
  //     const tableEditorModalLocator = screen.getByTestId(TABLEDRAWER)
  //     await user.click(tableEditorModalLocator.getByText("[2025-10-31 Fri 23:34]"))
  //     // change date
  //     await user.fill(screen.getByTestId(CHANGETIMESTAMPDATE),"2026-12-14");
  //     // click outside of timestamp modal to exit
  //     await user.click(document.body);
  //     // exit tableEditor
  //     // confirm edit was saved
  //     await sleep(2000)
  //   });
  // });
});
