import { renameSync } from "node:fs";
import { rename } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

export function renameRetryDelay(
  error: unknown,
  attempt: number,
  platform = process.platform,
) {
  if (
    platform !== "win32" ||
    attempt >= 5 ||
    !["EPERM", "EBUSY", "EACCES"].includes(
      (error as NodeJS.ErrnoException)?.code ?? "",
    )
  )
    return;
  return 50 * 2 ** attempt;
}

export async function moveFile(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const wait = renameRetryDelay(error, attempt);
      if (wait === undefined) throw error;
      await delay(wait);
    }
  }
}

export function moveFileSync(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      const wait = renameRetryDelay(error, attempt);
      if (wait === undefined) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
    }
  }
}
