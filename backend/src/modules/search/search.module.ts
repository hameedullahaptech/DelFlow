import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { PostgresSearchProvider } from './postgres-search.provider';
import { SearchCacheListener } from './search-cache.listener';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [ProjectsModule],
  controllers: [SearchController],
  providers: [PostgresSearchProvider, SearchService, SearchCacheListener],
  exports: [SearchService],
})
export class SearchModule {}
