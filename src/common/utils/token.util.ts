import { createHash, randomBytes } from "crypto";

export const generateRandomToken = (): string => randomBytes(48).toString("hex");

export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");
