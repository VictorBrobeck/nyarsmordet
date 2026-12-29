/// <reference lib="webworker" />
// Värdens fallgenerering utanför huvudtråden. Svarar med paketet eller ett fel.
import { buildCase, type CaseRequest } from './case-builder';

self.onmessage = (ev: MessageEvent<CaseRequest>) => {
  buildCase(ev.data).then(
    (payload) => self.postMessage({ ok: true, payload }),
    (e: unknown) => self.postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) }),
  );
};
