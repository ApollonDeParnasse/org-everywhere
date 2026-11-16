import React from "react";
import { render, type RenderResult } from "vitest-browser-react";
import { type UserEvent, userEvent } from "vitest/browser";
import { BrowserRouter } from "react-router-dom";

export const setup = async (
  jsx: React.JSX.Element,
): Promise<{ user: UserEvent; screen: RenderResult }> => {
  const screen = await render(jsx);
  return {
    user: userEvent.setup(),
    screen,
  };
};

export const renderWithRouter = async (
  ui: React.ReactNode,
  { route = "/" } = {},
): Promise<{ user: UserEvent; screen: RenderResult }> => {
  window.history.pushState({}, "Test page", route);
  const screen = await render(ui, { wrapper: BrowserRouter });
  return {
    user: userEvent.setup(),
    screen,
  };
};

export const sleep = async (ms: number): Promise<void> =>
  await new Promise((resolve) => setTimeout(resolve, ms));
