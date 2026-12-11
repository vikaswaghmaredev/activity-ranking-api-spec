import { AfterAll, BeforeAll } from "@cucumber/cucumber";
import { startLocalTestServices } from "./local-test-services.mts";

let stopLocalServices: (() => Promise<void>) | undefined;

BeforeAll(async () => {
  if (!process.env.ACTIVITY_API_URL) {
    stopLocalServices = await startLocalTestServices();
  }
});

AfterAll(async () => {
  await stopLocalServices?.();
});
