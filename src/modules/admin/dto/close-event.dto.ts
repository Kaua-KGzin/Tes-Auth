import { EventOutcome } from "@prisma/client";
import { IsEnum } from "class-validator";

export class CloseEventDto {
  @IsEnum(EventOutcome)
  result!: EventOutcome;
}
