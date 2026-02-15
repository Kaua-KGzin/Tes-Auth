import { Type } from "class-transformer";
import { IsDateString, IsNumber, IsOptional, IsString, Max, Min, MinLength } from "class-validator";

export class CreateEventDto {
  @IsString()
  @MinLength(3)
  name!: string;

  @IsString()
  @MinLength(2)
  league!: string;

  @IsDateString()
  startsAt!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1.01)
  @Max(1_000)
  homeOdd!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1.01)
  @Max(1_000)
  awayOdd!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1.01)
  @Max(1_000)
  @IsOptional()
  drawOdd?: number;
}
