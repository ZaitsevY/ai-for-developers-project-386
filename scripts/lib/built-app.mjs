import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export async function startBuiltApp(prefix) {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), prefix));
  let app;

  try {
    const appModule = await import(
      new URL(`../../apps/api/dist/app.js?built=${Date.now()}`, import.meta.url)
    );
    const built = await appModule.buildApp({
      logger: false,
      config: {
        host: "127.0.0.1",
        port: 0,
        dataDir,
        seedFile: path.join(root, "apps/api/seed/db.seed.json"),
        webDistDir: path.join(root, "apps/web/dist"),
        logLevel: "silent",
      },
    });
    app = built.app;
    await app.listen({ host: "127.0.0.1", port: 0 });

    const address = app.server.address();
    assert.ok(address && typeof address === "object", "сервер не сообщил адрес");

    return {
      baseUrl: `http://127.0.0.1:${address.port}`,
      close: async () => {
        await app.close();
        await rm(dataDir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await app?.close();
    await rm(dataDir, { recursive: true, force: true });
    throw error;
  }
}
