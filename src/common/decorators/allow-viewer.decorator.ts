import { SetMetadata } from '@nestjs/common';

export const ALLOW_VIEWER = 'allowViewer';

/** Lets read-only members call a route that is not a GET. */
export const AllowViewer = () => SetMetadata(ALLOW_VIEWER, true);
