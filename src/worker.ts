import { tickScheduler } from "./lib/scheduler/runner";

const INTERVAL_MS = 60_000;
const WORKER_ID = `worker-${process.pid}`;

async function loop() {
  console.log(`[tageslage.worker] Gestartet (${WORKER_ID}), Intervall ${INTERVAL_MS / 1000}s`);
  while (true) {
    try {
      const res = await tickScheduler(WORKER_ID);
      if (res.processed > 0 || res.failed > 0) {
        console.log(
          `[tageslage.worker] Tick abgeschlossen: ${res.processed} erfolgreich, ${res.failed} fehlgeschlagen`,
        );
      }
    } catch (err) {
      console.error("[tageslage.worker] Fehler im Scheduler-Tick:", err);
    }
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
  }
}

loop().catch((err) => {
  console.error("[tageslage.worker] Fataler Fehler:", err);
  process.exit(1);
});
