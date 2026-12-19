import { Global, Module } from '@nestjs/common';
import { AUTH_IDENTITY_PORT } from '../../common/contracts/identity.port';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Global()
@Module({
  imports: [PermissionsModule],
  controllers: [UsersController],
  providers: [UsersService, { provide: AUTH_IDENTITY_PORT, useExisting: UsersService }],
  exports: [UsersService, AUTH_IDENTITY_PORT],
})
export class UsersModule {}
