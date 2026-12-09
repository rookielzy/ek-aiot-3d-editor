import { toRaw } from "vue";
import {
  EditorViewportHelperState,
  type Editor,
  type ViewportHelperStateSnapshot
} from "@ek-aiot/3d-editor-core";

const fallbackViewportHelperStores = new WeakMap<Editor, EditorViewportHelperState>();

export function getViewportHelperStore(editor: Editor): EditorViewportHelperState {
  const rawEditor = toRaw(editor);
  if (rawEditor.viewportHelpers) {
    return rawEditor.viewportHelpers;
  }
  let store = fallbackViewportHelperStores.get(rawEditor);
  if (!store) {
    store = new EditorViewportHelperState();
    fallbackViewportHelperStores.set(rawEditor, store);
  }
  return store;
}

export function subscribeViewportHelperStore(
  editor: Editor,
  viewportHelpers: EditorViewportHelperState,
  listener: (snapshot: ViewportHelperStateSnapshot) => void
): () => void {
  const rawEditor = toRaw(editor);
  if (rawEditor.viewportHelpers && rawEditor.subscribeViewportHelpers) {
    return rawEditor.subscribeViewportHelpers(listener);
  }
  return viewportHelpers.subscribe(listener);
}
