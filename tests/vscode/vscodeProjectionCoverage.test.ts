import { SOURCE_THEMES, sourceTheme, VSCODE_PROJECTION } from '../support/themes.js';
import { expect, test } from 'bun:test';

import { themeColor } from '../../scripts/themeDefinition.mjs';
import { buildVscodeTheme } from '../../scripts/vscodeThemes.mjs';

const REQUIRED_PUBLIC_KEYS = [
  'actionBar.toggledBackground',
  'activityBarBadge.background',
  'agentSessionReadIndicator.foreground',
  'agentSessionSelectedBadge.border',
  'agentStatusIndicator.background',
  'button.border',
  'button.secondaryBorder',
  'chat.requestBubbleBackground',
  'chat.requestBubbleHoverBackground',
  'checkbox.disabled.background',
  'checkbox.disabled.foreground',
  'checkbox.foreground',
  'checkbox.selectBackground',
  'checkbox.selectBorder',
  'editorActionList.focusBackground',
  'editorHoverWidget.highlightForeground',
  'editorMultiCursor.primary.foreground',
  'editorMultiCursor.secondary.foreground',
  'gauge.errorBackground',
  'gauge.warningBackground',
  'extensionBadge.remoteBackground',
  'inlineChat.background',
  'inlineChat.border',
  'inlineChatInput.background',
  'inlineChatInput.focusBorder',
  'inputOption.activeBackground',
  'inputOption.hoverBackground',
  'list.activeSelectionIconForeground',
  'list.focusAndSelectionOutline',
  'quickInputList.focusIconForeground',
  'list.focusOutline',
  'list.inactiveFocusOutline',
  'list.inactiveSelectionIconForeground',
  'listFilterWidget.noMatchesOutline',
  'listFilterWidget.outline',
  'notebook.cellEditorBackground',
  'notebook.cellHoverBackground',
  'notebook.cellInsertionIndicator',
  'notebook.focusedCellBorder',
  'notebook.focusedEditorBorder',
  'notebookEditorOverviewRuler.runningCellForeground',
  'radio.activeBackground',
  'radio.activeBorder',
  'radio.activeForeground',
  'radio.inactiveHoverBackground',
  'statusBarItem.activeBackground',
  'statusBarItem.errorBackground',
  'statusBarItem.offlineBackground',
  'statusBarItem.offlineForeground',
  'statusBarItem.prominentBackground',
  'statusBarItem.remoteHoverForeground',
  'statusBarItem.warningBackground',
  'settings.checkboxForeground',
  'terminalSymbolIcon.argumentForeground',
  'terminalSymbolIcon.branchForeground',
  'terminalSymbolIcon.fileForeground',
  'terminalSymbolIcon.methodForeground',
  'terminalSymbolIcon.stashForeground',
  'terminalSymbolIcon.symbolicLinkFolderForeground',
  'terminalSymbolIcon.tagForeground',
  'testing.iconFailed',
  'testing.iconPassed',
  'testing.iconQueued',
  'toolbar.activeBackground',
  'toolbar.hoverBackground',
  'toolbar.hoverOutline',
  'window.activeBorder',
  'window.inactiveBorder',
] as const;

const INTENTIONAL_DEFAULTS = [
  'contrastBorder',
  'contrastActiveBorder',
  'widget.shadow',
  'scrollbar.shadow',
  'inlineChat.shadow',
  'sideBarStickyScroll.shadow',
  'panelStickyScroll.shadow',
  'minimap.foregroundOpacity',
  'listFilterWidget.shadow',
  'terminal.selectionForeground',
  'statusBarItem.errorHoverBackground',
  'statusBarItem.errorHoverForeground',
  'statusBarItem.offlineHoverBackground',
  'statusBarItem.offlineHoverForeground',
  'statusBarItem.warningHoverBackground',
  'statusBarItem.warningHoverForeground',
] as const;

const FOCUS_OUTLINES = [
  'focusBorder',
  'activityBar.activeFocusBorder',
  'list.focusOutline',
  'list.focusAndSelectionOutline',
  'notebook.focusedCellBorder',
  'notebook.focusedEditorBorder',
  'settings.focusedRowBorder',
  'statusBar.focusBorder',
  'statusBarItem.focusBorder',
  'inlineChatInput.focusBorder',
] as const;

const HOVER_OUTLINES = [
  'sash.hoverBorder',
  'toolbar.hoverOutline',
  'tab.hoverBorder',
  'tab.unfocusedHoverBorder',
] as const;

const QUIET_SECONDARY_OUTLINES = [
  'checkbox.selectBorder',
  'radio.activeBorder',
  'list.inactiveFocusOutline',
  'notebook.inactiveFocusedCellBorder',
  'notebook.inactiveSelectedCellBorder',
  'notebook.selectedCellBorder',
  'tab.unfocusedActiveBorder',
  'tab.unfocusedActiveBorderTop',
  'agentSessionSelectedBadge.border',
  'simpleFindWidget.sashBorder',
  'inlineEdit.gutterIndicator.secondaryBorder',
] as const;

test('VS Code projection covers required state, chat, notebook, testing, terminal-symbol, gauge, and agent colors', () => {
  for (const source of SOURCE_THEMES) {
    const projected = buildVscodeTheme(sourceTheme(source), VSCODE_PROJECTION);

    for (const key of REQUIRED_PUBLIC_KEYS) expect(projected.colors[key]).toBeDefined();
    for (const key of INTENTIONAL_DEFAULTS) expect(projected.colors[key]).toBeUndefined();
  }
});

test('VS Code projection projects focus outlines separately from hover and quiet borders', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const projected = buildVscodeTheme(theme, VSCODE_PROJECTION);
    const focus = themeColor(theme, 'ui:accent.focus');
    const hover = themeColor(theme, 'ui:border.hover');
    const quiet = themeColor(theme, 'ui:border.default');

    expect(focus).not.toBe(quiet);
    expect(hover).not.toBe(quiet);
    expect(hover).not.toBe(focus);
    for (const key of FOCUS_OUTLINES) expect(projected.colors[key]).toBe(focus);
    for (const key of HOVER_OUTLINES) expect(projected.colors[key]).toBe(hover);
    for (const key of QUIET_SECONDARY_OUTLINES) expect(projected.colors[key]).toBe(quiet);
  }
});

test('VS Code generation enforces its owned foreground/background contrast contract', () => {
  const indigo = sourceTheme(SOURCE_THEMES.find(({ slug }) => slug === 'vell-indigo')!);
  expect(() => buildVscodeTheme(indigo, VSCODE_PROJECTION)).not.toThrow();

  const broken = structuredClone(indigo);
  broken.ui['accent.primary'] = broken.ui['surface.field'];
  expect(() => buildVscodeTheme(broken, VSCODE_PROJECTION)).toThrow(
    'VS Code contrast contract failed'
  );
});

test('VS Code rejects unreadable accent text in a focused completion', () => {
  const dawn = structuredClone(
    sourceTheme(SOURCE_THEMES.find(({ slug }) => slug === 'vell-dawn')!)
  );
  dawn.ui['text.accentActive'] = dawn.ui['selection.active'];
  expect(() => buildVscodeTheme(dawn, VSCODE_PROJECTION)).toThrow(
    'editorSuggestWidget.focusHighlightForeground/editorSuggestWidget.selectedBackground'
  );
});

test('VS Code categorical editor colors resolve directly from neutral owners', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const projected = buildVscodeTheme(theme, VSCODE_PROJECTION);

    expect(projected.colors['debugIcon.stopForeground']).toBe(themeColor(theme, 'ui:status.error'));
    expect(projected.colors['debugIcon.pauseForeground']).toBe(
      themeColor(theme, 'ui:status.warning')
    );
    expect(projected.colors['debugIcon.startForeground']).toBe(
      themeColor(theme, 'ui:status.success')
    );
  }
});

test('Modern UI uses the frame, selected row, and editor surfaces in all themes', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const { colors } = buildVscodeTheme(theme, VSCODE_PROJECTION);
    for (const key of [
      'modernUI.shellBackground',
      'modernUI.inactiveShellBackground',
      'modernActivityBar.background',
      'modernActivityBar.inactiveBackground',
      'statusBar.inactiveBackground',
    ]) {
      expect(colors[key]).toBe(colors['statusBar.background']);
    }
    for (const key of [
      'surface.border',
      'modernPanel.border',
      'modernSideBar.border',
      'modernActivityBar.border',
      'editor.border',
      'panelTitle.connectedTabsBorder',
      'sideBarTitle.connectedTabsBorder',
      'tab.divider',
    ]) {
      expect(colors[key]).toBe(colors['panel.border']);
    }
    for (const region of ['surface', 'modernSideBar']) {
      expect(colors[region + '.background']).toBe(colors['sideBar.background']);
      expect(colors[region + '.foreground']).toBe(colors['sideBar.foreground']);
    }
    for (const region of ['modernActivityBarItem', 'modernTab']) {
      expect(colors[region + '.activeBackground']).toBe(colors['list.activeSelectionBackground']);
      expect(colors[region + '.hoverBackground']).toBe(colors['list.hoverBackground']);
    }
    expect(colors['modernActivityBarItem.activeForeground']).toBe(theme.ui['text.accentActive']);
    expect(colors['modernEditorTab.activeBackground']).toBe(colors['editor.background']);
    expect(colors['modernEditorTab.inactiveBackground']).toBe(colors['tab.inactiveBackground']);
    expect(colors['modernEditorTab.hoverBackground']).toBe(colors['tab.hoverBackground']);
    expect(colors['modernEditorTab.activeHoverBackground']).toBe(colors['tab.hoverBackground']);
    expect(colors['editorGroupHeader.connectedTabsBackground']).toBe(
      colors['editorGroupHeader.tabsBackground']
    );
    expect(colors['modernSash.gripForeground']).toBe(theme.ui['editor.lineNumber.normal']);
  }
});

test('a low contrast Modern UI activity icon is rejected by the VS Code projection', () => {
  const projection = structuredClone(VSCODE_PROJECTION);
  const key = 'modernActivityBarItem.activeForeground';
  projection.ui['text.accentActive'] = projection.ui['text.accentActive']!.filter((k) => k !== key);
  projection.ui['selection.row']!.push(key);
  expect(() => buildVscodeTheme(sourceTheme(SOURCE_THEMES[0]!), projection)).toThrow(
    'modernActivityBarItem.activeForeground/modernActivityBarItem.activeBackground'
  );
});
