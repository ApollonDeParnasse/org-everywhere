import classNames from "classnames";
import { List, Set } from "immutable";
import React, { Fragment, useEffect, useRef } from "react";
import { connect, useDispatch } from "react-redux";
import { Redirect, Route, Switch, withRouter } from "react-router-dom";
import { sync } from "../../actions/org";
import { downloadFile } from "../../actions/sync_backend";
import { loadTheme } from "../../lib/color";
import { STATIC_FILE_PREFIX } from "../../lib/org_utils";
import CaptureTemplatesEditor from "../CaptureTemplatesEditor";
import FileBrowser from "../FileBrowser";
import FileSettingsEditor from "../FileSettingsEditor";
import HeaderBar from "../HeaderBar";
import KeyboardShortcutsEditor from "../KeyboardShortcutsEditor";
import LoadingIndicator from "../LoadingIndicator";
import OrgFile from "../OrgFile";
import PrivacyPolicy from "../PrivacyPolicy";
import Settings from "../Settings";
import "./stylesheet.css";

const renderSampleFile = () => {
  return (
    <OrgFile
      staticFile="sample"
      shouldDisableDirtyIndicator={true}
      shouldDisableActionDrawer={false}
      shouldDisableSyncButtons={true}
      parsingErrorMessage={
        "The contents of sample.org couldn't be loaded. You probably forgot to set the environment variable - see the Development section of README.org for details!"
      }
    />
  );
};

const renderFileBrowser = ({
  match: {
    params: { path = "" },
  },
}) => {
  if (!!path) {
    path = "/" + path;
  }
  return <FileBrowser path={path} />;
};

const Entry = (props) => {
  const dispatch = useDispatch();

  const renderFile = ({
    match: {
      params: { path },
    },
  }) => {
    if (!!path) {
      path = "/" + path;
    }
    if (
      props.path &&
      !props.path.startsWith(STATIC_FILE_PREFIX) &&
      props.path !== path
    ) {
      dispatch(
        sync({
          path: props.path,
        }),
      );
      return <Redirect push to={"/file" + props.path} />;
    } else {
      return (
        <OrgFile
          path={path}
          shouldDisableDirtyIndicator={false}
          shouldDisableActionDrawer={false}
          shouldDisableSyncButtons={false}
        />
      );
    }
  };
  const shouldPromptWhenLeaving = () => {
    return props.hasDirtyFiles;
  };

  const isMounted = useRef(false);
  useEffect(() => {
    if (!isMounted.current) {
      isMounted.current = true;

      props.filesToLoad.forEach((path) => dispatch(downloadFile(path)));
      props.filesToSync.forEach((path) =>
        dispatch(
          sync({
            path,
          }),
        ),
      );
    } else {
      shouldPromptWhenLeaving()
        ? (window.onbeforeunload = () => true)
        : (window.onbeforeunload = undefined);
    }
  });
  const cleanup = useRef(null);
  cleanup.current = () => {
    window.onbeforeunload = undefined;
  };
  useEffect(() => {
    return () => {
      if (isMounted.current) {
        isMounted.current = false;
        cleanup.current?.();
      }
    };
  }, []);
  const {
    isAuthenticated: isAuthenticated,
    loadingMessage: loadingMessage,
    fontSize: fontSize,
    activeModalPage: activeModalPage,
    pendingCapture: pendingCapture,
    location: { pathname: pathname },
    colorScheme: colorScheme,
    theme: theme,
    defaultFilePath: defaultFilePath,
  } = props;
  loadTheme(theme, colorScheme);
  const pendingCapturePath =
    !!pendingCapture && `/file${pendingCapture.get("capturePath")}`;
  const shouldRedirectToCapturePath =
    pendingCapturePath && pendingCapturePath !== pathname;
  const className = classNames("App entry-container", {
    "entry-container--large-font": fontSize === "Large",
  });
  return (
    <div className={className}>
      <HeaderBar />
      <LoadingIndicator message={loadingMessage} />

      {isAuthenticated &&
        ([
          "keyboard_shortcuts_editor",
          "settings",
          "capture_templates_editor",
          "file_settings_editor",
          "sample",
        ].includes(activeModalPage) ? (
          <Fragment>
            {activeModalPage === "keyboard_shortcuts_editor" && (
              <KeyboardShortcutsEditor />
            )}
            {activeModalPage === "capture_templates_editor" && (
              <CaptureTemplatesEditor />
            )}
            {activeModalPage === "file_settings_editor" && (
              <FileSettingsEditor />
            )}
          </Fragment>
        ) : (
          <Switch>
            {shouldRedirectToCapturePath && (
              <Redirect to={pendingCapturePath} />
            )}
            <Route path="/privacy-policy" exact component={PrivacyPolicy} />
            <Route path="/file/:path+" render={renderFile} />
            <Route path="/files/:path*" render={renderFileBrowser} />
            <Route path="/sample" exact={true} render={renderSampleFile} />
            <Route path="/settings" exact={true}>
              <Settings />
            </Route>
            {defaultFilePath ? (
              <Redirect to={defaultFilePath} />
            ) : (
              <Redirect to="/files" />
            )}
          </Switch>
        ))}
    </div>
  );
};
const mapStateToProps = (state) => {
  const files = state.org.present.get("files");
  const path = state.org.present.get("path");
  const defaultFilePath = state.org.present
    .get("fileSettings")
    .filter((setting) => setting.get("defaultOnStartup"))
    .map((setting) => `file${setting.get("path")}`)
    .first();
  const filesToLoadOnStartup = state.org.present
    .get("fileSettings")
    .filter((setting) => setting.get("loadOnStartup"))
    .map((setting) => setting.get("path"));
  const loadedFiles = Set.fromKeys(files);
  const fileIsLoaded = (path) => loadedFiles.includes(path);
  const filesToLoad = filesToLoadOnStartup.filter(
    (path) => !fileIsLoaded(path),
  );
  const filesToSync = filesToLoadOnStartup.filter((path) => fileIsLoaded(path));
  const hasDirtyFiles = !!files.find((file) => file.get("isDirty"));

  return {
    path,
    filesToLoad,
    filesToSync,
    defaultFilePath,
    loadingMessage: state.base.get("loadingMessage"),
    isAuthenticated: state.syncBackend.get("isAuthenticated"),
    fontSize: state.base.get("fontSize"),
    activeModalPage: state.base.get("modalPageStack", List()).last(),
    pendingCapture: state.org.present.get("pendingCapture"),
    hasDirtyFiles,
    colorScheme: state.base.get("colorScheme"),
    theme: state.base.get("theme"),
  };
};
export default withRouter(connect(mapStateToProps)(Entry));
