// The moving picture of photography.html.
import { startPicture } from './flow/start.js';

startPicture(async () => {
  const { Photos } = await import('./photos/photos.js');
  return (canvas) => new Photos(canvas);
});
