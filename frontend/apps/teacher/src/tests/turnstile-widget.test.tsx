/**
 * Unit tests for TurnstileWidget. window.turnstile is a stub, so no Cloudflare script loads.
 */
import "@testing-library/jest-dom";
import { act, render } from "@testing-library/react";
import { TurnstileWidget } from "../components/signup/TurnstileWidget";

type RenderOptions = {
  sitekey: string;
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
};

const turnstile = {
  render: jest.fn((_el: HTMLElement, _opts: RenderOptions) => "widget-1"),
  reset: jest.fn(),
  remove: jest.fn(),
};

function renderedOptions(): RenderOptions {
  return turnstile.render.mock.calls[0][1];
}

async function renderWidget(resetKey = 0) {
  const onToken = jest.fn();
  const onError = jest.fn();
  const view = render(
    <TurnstileWidget
      siteKey="site-key"
      resetKey={resetKey}
      onToken={onToken}
      onError={onError}
    />,
  );
  await act(async () => {}); // let the script promise resolve
  return { onToken, onError, view };
}

beforeEach(() => {
  jest.clearAllMocks();
  window.turnstile = turnstile;
});

afterEach(() => {
  delete window.turnstile;
  document.head
    .querySelectorAll("script[src*='turnstile']")
    .forEach((script) => script.remove());
});

function turnstileScripts(): HTMLScriptElement[] {
  return Array.from(
    document.head.querySelectorAll<HTMLScriptElement>(
      "script[src*='turnstile']",
    ),
  );
}

test("test_turnstile_widget_when_mounted_then_renders_with_site_key", async () => {
  await renderWidget();

  expect(turnstile.render).toHaveBeenCalledTimes(1);
  expect(renderedOptions().sitekey).toBe("site-key");
});

test("test_turnstile_widget_when_solved_then_expired_then_reports_token_then_null", async () => {
  const { onToken } = await renderWidget();

  act(() => renderedOptions().callback("token-1"));
  act(() => renderedOptions()["expired-callback"]());

  expect(onToken.mock.calls).toEqual([["token-1"], [null]]);
});

test("test_turnstile_widget_when_widget_errors_then_clears_token_and_reports_error", async () => {
  const { onToken, onError } = await renderWidget();

  act(() => renderedOptions()["error-callback"]());

  expect(onToken).toHaveBeenCalledWith(null);
  expect(onError).toHaveBeenCalledTimes(1);
});

test("test_turnstile_widget_when_reset_key_changes_then_resets_and_clears_token", async () => {
  const { onToken, onError, view } = await renderWidget();

  view.rerender(
    <TurnstileWidget
      siteKey="site-key"
      resetKey={1}
      onToken={onToken}
      onError={onError}
    />,
  );

  expect(turnstile.reset).toHaveBeenCalledWith("widget-1");
  expect(onToken).toHaveBeenCalledWith(null);
});

test("test_turnstile_widget_when_unmounted_then_removes_widget", async () => {
  const { view } = await renderWidget();

  view.unmount();

  expect(turnstile.remove).toHaveBeenCalledWith("widget-1");
});

test("test_turnstile_widget_when_script_loads_without_api_then_next_mount_retries", async () => {
  delete window.turnstile;
  const first = await renderWidget();
  await act(async () => {
    turnstileScripts()[0].onload?.(new Event("load"));
  });
  expect(first.onError).toHaveBeenCalledTimes(1);
  first.view.unmount();

  const second = await renderWidget();
  // A fresh script tag: the failed load was not cached.
  expect(turnstileScripts()).toHaveLength(2);
  window.turnstile = turnstile;
  await act(async () => {
    turnstileScripts()[1].onload?.(new Event("load"));
  });

  expect(turnstile.render).toHaveBeenCalledTimes(1);
  expect(second.onError).not.toHaveBeenCalled();
});
