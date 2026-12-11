import type { Server } from "node:http";
import { startApiServer } from "../server.mts";
import { startOpenMeteoStub } from "./open-meteo-stub.mts";

function closeServer(server: Server): Promise<void> {
  return new Promise((resolveClose, rejectClose) => {
    server.close((error) => {
      if (error) {
        rejectClose(error);
      } else {
        resolveClose();
      }
    });
  });
}

export async function startLocalTestServices(): Promise<() => Promise<void>> {
  const stub = await startOpenMeteoStub(4010);
  let api: Server;
  try {
    api = await startApiServer(3001, {
      geocodingUrl: "http://127.0.0.1:4010",
      forecastUrl: "http://127.0.0.1:4010",
    });
  } catch (error) {
    await closeServer(stub);
    throw error;
  }

  return async () => {
    await closeServer(api);
    await closeServer(stub);
  };
}
