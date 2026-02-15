import { IsNotEmpty, IsString, MaxLength, MinLength } from "class-validator";

export class VerifyIdentityDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(40)
  documentId!: string;
}
