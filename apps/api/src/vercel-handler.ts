import type { Request, Response } from "express";
import type { Express } from "express";
import { createApp } from "./main";

let appPromise: Promise<Express> | undefined;

async function getExpressApp(): Promise<Express> {
  appPromise ??= (async () => {
    const nestApp = await createApp();
    await nestApp.init();
    return nestApp.getHttpAdapter().getInstance() as Express;
  })();
  return appPromise;
}

export default async function handler(request: Request, response: Response) {
  const app = await getExpressApp();
  return app(request, response);
}
