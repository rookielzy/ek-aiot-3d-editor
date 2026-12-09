import {
  EditorViewportHelperState,
  type Editor,
  type ViewportHelperStateSnapshot
} from "@ek-aiot/3d-editor-core";

const fallbackViewportHelperStores = new WeakMap<Editor, EditorViewportHelperState>();

export function getViewportHelperStore(editor: Editor): EditorViewportHelperState {
  if (editor.viewportHelpers) {
    return editor.viewportHelpers;
  }
  let store = fallbackViewportHelperStores.get(editor);
  if (!store) {
    store = new EditorViewportHelperState();
    fallbackViewportHelperStores.set(editor, store);
  }
  return store;
}

export function subscribeViewportHelperStore(
  editor: Editor,
  viewportHelpers: EditorViewportHelperState,
  listener: (snapshot: ViewportHelperStateSnapshot) => void
): () => void {
  if (editor.viewportHelpers && editor.subscribeViewportHelpers) {
    return editor.subscribeViewportHelpers(listener);
  }
  return viewportHelpers.subscribe(listener);
}
