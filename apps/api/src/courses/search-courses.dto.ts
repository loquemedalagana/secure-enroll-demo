import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

// SQL 인젝션 방어는 CoursesService.search()의 prepared statement가 담당한다.
// 여기서는 배열(?q=a&q=b)과 PostgreSQL 오류를 유발하는 널 바이트(%00)만 400으로 사전 차단한다.
export class SearchCoursesDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^[^\0]*$/)
  q?: string;
}
