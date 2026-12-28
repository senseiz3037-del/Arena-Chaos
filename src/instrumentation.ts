// Runs once when the Next.js server boots (hosted preview only).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installPreviewSocket } = await import("../game/preview-adapter");
    installPreviewSocket();
  }
}
