import { Module } from '@nestjs/common';
import { ProjectAccessService } from './project-access.service';
import { ProjectPolicyService } from './project-policy.service';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  controllers: [ProjectsController],
  providers: [ProjectPolicyService, ProjectAccessService, ProjectsService],
  exports: [ProjectPolicyService, ProjectAccessService],
})
export class ProjectsModule {}
