import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { ProjectsModule } from '../projects/projects.module';
import { CommentSanitizerService } from './comment-sanitizer.service';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';

@Module({
  imports: [ProjectsModule, EmailModule],
  controllers: [CommentsController],
  providers: [CommentSanitizerService, CommentsService],
  exports: [CommentsService, CommentSanitizerService],
})
export class CommentsModule {}
