import { Server } from "http";
import app from "./app";
import config from "./config";

async function main() {
  const PORT = Number(process.env.PORT) || Number(config.port) || 5000;

  const server: Server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`✔ Server running on port ${PORT}`);
  });
}

main();
