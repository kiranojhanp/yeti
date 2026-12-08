import { startServer } from "./server";

// A language server should stay alive even if a parser or validator bug slips
// through. VS Code disables servers that crash repeatedly, so log unexpected
// failures instead of taking the process down.
process.on("uncaughtException", (error) => {
  console.error("[yeti] uncaught exception", error);
});
process.on("unhandledRejection", (reason) => {
  console.error("[yeti] unhandled rejection", reason);
});

startServer();
