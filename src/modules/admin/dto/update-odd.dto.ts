import { EventOutcome } from "@prisma/client";
import { Type } from "class-transformer";
import { IsEnum, IsNumber, Max, Min } from "class-validator";

export class UpdateOddDto {
  @IsEnum(EventOutcome)
  selection!: EventOutcome;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1.01)
  @Max(1_000)
  value!: number;
}
