type EnvConfig = {
  NODE_ENV: string;
  PORT: number;
  DATABASE_URL: string;
  REDIS_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_ACCESS_TTL: string;
  JWT_REFRESH_TTL: string;
  BCRYPT_ROUNDS: number;
  PASSWORD_RESET_TOKEN_TTL_MINUTES: number;
  PASSWORD_RESET_RETURN_TOKEN: boolean;
};

const required = (key: string, value?: string): string => {
  if (!value || !value.trim()) {
    throw new Error(`Missing required env var: ${key}`);
  }
  return value;
};

const toNumber = (key: string, value: string): number => {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`Env var ${key} must be a valid number`);
  }
  return parsed;
};

const toBoolean = (key: string, value: string): boolean => {
  const normalized = value.trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(normalized)) {
    return true;
  }
  if (["false", "0", "no", "n"].includes(normalized)) {
    return false;
  }
  throw new Error(`Env var ${key} must be a valid boolean`);
};

export const validateEnv = (env: Record<string, string | undefined>): EnvConfig => {
  const config: EnvConfig = {
    NODE_ENV: env.NODE_ENV ?? "development",
    PORT: toNumber("PORT", env.PORT ?? "3000"),
    DATABASE_URL: required("DATABASE_URL", env.DATABASE_URL),
    REDIS_URL: required("REDIS_URL", env.REDIS_URL),
    JWT_ACCESS_SECRET: required("JWT_ACCESS_SECRET", env.JWT_ACCESS_SECRET),
    JWT_REFRESH_SECRET: required("JWT_REFRESH_SECRET", env.JWT_REFRESH_SECRET),
    JWT_ACCESS_TTL: env.JWT_ACCESS_TTL ?? "15m",
    JWT_REFRESH_TTL: env.JWT_REFRESH_TTL ?? "7d",
    BCRYPT_ROUNDS: toNumber("BCRYPT_ROUNDS", env.BCRYPT_ROUNDS ?? "12"),
    PASSWORD_RESET_TOKEN_TTL_MINUTES: toNumber(
      "PASSWORD_RESET_TOKEN_TTL_MINUTES",
      env.PASSWORD_RESET_TOKEN_TTL_MINUTES ?? "30",
    ),
    PASSWORD_RESET_RETURN_TOKEN: toBoolean(
      "PASSWORD_RESET_RETURN_TOKEN",
      env.PASSWORD_RESET_RETURN_TOKEN ?? "false",
    ),
  };

  if (config.BCRYPT_ROUNDS < 8 || config.BCRYPT_ROUNDS > 15) {
    throw new Error("BCRYPT_ROUNDS must be between 8 and 15");
  }

  return config;
};

export type { EnvConfig };
