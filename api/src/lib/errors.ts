import type { NextFunction, Request, Response } from "express";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  const prismaCode =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  const errMsg = err instanceof Error ? err.message : "Unknown error";

  console.error(
    "Unhandled API error:",
    prismaCode ? `[${prismaCode}]` : "",
    errMsg
  );

  if (prismaCode === "P2021" || prismaCode === "P2022") {
    res.status(503).json({
      error: {
        code: "SCHEMA_OUTDATED",
        message:
          "Database schema is missing recent updates. Please run database migrations (prisma migrate deploy) or redeploy with DIRECT_URL set.",
      },
    });
    return;
  }

  if (prismaCode === "P2028") {
    res.status(503).json({
      error: {
        code: "DB_TIMEOUT",
        message: "The database took too long to wake up. Please tap Retry in a moment.",
      },
    });
    return;
  }

  if (prismaCode === "P1001" || prismaCode === "P1002" || prismaCode === "P1008") {
    res.status(503).json({
      error: {
        code: "DB_UNAVAILABLE",
        message: "Could not reach the database right now. Please try again in a few seconds.",
      },
    });
    return;
  }

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred",
    },
  });
}
