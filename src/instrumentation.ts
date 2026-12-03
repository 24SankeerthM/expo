import type { Instrumentation } from "next";

/** Called by Next.js for every uncaught server error (render, route handler, server action). */
export const onRequestError: Instrumentation.onRequestError = async (err, request) => {
  const { reportError } = await import("@/lib/log");
  await reportError("request_error", err, { path: request.path, method: request.method });
};
