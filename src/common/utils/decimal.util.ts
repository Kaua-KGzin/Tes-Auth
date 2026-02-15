import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

export const toDecimal = (value: Prisma.Decimal | string | number): Prisma.Decimal =>
  value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);

export const assertPositiveAmount = (
  value: Prisma.Decimal | string | number,
  fieldName = "amount",
): Prisma.Decimal => {
  const decimal = toDecimal(value);
  if (decimal.lte(0)) {
    throw new BadRequestException(`${fieldName} must be greater than zero`);
  }
  return decimal;
};

export const decimalToString = (
  value: Prisma.Decimal | string | number | null | undefined,
): string | null => {
  if (value === null || value === undefined) {
    return null;
  }
  return toDecimal(value).toFixed(2);
};
