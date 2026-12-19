import { ApiProperty } from '@nestjs/swagger';
import { ActivityItemDto } from '../../activity/dto/activity.dto';
import { NotificationItemDto } from '../../notification/dto/notification.dto';

export class DashboardStatsDto {
  @ApiProperty()
  totalProjects!: number;

  @ApiProperty()
  openTasks!: number;

  @ApiProperty()
  completedThisWeek!: number;

  @ApiProperty()
  overdueTasks!: number;

  @ApiProperty()
  unreadNotifications!: number;
}

export class StatusBucketDto {
  @ApiProperty()
  label!: string;

  @ApiProperty()
  value!: number;
}

export class TrendPointDto {
  @ApiProperty()
  date!: string;

  @ApiProperty()
  completed!: number;

  @ApiProperty()
  created!: number;
}

export class DashboardChartsDto {
  @ApiProperty({ type: [StatusBucketDto] })
  statusDistribution!: StatusBucketDto[];

  @ApiProperty({ type: [TrendPointDto] })
  completionTrend!: TrendPointDto[];
}

export class RecentProjectDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiProperty()
  viewerRole!: string;
}

export class RecentTaskDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  priority!: string;

  @ApiProperty({ format: 'uuid' })
  projectId!: string;

  @ApiProperty()
  projectName!: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  dueDate!: string | null;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class DashboardSummaryDto {
  @ApiProperty({ type: DashboardStatsDto })
  stats!: DashboardStatsDto;

  @ApiProperty({ type: DashboardChartsDto })
  charts!: DashboardChartsDto;

  @ApiProperty({ type: [RecentProjectDto] })
  recentProjects!: RecentProjectDto[];

  @ApiProperty({ type: [RecentTaskDto] })
  recentTasks!: RecentTaskDto[];

  @ApiProperty({ type: [ActivityItemDto] })
  recentActivity!: Array<Omit<ActivityItemDto, 'createdAt'> & { createdAt: string }>;

  @ApiProperty({ type: [NotificationItemDto] })
  recentNotifications!: Array<Omit<NotificationItemDto, 'createdAt'> & { createdAt: string }>;
}
