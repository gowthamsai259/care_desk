import { IsArray, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export const MODEL_PROVIDERS = ['OpenAI', 'Anthropic', 'Google'] as const;
export type ModelProviderName = (typeof MODEL_PROVIDERS)[number];

export class ValidateProviderDto {
  @IsIn(MODEL_PROVIDERS)
  provider!: ModelProviderName;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  apiKey!: string;
}

export class SaveProviderDto {
  @IsArray()
  @IsString({ each: true })
  selectedModels!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;
}

export class SetDefaultModelDto {
  @IsIn(MODEL_PROVIDERS)
  provider!: ModelProviderName;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  model!: string;
}
