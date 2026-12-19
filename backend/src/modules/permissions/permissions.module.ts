import { Global, Module } from '@nestjs/common';
import { PERMISSION_LOOKUP_PORT } from '../../common/contracts/identity.port';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';

@Global()
@Module({
  controllers: [PermissionsController],
  providers: [
    PermissionsService,
    { provide: PERMISSION_LOOKUP_PORT, useExisting: PermissionsService },
  ],
  exports: [PermissionsService, PERMISSION_LOOKUP_PORT],
})
export class PermissionsModule {}
