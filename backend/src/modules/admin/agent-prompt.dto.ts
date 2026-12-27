import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class SaveAgentPromptDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(20_000)
  prompt!: string;
}

export class AddPromptAllowlistDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;
}
