import { Global, Module } from '@nestjs/common';
import { AuditEventListener } from './audit.listener';
import { AuditService } from './audit.service';

@Global()
@Module({
  providers: [AuditService, AuditEventListener],
  exports: [AuditService],
})
export class AuditModule {}
