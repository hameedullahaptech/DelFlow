import { SetMetadata } from '@nestjs/common';

export const RESPONSE_WRAP_SKIP_KEY = 'delflow:skip-response-wrap';

export const SkipResponseWrap = () => SetMetadata(RESPONSE_WRAP_SKIP_KEY, true);
