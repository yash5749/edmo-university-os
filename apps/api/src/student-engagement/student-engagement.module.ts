import { Module } from '@nestjs/common';
import { StudentEngagementController } from './student-engagement.controller.js';
import { StudentEngagementService } from './student-engagement.service.js';

@Module({
  controllers: [StudentEngagementController],
  providers: [StudentEngagementService],
})
export class StudentEngagementModule {}
