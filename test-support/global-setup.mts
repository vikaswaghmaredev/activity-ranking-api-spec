import { startLocalTestServices } from "./local-test-services.mts";

export default async function globalSetup(): Promise<() => Promise<void>> {
  return startLocalTestServices();
}
