import { IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';

// 신청 생성의 request body다. CreateEnrollmentDto에 없는 필드가 포함된 요청은 전역 ValidationPipe가 400으로 거부한다.
// request body로는 신청자의 id를 받지 않는다. EnrollmentsController.create()가 토큰의 사용자(user.id)를 신청자로 정한다.
export class CreateEnrollmentDto {
  @IsString()
  @Length(1, 64)
  @Matches(/^[^\0]*$/)
  courseId!: string;

  // 개인정보(전화번호)의 예로 둔 필드다. 형식(010-0000-0000)만 확인한다.
  @IsString()
  @Matches(/^010-\d{4}-\d{4}$/)
  phone!: string;

  // 신청 메모. 신청하는 화면의 메모 입력 칸(contenteditable)이 만든 HTML 문자열이다. 적지 않아도 된다.
  // 길이는 태그를 포함한 HTML 문자열의 글자 수로 센다. API는 메모의 HTML을 고치지 않고 받은 그대로 저장한다.
  // @IsOptional()은 값이 null인 필드도 검증하지 않는다. 그래서 memo 필드가 없는 요청만 검증하지 않도록 @ValidateIf를 쓴다.
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(500)
  @Matches(/^[^\0]*$/)
  memo?: string;
}
