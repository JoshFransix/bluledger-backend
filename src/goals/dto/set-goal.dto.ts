import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsOptional, Max, Min } from 'class-validator';

export class SetGoalDto {
  @ApiProperty({ example: 60000, required: false, nullable: true })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  @IsOptional()
  revenueTarget?: number | null;

  @ApiProperty({ example: 35000, required: false, nullable: true })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  @IsOptional()
  expenseBudget?: number | null;
}
