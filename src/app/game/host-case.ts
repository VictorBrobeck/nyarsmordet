// Startar fallgenereringen i en Worker och faller tillbaka på huvudtråden om Worker inte finns.
import type { SeedPayload } from '../../game/types';
import type { CaseRequest } from './case-builder';

type Reply = { ok: true; payload: SeedPayload } | { ok: false; error: string };

export function generateInWorker(req: CaseRequest): Promise<SeedPayload> {
  if (typeof Worker === 'undefined') return import('./case-builder').then((m) => m.buildCase(req));
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./case.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<Reply>) => {
      w.terminate();
      if (ev.data.ok) resolve(ev.data.payload);
      else reject(new Error(ev.data.error));
    };
    w.onerror = (ev) => {
      w.terminate();
      reject(new Error(ev.message));
    };
    w.postMessage(req);
  });
}
