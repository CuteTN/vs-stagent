// What the server and the VS Code extension (vscode-extension/) say to each other (Phase 34, wiki/vscode-extension.md).

/** One session in the side bar. */
export interface SideCard {
  id: string;
  emoji: string;
  color: string;
  name: string; // "Fox"
  title: string; // the session's name in VS Code
  folder: string;
  branch?: string;
  icon: string; // 🔴
  word: string; // "Needs you"
  since?: number; // ms
  gist?: string; // one line: what it waits for, or where it stands
}

export interface SideQueue {
  waiting: SideCard[]; // the Queue's order
  running: SideCard[];
  ended: SideCard[]; // shown only when you type (D-1175)
}

/** Server → extension, one per line of the event stream. */
export type ToExtension =
  | { type: 'hello'; windowKey: string; startScript: string } // startScript: what starts VS-Stagent when it's off
  | { type: 'queue'; queue: SideQueue }
  | { type: 'open'; request: string; sessionId: string } // show this session's tab in your own window
  | { type: 'focus'; request: string; target: string }; // bring the window with this folder / workspace file to the front

/** How a window introduces itself, in the address of the event stream. */
export interface WindowInfo {
  folders: string[];
  workspaceFile?: string; // a saved .code-workspace
  focused: boolean;
}

/** ⚙ → 🧩 VS Code */
export interface ExtensionView {
  version: string; // the one that comes with this VS-Stagent
  editions: { edition: 'stable' | 'insiders'; name: string; installed?: string }[]; // the VS Codes on this PC
}
