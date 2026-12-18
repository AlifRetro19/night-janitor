import http from 'node:http';

const PORT = process.env.PORT || 3000;

// TODO: Add authentication middleware
// TODO: Implement rate limiting for API endpoints

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Hello from sample service!\n');
});

server.listen(PORT, () => {
  console.log(`Sample service running on port ${PORT}`);
});

// FIXME: Add graceful shutdown handling
// This should be improved to close the server and clean up resources
