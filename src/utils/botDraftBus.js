const listeners = new Set();

export function publishDraft(text) {
  listeners.forEach((cb) => cb(text));
}

export function subscribeDraft(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
