import { Type } from "class-transformer";
import { IsNumber, IsUUID, Max, Min } from "class-validator";

export class CreateBetDto {
  @IsUUID()
  oddId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(1_000_000)
  stake!: number;
}
