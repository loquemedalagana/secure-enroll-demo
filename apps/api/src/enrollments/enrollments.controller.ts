import { Body, Controller, Delete, Get, Header, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../auth/current-user.js';
import { Authorize } from '../authz/authorize.decorator.js';
import { CreateEnrollmentDto } from './create-enrollment.dto.js';
import { type EnrollmentView, EnrollmentsService } from './enrollments.service.js';

@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @Get()
  @Authorize('enrollment:list')
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthUser): Promise<EnrollmentView[]> {
    return this.enrollments.listFor(user);
  }

  // 신청자는 request body가 아니라 인증된 토큰 주체(user.id)로 확정한다.
  @Post()
  @Authorize('enrollment:create')
  @Header('Cache-Control', 'no-store')
  create(@CurrentUser() user: AuthUser, @Body() body: CreateEnrollmentDto): Promise<EnrollmentView> {
    return this.enrollments.create(user.id, body.courseId, body.phone, body.memo);
  }

  @Get(':id')
  @Authorize('enrollment:read', { resource: 'enrollment' })
  @Header('Cache-Control', 'no-store')
  async findOne(@Param('id') id: string): Promise<EnrollmentView> {
    const enrollment = await this.enrollments.findById(id);
    if (!enrollment) throw new NotFoundException();
    return enrollment;
  }

  @Delete(':id')
  @HttpCode(204)
  @Authorize('enrollment:cancel', { resource: 'enrollment' })
  async cancel(@Param('id') id: string): Promise<void> {
    await this.enrollments.cancel(id);
  }
}
