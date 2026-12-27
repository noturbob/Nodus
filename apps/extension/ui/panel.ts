import { browser } from "wxt/browser";

export function panelControl(windowId: number) {
  const { sidebarAction } = browser as typeof browser & {
    sidebarAction?: { open(): Promise<void> };
  };
  if (sidebarAction?.open)
    return { label: "Open sidebar", open: () => sidebarAction.open() };
  if (browser.sidePanel?.open)
    return {
      label: "Open side panel",
      open: () => browser.sidePanel.open({ windowId }),
    };
  return {
    label: "Open controls in a tab",
    open: () =>
      browser.tabs.create({ url: browser.runtime.getURL("/sidepanel.html") }),
  };
}
