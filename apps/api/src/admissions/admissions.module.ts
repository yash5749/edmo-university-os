import { Module } from '@nestjs/common';
import { AdmissionsController } from './admissions.controller.js';
import { AdmissionsService } from './admissions.service.js';
import { PrivateDocumentStorageService } from './private-document-storage.service.js';

@Module({
  controllers: [AdmissionsController],
  providers: [AdmissionsService, PrivateDocumentStorageService],
})
export class AdmissionsModule {}
