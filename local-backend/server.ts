import 'dotenv/config';
import { createServer } from 'http';
import { apiApp, setupMediaStream } from './api';

const PORT = 3001;
const server = createServer(apiApp);

// Initialize the WebSocket handler for media streams
setupMediaStream(server);

server.listen(PORT, () => {
  console.log(`[Backend] Standalone server running at http://localhost:${PORT}`);
});