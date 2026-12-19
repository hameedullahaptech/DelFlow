import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { NotificationModule } from '../notification/notification.module';
import { DashboardCacheListener } from './dashboard-cache.listener';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [ActivityModule, NotificationModule],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardCacheListener],
  exports: [DashboardService],
})
export class DashboardModule {}
