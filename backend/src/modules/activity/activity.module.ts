import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { ProjectActivityController, TaskActivityController } from './activity.controller';
import { ActivityService } from './activity.service';

@Module({
  imports: [ProjectsModule],
  controllers: [ProjectActivityController, TaskActivityController],
  providers: [ActivityService],
  exports: [ActivityService],
})
export class ActivityModule {}
