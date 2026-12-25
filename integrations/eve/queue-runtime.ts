import { randomUUID } from "node:crypto";
import type { Agent } from "eve/experimental/agent";

// Eve's run signal stops waiting. Cancel the session as well, then fence
// callbacks even when the provider takes longer to release the connection.
export async function runBounded(
  runtime: Agent,
  input: string,
  signal: AbortSignal,
) {
  const sessionId = "run_" + randomUUID();
  signal.throwIfAborted();
  let stop!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    stop = () => {
      reject(new Error("Session interrupted."));
      void runtime
        .session(sessionId)
        .cancel()
        .catch(() => {});
    };
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    return await Promise.race([
      runtime.run(input, { signal, sessionId }),
      interrupted,
    ]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export async function closeBounded(runtime: Agent, signal: AbortSignal) {
  const closing = runtime.close();
  if (signal.aborted) {
    void closing.catch(() => {});
    return;
  }
  let finish!: () => void;
  const stop = new Promise<void>((resolve) => {
    finish = resolve;
    signal.addEventListener("abort", finish, { once: true });
  });
  try {
    await Promise.race([closing, stop]);
  } finally {
    signal.removeEventListener("abort", finish);
  }
}
